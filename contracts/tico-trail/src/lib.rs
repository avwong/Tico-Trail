// ═══════════════════════════════════════════════════════════════════════════
// TICO TRAIL
// Juego de tablero on-chain para 2 a 4 jugadores ambientado en Costa Rica.
// Gana quien llegue primero al tesoro (casilla 30). Todo el estado vive en el
// contrato: el frontend solo firma transacciones y lee la sala cada pocos
// segundos.
//
//   board.rs   tablero por defecto
//   game.rs    dado, movimiento, casillas especiales, turnos, fin y ranking
//   duel.rs    duelos (piedra-papel-tijera con commit-reveal y dados)
//   storage.rs storage y TTL (por qué cada dato vive donde vive)
// ═══════════════════════════════════════════════════════════════════════════
#![no_std]
use soroban_sdk::{contract, contractimpl, Address, BytesN, Env, String, Vec};

mod board;
mod duel;
mod errors;
mod game;
mod storage;
mod types;

pub use errors::Error;
pub use types::*;

use game::{now, player, push_log};

/// Jugadores por sala.
pub const MIN_PLAYERS: u32 = 2;
pub const MAX_PLAYERS: u32 = 4;
/// Largo del código de sala.
pub const CODE_LEN: u32 = 4;

#[contract]
pub struct TicoTrail;

// ---------- helpers internos ----------

fn load(env: &Env, code: &String) -> Result<Room, Error> {
    storage::load_room(env, code).ok_or(Error::RoomNotFound)
}

/// Índice del jugador `addr` en la sala.
fn index_of(room: &Room, addr: &Address) -> Result<u32, Error> {
    for i in 0..room.players.len() {
        let p = player(room, i);
        if !p.bot && p.addr == *addr {
            return Ok(i);
        }
    }
    Err(Error::NotAPlayer)
}

/// Autoriza una acción del juego hecha "por" `player`.
///
/// Si el jugador tiene una llave de sesión vigente, la acción la firma esa
/// llave (sin abrir la wallet); si no, la firma el jugador mismo. La llave de
/// sesión solo sirve para las funciones del juego que pasan por aquí: no
/// puede registrar otra sesión ni cambiar el tablero.
/// Cada uso extiende la sesión (y su TTL) mientras el jugador siga activo.
fn authorize(env: &Env, player: &Address) {
    match storage::load_session(env, player) {
        Some(mut s) if env.ledger().sequence() <= s.expires => {
            s.key.require_auth();
            let seq = env.ledger().sequence();
            if s.expires - seq < storage::SESSION_TTL_THRESHOLD {
                s.expires = seq + storage::SESSION_LEDGERS;
                storage::save_session(env, player, &s);
            }
        }
        _ => player.require_auth(),
    }
}

/// El jugador respondió a tiempo: se le reinicia el contador de ausencias.
fn responded(room: &mut Room, idx: u32) {
    let mut p = player(room, idx);
    p.missed = 0;
    room.players.set(idx, p);
}

/// Después de cada acción: el bot juega lo que le toque, se guarda la sala
/// (extendiendo su TTL temporary) y se extiende el TTL de la instancia.
fn commit_room(env: &Env, room: &mut Room) {
    let board = storage::get_board(env);
    game::run_bots(env, room, &board);
    storage::save_room(env, room);
    storage::bump_instance(env);
}

fn new_player(addr: Address, bot: bool) -> Player {
    Player {
        addr,
        pos: 0,
        bot,
        skip: 0,
        missed: 0,
        duels: 0,
    }
}

/// Sin I ni O para que no se confundan con 1 y 0.
const LETTERS: &[u8; 24] = b"ABCDEFGHJKLMNPQRSTUVWXYZ";
/// 24^4 códigos posibles.
const CODE_SPACE: u64 = 331_776;

/// Convierte un número en un código de 4 letras. Multiplicar por un primo que
/// no divide a 24^4 es una biyección: códigos que se ven al azar, sin repetirse.
pub fn code_from_number(env: &Env, n: u64) -> String {
    let mut x = (n.wrapping_mul(7_919).wrapping_add(104_729)) % CODE_SPACE;
    let mut buf = [0u8; CODE_LEN as usize];
    for b in buf.iter_mut() {
        *b = LETTERS[(x % 24) as usize];
        x /= 24;
    }
    String::from_bytes(env, &buf)
}

