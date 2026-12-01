// Acceso al storage y manejo del TTL.
//
// En Soroban cada entrada del storage tiene un TTL (time to live) medido en
// ledgers. Un ledger se cierra cada ~5 segundos, así que 1 día ≈ 17 280 ledgers.
// Cuando el TTL llega a 0:
//   - temporary: la entrada se borra para siempre (no se puede recuperar).
//   - persistent / instance: la entrada se archiva y hay que restaurarla
//     (pagando) antes de volver a usarla.
//
// extend_ttl(umbral, extender_a) solo escribe si el TTL actual es menor que
// `umbral`, y en ese caso lo sube a `extender_a`. Por eso usamos un umbral
// menor que el objetivo: así no pagamos una extensión en cada llamada, solo
// cuando la entrada se está quedando sin vida.
//
// Decisión por tipo de dato:
//   * Salas/partidas -> temporary. Una partida dura minutos; si la abandonan
//     no queremos pagar por guardarla para siempre. Se extiende en cada
//     acción; si nadie juega en ~1 día, desaparece sola.
//   * Estadísticas y ranking -> persistent. Son el "perfil" del jugador y no
//     deben perderse; se extienden ~30 días cada vez que el jugador juega.
//   * Admin y tablero -> instance. Comparten el TTL del contrato mismo, que
//     extendemos en cada llamada que escribe: mientras el juego se use, el
//     contrato y su configuración siguen vivos.
use soroban_sdk::{Address, Env, String, Vec};

use crate::types::{Board, DataKey, PlayerStats, RankEntry, Room, Session};

/// Ledgers en un día (un ledger ≈ 5 s).
pub const DAY_IN_LEDGERS: u32 = 17_280;

/// Salas: si les quedan menos de 12 h, se extienden a 1 día.
/// Una partida activa nunca expira; una abandonada muere en 12-24 h.
pub const ROOM_TTL_THRESHOLD: u32 = DAY_IN_LEDGERS / 2;
pub const ROOM_TTL_EXTEND_TO: u32 = DAY_IN_LEDGERS;

/// Perfil/estadísticas y ranking: si les quedan menos de 7 días, a 30 días.
pub const STATS_TTL_THRESHOLD: u32 = 7 * DAY_IN_LEDGERS;
pub const STATS_TTL_EXTEND_TO: u32 = 30 * DAY_IN_LEDGERS;

/// Instance (admin + tablero + código del contrato): igual que el perfil.
pub const INSTANCE_TTL_THRESHOLD: u32 = 7 * DAY_IN_LEDGERS;
pub const INSTANCE_TTL_EXTEND_TO: u32 = 30 * DAY_IN_LEDGERS;

pub fn bump_instance(env: &Env) {
    env.storage()
        .instance()
        .extend_ttl(INSTANCE_TTL_THRESHOLD, INSTANCE_TTL_EXTEND_TO);
}

// ---------- instance ----------

pub fn set_admin(env: &Env, admin: &Address) {
    env.storage().instance().set(&DataKey::Admin, admin);
}

pub fn get_admin(env: &Env) -> Address {
    env.storage().instance().get(&DataKey::Admin).unwrap()
}

pub fn set_board(env: &Env, board: &Board) {
    env.storage().instance().set(&DataKey::Board, board);
}

pub fn get_board(env: &Env) -> Board {
    env.storage().instance().get(&DataKey::Board).unwrap()
}

pub fn next_room_number(env: &Env) -> u64 {
    env.storage()
        .instance()
        .get(&DataKey::RoomCounter)
        .unwrap_or(0)
}

pub fn set_room_number(env: &Env, n: u64) {
    env.storage().instance().set(&DataKey::RoomCounter, &n);
}

// ---------- temporary: salas ----------

pub fn room_exists(env: &Env, code: &String) -> bool {
    env.storage()
        .temporary()
        .has(&DataKey::Room(code.clone()))
}

pub fn load_room(env: &Env, code: &String) -> Option<Room> {
    env.storage().temporary().get(&DataKey::Room(code.clone()))
}

/// Guarda la sala y le extiende el TTL. Se llama en cada acción del juego,
/// así que mientras haya actividad la sala no expira.
pub fn save_room(env: &Env, room: &Room) {
    let key = DataKey::Room(room.code.clone());
    let s = env.storage().temporary();
    s.set(&key, room);
    s.extend_ttl(&key, ROOM_TTL_THRESHOLD, ROOM_TTL_EXTEND_TO);
}

// ---------- temporary: llaves de sesión ----------

/// Una sesión dura ~1 día. Vive en temporary con TTL igual a su duración:
/// cuando vence, la entrada desaparece sola y el jugador vuelve a firmar con
/// su wallet. Cada acción hecha con la sesión la extiende (actividad = vida).
pub const SESSION_LEDGERS: u32 = DAY_IN_LEDGERS;
/// Se extiende la sesión cuando le quedan menos de 12 h.
pub const SESSION_TTL_THRESHOLD: u32 = DAY_IN_LEDGERS / 2;

pub fn load_session(env: &Env, player: &Address) -> Option<Session> {
    env.storage()
        .temporary()
        .get(&DataKey::Session(player.clone()))
}

pub fn save_session(env: &Env, player: &Address, session: &Session) {
    let key = DataKey::Session(player.clone());
    let s = env.storage().temporary();
    s.set(&key, session);
    s.extend_ttl(&key, SESSION_LEDGERS, SESSION_LEDGERS);
}

pub fn remove_session(env: &Env, player: &Address) {
    env.storage()
        .temporary()
        .remove(&DataKey::Session(player.clone()));
}

// ---------- persistent: perfil y ranking ----------

pub fn load_stats(env: &Env, player: &Address) -> PlayerStats {
    env.storage()
        .persistent()
        .get(&DataKey::Stats(player.clone()))
        .unwrap_or_default()
}

pub fn save_stats(env: &Env, player: &Address, stats: &PlayerStats) {
    let key = DataKey::Stats(player.clone());
    let s = env.storage().persistent();
    s.set(&key, stats);
    s.extend_ttl(&key, STATS_TTL_THRESHOLD, STATS_TTL_EXTEND_TO);
}

/// Extiende el perfil sin modificarlo (por ejemplo al unirse a una sala).
pub fn touch_stats(env: &Env, player: &Address) {
    let key = DataKey::Stats(player.clone());
    let s = env.storage().persistent();
    if s.has(&key) {
        s.extend_ttl(&key, STATS_TTL_THRESHOLD, STATS_TTL_EXTEND_TO);
    }
}

pub fn load_ranking(env: &Env) -> Vec<RankEntry> {
    env.storage()
        .persistent()
        .get(&DataKey::Ranking)
        .unwrap_or(Vec::new(env))
}

pub fn save_ranking(env: &Env, ranking: &Vec<RankEntry>) {
    let s = env.storage().persistent();
    s.set(&DataKey::Ranking, ranking);
    s.extend_ttl(&DataKey::Ranking, STATS_TTL_THRESHOLD, STATS_TTL_EXTEND_TO);
}
