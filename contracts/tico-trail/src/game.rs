// Reglas del juego: dado, movimiento, casillas especiales, turnos y fin.
// Los duelos están en duel.rs.
use soroban_sdk::{Env, Vec};

use crate::board::GOAL;
use crate::duel;
use crate::storage;
use crate::types::{Board, DuelReason, LogEntry, LogKind, Player, RankEntry, Room, Status, Tile};

/// Segundos para tirar el dado (o escoger rival) antes de que cualquier
/// jugador pueda forzar una tirada automática.
pub const TURN_TIMEOUT_SECS: u64 = 15;
/// Tiempo extra para que el frontend muestre los anuncios (3 s cada uno:
/// lo que hiciste, "turno de...", lo que hizo el rival) antes de que corran
/// los 15 s del siguiente jugador.
pub const ANNOUNCE_GRACE_SECS: u64 = 9;
/// Retroceso del perdedor según el motivo del duelo.
pub const SIX_DUEL_PENALTY: u32 = 5;
pub const COLLISION_PENALTY: u32 = 3;
/// Máximo de jugadores en la misma casilla (la salida no tiene límite).
pub const MAX_PER_TILE: u32 = 2;
/// Cuántos eventos recientes guarda la sala.
pub const LOG_SIZE: u32 = 16;
/// Cara del dado que provoca un duelo.
pub const DUEL_FACE: u32 = 6;

pub fn now(env: &Env) -> u64 {
    env.ledger().timestamp()
}

/// Dado de 6 caras con el PRNG del entorno.
pub fn roll_die(env: &Env) -> u32 {
    env.prng().gen_range::<u64>(1..=6) as u32
}

pub fn push_log(room: &mut Room, kind: LogKind, player: u32, a: u32, b: u32) {
    room.seq += 1;
    room.log.push_back(LogEntry {
        seq: room.seq,
        kind,
        player,
        a,
        b,
    });
    while room.log.len() > LOG_SIZE {
        room.log.pop_front();
    }
}

pub fn player(room: &Room, idx: u32) -> Player {
    room.players.get(idx).unwrap()
}

fn set_pos(room: &mut Room, idx: u32, pos: u32) {
    let mut p = player(room, idx);
    p.pos = pos;
    room.players.set(idx, p);
}

/// Jugadores (distintos de `except`) parados en `pos`.
pub fn occupants(room: &Room, pos: u32, except: u32) -> Vec<u32> {
    let mut out = Vec::new(room.players.env());
    for i in 0..room.players.len() {
        if i != except && player(room, i).pos == pos {
            out.push_back(i);
        }
    }
    out
}

/// Índices de todos los rivales de `idx`.
pub fn rivals(room: &Room, idx: u32) -> Vec<u32> {
    let mut out = Vec::new(room.players.env());
    for i in 0..room.players.len() {
        if i != idx {
            out.push_back(i);
        }
    }
    out
}

/// Escoge un elemento al azar.
pub fn pick(env: &Env, v: &Vec<u32>) -> u32 {
    let i = env.prng().gen_range::<u64>(0..v.len() as u64) as u32;
    v.get(i).unwrap()
}

/// Juega una tirada del jugador de turno con el valor `dice` ya decidido.
/// `auto` indica que fue una tirada automática (plazo vencido o bot).
pub fn play_roll(env: &Env, room: &mut Room, board: &Board, dice: u32, auto: bool) {
    let idx = room.turn;
    room.last_roll = dice;
    push_log(room, LogKind::Roll, idx, dice, auto as u32);

    if dice == DUEL_FACE {
        // Duelo: quien tira escoge rival y no avanza.
        let options = rivals(room, idx);
        if auto || options.len() == 1 || player(room, idx).bot {
            let rival = pick(env, &options);
            duel::start(env, room, DuelReason::Six, idx, rival);
        } else {
            room.status = Status::ChoosingRival;
            room.deadline = now(env) + TURN_TIMEOUT_SECS + ANNOUNCE_GRACE_SECS;
        }
        return;
    }

    move_player(env, room, board, idx, dice);
}

/// Aplica el efecto de la casilla `pos` (una sola vez: las casillas
/// especiales no se encadenan). Devuelve la casilla final.
pub fn apply_tile(room: &mut Room, board: &Board, idx: u32, pos: u32) -> u32 {
    let tile = board.tiles.get(pos).unwrap_or(Tile::Normal);
    let new_pos = match tile {
        Tile::Normal => return pos,
        Tile::Advance(n) => (pos + n).min(GOAL),
        Tile::Back(n) => pos.saturating_sub(n),
        Tile::Wave => pos.saturating_sub(2),
        Tile::Tunnel => (pos + 2).min(GOAL),
        Tile::Volcano => board.mountain_start.min(pos),
        Tile::Storm => {
            let mut p = player(room, idx);
            p.skip += 1;
            room.players.set(idx, p);
            pos
        }
        Tile::Frog => {
            room.extra_turn = true;
            pos
        }
    };
    set_pos(room, idx, new_pos);
    push_log(room, LogKind::Special, idx, new_pos, pos);
    new_pos
}