/// Genera un código de sala libre.
///
/// No usamos el PRNG: la clave de la sala tiene que ser la misma al simular
/// la transacción y al ejecutarla (el footprint se calcula en la simulación),
/// y el PRNG da valores distintos en cada caso. Usamos un contador.
fn new_code(env: &Env) -> Result<String, Error> {
    let mut n = storage::next_room_number(env);
    for _ in 0..10 {
        let code = code_from_number(env, n);
        n += 1;
        if !storage::room_exists(env, &code) {
            storage::set_room_number(env, n);
            return Ok(code);
        }
    }
    Err(Error::CodeGenFailed)
}

fn new_room(env: &Env, code: String, creator: Address, practice: bool) -> Room {
    let mut players = Vec::new(env);
    players.push_back(new_player(creator.clone(), false));
    Room {
        code,
        creator,
        practice,
        status: Status::Lobby,
        players,
        turn: 0,
        deadline: 0,
        extra_turn: false,
        last_roll: 0,
        winner: None,
        duel: Vec::new(env),
        seq: 0,
        log: Vec::new(env),
        created_at: now(env),
        recorded: false,
    }
}

fn begin(env: &Env, room: &mut Room) {
    room.status = Status::Playing;
    room.turn = 0;
    room.deadline = now(env) + game::TURN_TIMEOUT_SECS + game::ANNOUNCE_GRACE_SECS;
    push_log(room, LogKind::Start, 0, room.players.len(), 0);
    for i in 0..room.players.len() {
        storage::touch_stats(env, &player(room, i).addr);
    }
}

#[contractimpl]
impl TicoTrail {
    /// Corre al desplegar: guarda el admin y el tablero por defecto en instance.
    pub fn __constructor(env: Env, admin: Address) {
        storage::set_admin(&env, &admin);
        storage::set_board(&env, &board::default_board(&env));
        storage::bump_instance(&env);
    }

    // ===================== salas =====================

    /// Crea una sala y devuelve su código de 4 letras.
    pub fn create_room(env: Env, creator: Address) -> Result<String, Error> {
        authorize(&env, &creator);
        let code = new_code(&env)?;
        let mut room = new_room(&env, code.clone(), creator.clone(), false);
        storage::touch_stats(&env, &creator);
        commit_room(&env, &mut room);
        Ok(code)
    }

    /// Se une a una sala en espera (máximo 4 jugadores).
    pub fn join_room(env: Env, code: String, player: Address) -> Result<(), Error> {
        authorize(&env, &player);
        let mut room = load(&env, &code)?;
        if room.status != Status::Lobby || room.practice {
            return Err(Error::NotInLobby);
        }
        if index_of(&room, &player).is_ok() {
            return Err(Error::AlreadyJoined);
        }
        if room.players.len() >= MAX_PLAYERS {
            return Err(Error::RoomFull);
        }
        room.players.push_back(new_player(player.clone(), false));
        storage::touch_stats(&env, &player);
        commit_room(&env, &mut room);
        Ok(())
    }

    /// Sale de una sala que todavía no empezó (el creador no puede salir).
    pub fn leave_room(env: Env, code: String, player: Address) -> Result<(), Error> {
        authorize(&env, &player);
        let mut room = load(&env, &code)?;
        if room.status != Status::Lobby {
            return Err(Error::NotInLobby);
        }
        if room.creator == player {
            return Err(Error::CreatorCannotLeave);
        }
        let idx = index_of(&room, &player)?;
        room.players.remove(idx);
        commit_room(&env, &mut room);
        Ok(())
    }

    /// El creador inicia la partida cuando hay entre 2 y 4 jugadores.
    pub fn start_game(env: Env, code: String, creator: Address) -> Result<(), Error> {
        authorize(&env, &creator);
        let mut room = load(&env, &code)?;
        if room.creator != creator {
            return Err(Error::NotCreator);
        }
        if room.status != Status::Lobby {
            return Err(Error::NotInLobby);
        }
        if room.players.len() < MIN_PLAYERS {
            return Err(Error::NotEnoughPlayers);
        }
        begin(&env, &mut room);
        commit_room(&env, &mut room);
        Ok(())
    }

