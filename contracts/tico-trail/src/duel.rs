// Duelos entre dos jugadores.
//
// El contrato escoge al azar uno de dos tipos:
//   1. Piedra, papel o tijera con commit-reveal: primero cada jugador manda
//      sha256(jugada || sal) sin revelar nada; cuando los dos mandaron su
//      hash, cada uno revela jugada y sal y el contrato verifica el hash.
//      Así nadie puede esperar a ver la jugada del otro. Empate = otra ronda.
//   2. Duelo de dados: cada quien tira un dado, gana el mayor; empate = otra ronda.
//
// Cada fase tiene un plazo (DUEL_TIMEOUT_SECS). Pasado el plazo cualquier
// jugador puede forzar la resolución: quien no mandó/reveló su jugada pierde,
// y en el duelo de dados se le tira automático.
use soroban_sdk::{Bytes, BytesN, Env};

use crate::errors::Error;
use crate::game::{self, now, player, push_log, roll_die};
use crate::types::{Duel, DuelKind, DuelPhase, DuelReason, LogKind, Room, Status};

/// Plazo de cada fase del duelo (commit, reveal o tirada).
pub const DUEL_TIMEOUT_SECS: u64 = 30;

pub const ROCK: u32 = 1;
pub const PAPER: u32 = 2;
pub const SCISSORS: u32 = 3;

/// Hash que se compromete en la fase commit: sha256(jugada como 1 byte || sal de 32 bytes).
pub fn commitment(env: &Env, choice: u32, salt: &BytesN<32>) -> BytesN<32> {
    let mut data = Bytes::new(env);
    data.push_back(choice as u8);
    data.append(&Bytes::from(salt.clone()));
    env.crypto().sha256(&data).to_bytes()
}

/// ¿La jugada x le gana a la jugada y?
pub fn beats(x: u32, y: u32) -> bool {
    (x == ROCK && y == SCISSORS) || (x == PAPER && y == ROCK) || (x == SCISSORS && y == PAPER)
}

/// Inicia un duelo de tipo aleatorio.
pub fn start(env: &Env, room: &mut Room, reason: DuelReason, a: u32, b: u32) {
    let kind = if env.prng().gen_range::<u64>(0..=1) == 0 {
        DuelKind::Rps
    } else {
        DuelKind::Dice
    };
    start_kind(env, room, reason, a, b, kind);
}

pub fn start_kind(env: &Env, room: &mut Room, reason: DuelReason, a: u32, b: u32, kind: DuelKind) {
    room.status = Status::Dueling;
    room.set_duel(Some(Duel {
        kind,
        reason,
        phase: if kind == DuelKind::Rps {
            DuelPhase::Commit
        } else {
            DuelPhase::Roll
        },
        a,
        b,
        commit_a: None,
        commit_b: None,
        move_a: 0,
        move_b: 0,
        deadline: now(env) + DUEL_TIMEOUT_SECS,
        round: 1,
    }));
    push_log(room, LogKind::DuelStart, a, b, (kind == DuelKind::Dice) as u32);
    advance(env, room);
}

fn current(room: &Room) -> Result<Duel, Error> {
    if room.status != Status::Dueling {
        return Err(Error::NoDuel);
    }
    room.get_duel().ok_or(Error::NoDuel)
}

/// Lado del jugador en el duelo: true = a, false = b.
fn side(d: &Duel, idx: u32) -> Result<bool, Error> {
    if idx == d.a {
        Ok(true)
    } else if idx == d.b {
        Ok(false)
    } else {
        Err(Error::NotInDuel)
    }
}

pub fn commit(env: &Env, room: &mut Room, idx: u32, hash: BytesN<32>) -> Result<(), Error> {
    let mut d = current(room)?;
    let is_a = side(&d, idx)?;
    if d.phase != DuelPhase::Commit {
        return Err(Error::WrongPhase);
    }
    let slot = if is_a { &mut d.commit_a } else { &mut d.commit_b };
    if slot.is_some() {
        return Err(Error::AlreadyCommitted);
    }
    *slot = Some(hash);
    room.set_duel(Some(d));
    advance(env, room);
    Ok(())
}

pub fn reveal(
    env: &Env,
    room: &mut Room,
    idx: u32,
    choice: u32,
    salt: BytesN<32>,
) -> Result<(), Error> {
    let mut d = current(room)?;
    let is_a = side(&d, idx)?;
    if d.phase != DuelPhase::Reveal {
        return Err(Error::WrongPhase);
    }
    if !(ROCK..=SCISSORS).contains(&choice) {
        return Err(Error::InvalidChoice);
    }
    let (committed, mv) = if is_a {
        (d.commit_a.clone(), &mut d.move_a)
    } else {
        (d.commit_b.clone(), &mut d.move_b)
    };
    if *mv != 0 {
        return Err(Error::AlreadyRevealed);
    }
    if committed != Some(commitment(env, choice, &salt)) {
        return Err(Error::BadReveal);
    }
    *mv = choice;
    room.set_duel(Some(d));
    advance(env, room);
    Ok(())
}

pub fn roll(env: &Env, room: &mut Room, idx: u32) -> Result<(), Error> {
    let mut d = current(room)?;
    let is_a = side(&d, idx)?;
    if d.phase != DuelPhase::Roll {
        return Err(Error::WrongPhase);
    }
    let mv = if is_a { &mut d.move_a } else { &mut d.move_b };
    if *mv != 0 {
        return Err(Error::AlreadyRolled);
    }
    *mv = roll_die(env);
    room.set_duel(Some(d));
    advance(env, room);
    Ok(())
}