/// Mueve al jugador `steps` casillas, aplica la casilla especial y revisa
/// si hay choque con otro jugador.
pub fn move_player(env: &Env, room: &mut Room, board: &Board, idx: u32, steps: u32) {
    let pos = (player(room, idx).pos + steps).min(GOAL);
    set_pos(room, idx, pos);
    push_log(room, LogKind::Move, idx, pos, 0);
    if pos == GOAL {
        finish(room, idx);
        return;
    }

    let pos = apply_tile(room, board, idx, pos);
    if pos == GOAL {
        finish(room, idx);
        return;
    }

    // Casilla ocupada (la salida no cuenta): duelo con quien ya estaba.
    if pos != 0 {
        let others = occupants(room, pos, idx);
        if !others.is_empty() {
            let rival = pick(env, &others);
            duel::start(env, room, DuelReason::Collision, idx, rival);
            return;
        }
    }
    end_turn(env, room);
}

/// Hace retroceder al perdedor de un duelo. No hay duelo extra si cae sobre
/// otro jugador, pero se respeta el máximo de 2 por casilla y nunca se baja
/// de la salida.
pub fn retreat(room: &mut Room, idx: u32, steps: u32) {
    let mut pos = player(room, idx).pos.saturating_sub(steps);
    while pos > 0 && occupants(room, pos, idx).len() >= MAX_PER_TILE {
        pos -= 1;
    }
    set_pos(room, idx, pos);
    push_log(room, LogKind::Retreat, idx, pos, steps);
}

/// Pasa el turno (o da el turno extra de la rana) y reinicia el plazo.
pub fn end_turn(env: &Env, room: &mut Room) {
    if room.status == Status::Finished {
        return;
    }
    room.status = Status::Playing;
    room.set_duel(None);
    if room.extra_turn {
        room.extra_turn = false;
        push_log(room, LogKind::ExtraTurn, room.turn, 0, 0);
    } else {
        let n = room.players.len();
        // Como mucho 2 vueltas: cada salto consume un turno perdido.
        for _ in 0..(2 * n + 1) {
            room.turn = (room.turn + 1) % n;
            let mut p = player(room, room.turn);
            if p.skip == 0 {
                break;
            }
            p.skip -= 1;
            room.players.set(room.turn, p);
            push_log(room, LogKind::Skip, room.turn, 0, 0);
        }
    }
    room.deadline = now(env) + TURN_TIMEOUT_SECS + ANNOUNCE_GRACE_SECS;
}

/// Alguien llegó al tesoro: termina la partida.
///
/// Ojo: aquí NO se escriben las estadísticas. Quién gana depende del PRNG, y
/// el PRNG da otro resultado al simular la transacción que al ejecutarla de
/// verdad; si la escritura de Stats/Ranking dependiera del azar, el
/// footprint de la simulación no incluiría esas claves y la transacción
/// fallaría. Por eso el resultado se registra en una llamada aparte y
/// determinista: record_result.
pub fn finish(room: &mut Room, idx: u32) {
    let winner = player(room, idx);
    room.status = Status::Finished;
    room.set_duel(None);
    room.winner = Some(winner.addr.clone());
    push_log(room, LogKind::Win, idx, GOAL, 0);
}

/// Pasa el resultado de una partida terminada al perfil persistente de cada
/// jugador (y al ranking si no era práctica). Solo una vez por partida.
pub fn record_result(env: &Env, room: &mut Room) {
    let t = now(env);
    for i in 0..room.players.len() {
        let p = player(room, i);
        if p.bot {
            continue;
        }
        let won = room.winner == Some(p.addr.clone());
        let mut s = storage::load_stats(env, &p.addr);
        s.games += 1;
        s.duels_won += p.duels;
        s.last_played = t;
        if won {
            s.treasures += 1;
            if !room.practice {
                s.wins += 1;
            }
        }
        storage::save_stats(env, &p.addr, &s);
        if won && !room.practice {
            update_ranking(env, &p.addr, s.wins, s.treasures);
        }
    }
    room.recorded = true;
}

/// Tamaño del ranking global.
pub const RANKING_SIZE: u32 = 10;

/// Inserta/actualiza al jugador en el top 10 (ordenado por victorias).
pub fn update_ranking(env: &Env, addr: &soroban_sdk::Address, wins: u32, treasures: u32) {
    let old = storage::load_ranking(env);
    let mut out: Vec<RankEntry> = Vec::new(env);
    let entry = RankEntry {
        player: addr.clone(),
        wins,
        treasures,
    };
    let mut placed = false;
    for e in old.iter() {
        if e.player == *addr {
            continue;
        }
        if !placed && (wins > e.wins || (wins == e.wins && treasures > e.treasures)) {
            out.push_back(entry.clone());
            placed = true;
        }
        out.push_back(e);
    }
    if !placed {
        out.push_back(entry);
    }
    while out.len() > RANKING_SIZE {
        out.pop_back();
    }
    storage::save_ranking(env, &out);
}

/// Juega los turnos del rival automático (modo práctica) dentro de la misma
/// transacción, hasta que le toque a un humano o la partida termine.
pub fn run_bots(env: &Env, room: &mut Room, board: &Board) {
    for _ in 0..32 {
        match room.status {
            Status::Playing if player(room, room.turn).bot => {
                let dice = roll_die(env);
                play_roll(env, room, board, dice, true);
            }
            _ => return,
        }
    }
}