    /// Modo práctica: crea una sala de 1 humano contra el rival automático
    /// (el contrato juega sus turnos en la misma transacción). Empieza ya.
    pub fn create_practice(env: Env, player: Address) -> Result<String, Error> {
        authorize(&env, &player);
        let code = new_code(&env)?;
        let mut room = new_room(&env, code.clone(), player.clone(), true);
        room.players
            .push_back(new_player(env.current_contract_address(), true));
        begin(&env, &mut room);
        commit_room(&env, &mut room);
        Ok(code)
    }

    // ===================== turno =====================

    /// Tira el dado (solo el jugador de turno).
    pub fn roll(env: Env, code: String, player: Address) -> Result<u32, Error> {
        authorize(&env, &player);
        let mut room = load(&env, &code)?;
        if room.status != Status::Playing {
            return Err(Error::NotPlaying);
        }
        let idx = index_of(&room, &player)?;
        if idx != room.turn {
            return Err(Error::NotYourTurn);
        }
        responded(&mut room, idx);
        let board = storage::get_board(&env);
        let dice = game::roll_die(&env);
        game::play_roll(&env, &mut room, &board, dice, false);
        commit_room(&env, &mut room);
        Ok(dice)
    }

    /// Después de sacar 6: escoge a qué rival retar (índice en players).
    pub fn choose_rival(env: Env, code: String, player: Address, rival: u32) -> Result<(), Error> {
        authorize(&env, &player);
        let mut room = load(&env, &code)?;
        if room.status != Status::ChoosingRival {
            return Err(Error::WrongPhase);
        }
        let idx = index_of(&room, &player)?;
        if idx != room.turn {
            return Err(Error::NotYourTurn);
        }
        if rival == idx || rival >= room.players.len() {
            return Err(Error::InvalidRival);
        }
        responded(&mut room, idx);
        duel::start(&env, &mut room, DuelReason::Six, idx, rival);
        commit_room(&env, &mut room);
        Ok(())
    }

    /// Tirada automática permisiva: cuando venció el plazo, CUALQUIER jugador
    /// de la sala puede llamarla. El contrato verifica el plazo contra el
    /// timestamp del ledger, así que nadie puede adelantarse.
    ///  - Esperando dado: tira por el jugador de turno.
    ///  - Esperando rival: escoge uno al azar.
    ///  - Duelo: resuelve contra quien no respondió.
    pub fn auto_roll(env: Env, code: String, caller: Address) -> Result<(), Error> {
        authorize(&env, &caller);
        let mut room = load(&env, &code)?;
        index_of(&room, &caller)?;
        let board = storage::get_board(&env);
        match room.status {
            Status::Playing | Status::ChoosingRival => {
                if now(&env) <= room.deadline {
                    return Err(Error::TooEarly);
                }
                let idx = room.turn;
                let mut p = player(&room, idx);
                p.missed += 1;
                room.players.set(idx, p);
                if room.status == Status::Playing {
                    let dice = game::roll_die(&env);
                    game::play_roll(&env, &mut room, &board, dice, true);
                } else {
                    let rival = game::pick(&env, &game::rivals(&room, idx));
                    duel::start(&env, &mut room, DuelReason::Six, idx, rival);
                }
            }
            Status::Dueling => duel::timeout(&env, &mut room)?,
            _ => return Err(Error::NotPlaying),
        }
        commit_room(&env, &mut room);
        Ok(())
    }

    // ===================== duelos =====================

    /// Piedra, papel o tijera, fase 1: manda sha256(jugada || sal).
    /// jugada: 1 piedra, 2 papel, 3 tijera (1 byte); sal: 32 bytes al azar.
    pub fn commit_move(env: Env, code: String, player: Address, hash: BytesN<32>) -> Result<(), Error> {
        authorize(&env, &player);
        let mut room = load(&env, &code)?;
        let idx = index_of(&room, &player)?;
        duel::commit(&env, &mut room, idx, hash)?;
        responded(&mut room, idx);
        commit_room(&env, &mut room);
        Ok(())
    }

    /// Piedra, papel o tijera, fase 2: revela jugada y sal.
    pub fn reveal_move(
        env: Env,
        code: String,
        player: Address,
        choice: u32,
        salt: BytesN<32>,
    ) -> Result<(), Error> {
        authorize(&env, &player);
        let mut room = load(&env, &code)?;
        let idx = index_of(&room, &player)?;
        duel::reveal(&env, &mut room, idx, choice, salt)?;
        responded(&mut room, idx);
        commit_room(&env, &mut room);
        Ok(())
    }