/// Hace que el rival automático juegue su parte y avanza de fase cuando los
/// dos ya jugaron. Resuelve el duelo cuando hay ganador.
fn advance(env: &Env, room: &mut Room) {
    for _ in 0..8 {
        let mut d = match room.get_duel() {
            Some(d) if room.status == Status::Dueling => d,
            _ => return,
        };
        let bot_a = player(room, d.a).bot;
        let bot_b = player(room, d.b).bot;
        match d.phase {
            DuelPhase::Commit => {
                // El bot no necesita esconder nada: escoge su jugada recién
                // en la fase reveal, cuando el humano ya está comprometido.
                let placeholder = BytesN::from_array(env, &[0u8; 32]);
                if bot_a && d.commit_a.is_none() {
                    d.commit_a = Some(placeholder.clone());
                }
                if bot_b && d.commit_b.is_none() {
                    d.commit_b = Some(placeholder);
                }
                if d.commit_a.is_some() && d.commit_b.is_some() {
                    d.phase = DuelPhase::Reveal;
                    d.deadline = now(env) + DUEL_TIMEOUT_SECS;
                    room.set_duel(Some(d));
                    continue;
                }
                room.set_duel(Some(d));
                return;
            }
            DuelPhase::Reveal => {
                if bot_a && d.move_a == 0 {
                    d.move_a = env.prng().gen_range::<u64>(1..=3) as u32;
                }
                if bot_b && d.move_b == 0 {
                    d.move_b = env.prng().gen_range::<u64>(1..=3) as u32;
                }
                if d.move_a == 0 || d.move_b == 0 {
                    room.set_duel(Some(d));
                    return;
                }
                if d.move_a == d.move_b {
                    new_round(env, room, d);
                    continue;
                }
                let a_wins = beats(d.move_a, d.move_b);
                room.set_duel(Some(d.clone()));
                settle(env, room, &d, a_wins);
                return;
            }
            DuelPhase::Roll => {
                if bot_a && d.move_a == 0 {
                    d.move_a = roll_die(env);
                }
                if bot_b && d.move_b == 0 {
                    d.move_b = roll_die(env);
                }
                if d.move_a == 0 || d.move_b == 0 {
                    room.set_duel(Some(d));
                    return;
                }
                if d.move_a == d.move_b {
                    new_round(env, room, d);
                    continue;
                }
                let a_wins = d.move_a > d.move_b;
                room.set_duel(Some(d.clone()));
                settle(env, room, &d, a_wins);
                return;
            }
        }
    }
}

/// Empate: se repite el duelo (mismo tipo) con plazo nuevo.
fn new_round(env: &Env, room: &mut Room, mut d: Duel) {
    d.round += 1;
    d.commit_a = None;
    d.commit_b = None;
    d.move_a = 0;
    d.move_b = 0;
    d.phase = if d.kind == DuelKind::Rps {
        DuelPhase::Commit
    } else {
        DuelPhase::Roll
    };
    d.deadline = now(env) + DUEL_TIMEOUT_SECS;
    push_log(room, LogKind::DuelTie, d.a, d.round, d.b);
    room.set_duel(Some(d));
}

fn settle(env: &Env, room: &mut Room, d: &Duel, a_wins: bool) {
    push_log(room, LogKind::DuelMoves, d.a, d.move_a, d.move_b);
    let (w, l) = if a_wins { (d.a, d.b) } else { (d.b, d.a) };
    resolve(env, room, d.reason, w, l);
}

/// Aplica el resultado: el perdedor retrocede y se pasa el turno.
pub fn resolve(env: &Env, room: &mut Room, reason: DuelReason, winner: u32, loser: u32) {
    let penalty = match reason {
        DuelReason::Six => game::SIX_DUEL_PENALTY,
        DuelReason::Collision => game::COLLISION_PENALTY,
    };
    push_log(room, LogKind::DuelWin, winner, loser, penalty);
    // Se cuenta en la sala y se pasa al perfil en record_result (ver game::finish).
    let mut w = player(room, winner);
    w.duels += 1;
    room.players.set(winner, w);
    game::retreat(room, loser, penalty);
    room.set_duel(None);
    game::end_turn(env, room);
}

fn mark_missed(room: &mut Room, idx: u32) {
    let mut p = player(room, idx);
    p.missed += 1;
    room.players.set(idx, p);
}

/// Venció el plazo del duelo: se resuelve sin esperar al que no respondió.
pub fn timeout(env: &Env, room: &mut Room) -> Result<(), Error> {
    let mut d = current(room)?;
    if now(env) <= d.deadline {
        return Err(Error::TooEarly);
    }
    let (done_a, done_b) = match d.phase {
        DuelPhase::Commit => (d.commit_a.is_some(), d.commit_b.is_some()),
        DuelPhase::Reveal => (d.move_a != 0, d.move_b != 0),
        DuelPhase::Roll => {
            // Duelo de dados: se tira por quien no tiró, y los empates se
            // repiten aquí mismo hasta que haya ganador.
            if d.move_a == 0 {
                mark_missed(room, d.a);
                d.move_a = roll_die(env);
            }
            if d.move_b == 0 {
                mark_missed(room, d.b);
                d.move_b = roll_die(env);
            }
            while d.move_a == d.move_b {
                d.move_a = roll_die(env);
                d.move_b = roll_die(env);
            }
            room.set_duel(Some(d.clone()));
            let a_wins = d.move_a > d.move_b;
            settle(env, room, &d, a_wins);
            return Ok(());
        }
    };
    if !done_a {
        mark_missed(room, d.a);
    }
    if !done_b {
        mark_missed(room, d.b);
    }
    // Pierde quien no respondió; si ninguno respondió, se sortea.
    let a_wins = match (done_a, done_b) {
        (true, false) => true,
        (false, true) => false,
        _ => env.prng().gen_range::<u64>(0..=1) == 0,
    };
    settle(env, room, &d, a_wins);
    Ok(())
}