    /// Duelo de dados: tira tu dado.
    pub fn duel_roll(env: Env, code: String, player: Address) -> Result<(), Error> {
        authorize(&env, &player);
        let mut room = load(&env, &code)?;
        let idx = index_of(&room, &player)?;
        duel::roll(&env, &mut room, idx)?;
        responded(&mut room, idx);
        commit_room(&env, &mut room);
        Ok(())
    }

    /// Pasa el resultado de una partida terminada al perfil (persistent) de
    /// cada jugador y al ranking. Cualquiera puede llamarla, una sola vez.
    /// Es una llamada aparte porque quién gana depende del azar (ver game::finish).
    pub fn record_result(env: Env, code: String) -> Result<(), Error> {
        let mut room = load(&env, &code)?;
        if room.status != Status::Finished {
            return Err(Error::NotFinished);
        }
        if room.recorded {
            return Err(Error::AlreadyRecorded);
        }
        game::record_result(&env, &mut room);
        storage::save_room(&env, &room);
        storage::bump_instance(&env);
        Ok(())
    }

    // ===================== sesión =====================

    /// Registra una llave de sesión (firma la WALLET del jugador, una sola vez).
    /// Desde ahí las acciones del juego las puede firmar `session` durante
    /// ~1 día (SESSION_LEDGERS). Reemplaza cualquier sesión anterior.
    pub fn start_session(env: Env, player: Address, session: Address) -> Result<Session, Error> {
        player.require_auth();
        if session == player {
            return Err(Error::InvalidSession);
        }
        let s = Session {
            key: session,
            expires: env.ledger().sequence() + storage::SESSION_LEDGERS,
        };
        storage::save_session(&env, &player, &s);
        storage::bump_instance(&env);
        Ok(s)
    }

    /// Termina la sesión (la puede cerrar el jugador o la llave misma).
    pub fn end_session(env: Env, player: Address) {
        authorize(&env, &player);
        storage::remove_session(&env, &player);
    }

    /// Sesión vigente del jugador: lista vacía si no tiene.
    pub fn get_session(env: Env, player: Address) -> Vec<Session> {
        let mut out = Vec::new(&env);
        if let Some(s) = storage::load_session(&env, &player) {
            if env.ledger().sequence() <= s.expires {
                out.push_back(s);
            }
        }
        out
    }

    // ===================== lecturas =====================

    pub fn get_room(env: Env, code: String) -> Result<Room, Error> {
        load(&env, &code)
    }

    pub fn get_board(env: Env) -> Board {
        storage::get_board(&env)
    }

    pub fn get_stats(env: Env, player: Address) -> PlayerStats {
        storage::load_stats(&env, &player)
    }

    pub fn get_ranking(env: Env) -> Vec<RankEntry> {
        storage::load_ranking(&env)
    }

    pub fn get_config(_env: Env) -> Config {
        Config {
            board_size: board::GOAL,
            min_players: MIN_PLAYERS,
            max_players: MAX_PLAYERS,
            turn_timeout: game::TURN_TIMEOUT_SECS,
            duel_timeout: duel::DUEL_TIMEOUT_SECS,
            announce_grace: game::ANNOUNCE_GRACE_SECS,
            session_ledgers: storage::SESSION_LEDGERS,
        }
    }

    /// Hash que hay que mandar en commit_move (útil para probar desde la CLI).
    pub fn hash_move(env: Env, choice: u32, salt: BytesN<32>) -> BytesN<32> {
        duel::commitment(&env, choice, &salt)
    }

    // ===================== admin =====================

    /// Cambia el tablero (solo el admin). Vive en instance storage.
    pub fn set_board(env: Env, admin: Address, board: Board) -> Result<(), Error> {
        admin.require_auth();
        if storage::get_admin(&env) != admin {
            return Err(Error::NotAdmin);
        }
        board::validate(&board)?;
        storage::set_board(&env, &board);
        storage::bump_instance(&env);
        Ok(())
    }

    /// Extiende el TTL de la instancia sin jugar (cualquiera puede pagarlo).
    pub fn extend_ttl(env: Env) {
        storage::bump_instance(&env);
    }
}

#[cfg(test)]
mod test;
