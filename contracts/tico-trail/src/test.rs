// Pruebas del contrato. Se corren con:  cargo test
//
// Para probar reglas que dependen del dado usamos env.as_contract(...) y
// llamamos directamente a la lógica interna con un valor de dado fijo; para
// el resto usamos el cliente generado (como lo haría el frontend).
extern crate std;

use super::*;
use crate::board::GOAL;
use crate::duel::{commitment, PAPER, ROCK, SCISSORS};
use crate::storage::*;
use soroban_sdk::testutils::storage::{Instance as _, Persistent as _, Temporary as _};
use soroban_sdk::testutils::{Address as _, Ledger as _};

struct Setup {
    env: Env,
    id: Address,
    client: TicoTrailClient<'static>,
    admin: Address,
}

fn setup() -> Setup {
    let env = Env::default();
    env.mock_all_auths();
    let admin = Address::generate(&env);
    let id = env.register(TicoTrail, (&admin,));
    let client = TicoTrailClient::new(&env, &id);
    Setup {
        env,
        id,
        client,
        admin,
    }
}

impl Setup {
    fn users(&self, n: usize) -> std::vec::Vec<Address> {
        (0..n).map(|_| Address::generate(&self.env)).collect()
    }

    /// Crea una sala con `n` jugadores y la inicia.
    fn started(&self, n: usize) -> (String, std::vec::Vec<Address>) {
        let u = self.users(n);
        let code = self.client.create_room(&u[0]);
        for p in &u[1..] {
            self.client.join_room(&code, p);
        }
        self.client.start_game(&code, &u[0]);
        (code, u)
    }

    fn room(&self, code: &String) -> Room {
        self.client.get_room(code)
    }

    /// Modifica la sala guardada (para preparar escenarios).
    fn edit(&self, code: &String, f: impl FnOnce(&mut Room)) {
        self.env.as_contract(&self.id, || {
            let mut r = load_room(&self.env, code).unwrap();
            f(&mut r);
            save_room(&self.env, &r);
        });
    }

    /// Juega una tirada con un dado fijo para el jugador de turno.
    fn force_roll(&self, code: &String, dice: u32) {
        self.env.as_contract(&self.id, || {
            let mut r = load_room(&self.env, code).unwrap();
            let board = get_board(&self.env);
            game::play_roll(&self.env, &mut r, &board, dice, false);
            game::run_bots(&self.env, &mut r, &board);
            save_room(&self.env, &r);
        });
    }

    fn set_positions(&self, code: &String, pos: &[u32]) {
        self.edit(code, |r| {
            for (i, p) in pos.iter().enumerate() {
                let mut pl = r.players.get(i as u32).unwrap();
                pl.pos = *p;
                r.players.set(i as u32, pl);
            }
        });
    }

    fn pos(&self, code: &String, i: u32) -> u32 {
        self.room(code).players.get(i).unwrap().pos
    }

    fn advance_time(&self, secs: u64) {
        let t = self.env.ledger().timestamp();
        self.env.ledger().set_timestamp(t + secs);
    }

    /// Inicia un duelo de un tipo fijo entre a y b.
    fn force_duel(&self, code: &String, reason: DuelReason, a: u32, b: u32, kind: DuelKind) {
        self.env.as_contract(&self.id, || {
            let mut r = load_room(&self.env, code).unwrap();
            duel::start_kind(&self.env, &mut r, reason, a, b, kind);
            save_room(&self.env, &r);
        });
    }

    /// Juega la partida completa respondiendo por todos los humanos.
    fn play_out(&self, code: &String, users: &[Address]) -> Room {
        let salt = BytesN::from_array(&self.env, &[7u8; 32]);
        for _ in 0..2000 {
            let r = self.room(code);
            let addr = |i: u32| r.players.get(i).unwrap().addr;
            match r.status {
                Status::Finished => {
                    if !r.recorded {
                        self.client.record_result(code);
                    }
                    return self.room(code);
                }
                Status::Playing => {
                    self.client.roll(code, &addr(r.turn));
                }
                Status::ChoosingRival => {
                    let rival = if r.turn == 0 { 1 } else { 0 };
                    self.client.choose_rival(code, &addr(r.turn), &rival);
                }
                Status::Dueling => {
                    let d = r.get_duel().unwrap();
                    let human = |i: u32| !r.players.get(i).unwrap().bot;
                    // a juega piedra; b alterna según la ronda para que haya ganador.
                    let choice = |i: u32| {
                        if i == d.a {
                            ROCK
                        } else if d.round % 2 == 0 {
                            PAPER
                        } else {
                            SCISSORS
                        }
                    };
                    for i in [d.a, d.b] {
                        if !human(i) {
                            continue;
                        }
                        let (c, m) = if i == d.a {
                            (d.commit_a.is_some(), d.move_a)
                        } else {
                            (d.commit_b.is_some(), d.move_b)
                        };
                        match d.phase {
                            DuelPhase::Commit if !c => {
                                let h = self.client.hash_move(&choice(i), &salt);
                                self.client.commit_move(code, &addr(i), &h);
                                break;
                            }
                            DuelPhase::Reveal if m == 0 => {
                                self.client.reveal_move(code, &addr(i), &choice(i), &salt);
                                break;
                            }
                            DuelPhase::Roll if m == 0 => {
                                self.client.duel_roll(code, &addr(i));
                                break;
                            }
                            _ => {}
                        }
                    }
                }
                Status::Lobby => panic!("la sala no empezó"),
            }
        }
        let _ = users;
        panic!("la partida no terminó");
    }
}

// ---------------------------------------------------------------- salas

#[test]
fn crea_sala_con_codigo_de_4_letras() {
    let s = setup();
    let u = s.users(1);
    let code = s.client.create_room(&u[0]);
    assert_eq!(code.len(), 4);
    let mut buf = [0u8; 4];
    code.copy_into_slice(&mut buf);
    assert!(buf.iter().all(|c| c.is_ascii_uppercase()));
    let r = s.room(&code);
    assert_eq!(r.status, Status::Lobby);
    assert_eq!(r.players.len(), 1);
    assert_eq!(r.creator, u[0]);
}

#[test]
fn maximo_4_jugadores_y_sin_repetir() {
    let s = setup();
    let u = s.users(5);
    let code = s.client.create_room(&u[0]);
    assert_eq!(s.client.try_join_room(&code, &u[0]), Err(Ok(Error::AlreadyJoined)));
    for p in &u[1..4] {
        s.client.join_room(&code, p);
    }
    assert_eq!(s.client.try_join_room(&code, &u[4]), Err(Ok(Error::RoomFull)));
    assert_eq!(s.room(&code).players.len(), 4);
}

#[test]
fn sala_inexistente() {
    let s = setup();
    let u = s.users(1);
    let code = String::from_str(&s.env, "ZZZZ");
    assert_eq!(s.client.try_join_room(&code, &u[0]), Err(Ok(Error::RoomNotFound)));
}

#[test]
fn solo_el_creador_inicia_y_con_minimo_2() {
    let s = setup();
    let u = s.users(2);
    let code = s.client.create_room(&u[0]);
    assert_eq!(s.client.try_start_game(&code, &u[0]), Err(Ok(Error::NotEnoughPlayers)));
    s.client.join_room(&code, &u[1]);
    assert_eq!(s.client.try_start_game(&code, &u[1]), Err(Ok(Error::NotCreator)));
    s.client.start_game(&code, &u[0]);
    let r = s.room(&code);
    assert_eq!(r.status, Status::Playing);
    assert_eq!(r.turn, 0);
    assert_eq!(r.deadline, game::TURN_TIMEOUT_SECS + game::ANNOUNCE_GRACE_SECS);
    // Ya empezó: nadie más entra.
    let late = s.users(1);
    assert_eq!(s.client.try_join_room(&code, &late[0]), Err(Ok(Error::NotInLobby)));
}

#[test]
fn salir_de_la_sala_antes_de_empezar() {
    let s = setup();
    let u = s.users(2);
    let code = s.client.create_room(&u[0]);
    s.client.join_room(&code, &u[1]);
    assert_eq!(s.client.try_leave_room(&code, &u[0]), Err(Ok(Error::CreatorCannotLeave)));
    s.client.leave_room(&code, &u[1]);
    assert_eq!(s.room(&code).players.len(), 1);
}

#[test]
#[should_panic]
fn crear_sala_requiere_firma() {
    let env = Env::default();
    let admin = Address::generate(&env);
    let id = env.register(TicoTrail, (&admin,));
    let client = TicoTrailClient::new(&env, &id);
    client.create_room(&Address::generate(&env));
}

// ---------------------------------------------------------------- turnos

#[test]
fn solo_tira_el_jugador_de_turno() {
    let s = setup();
    let (code, u) = s.started(2);
    assert_eq!(s.client.try_roll(&code, &u[1]), Err(Ok(Error::NotYourTurn)));
    let outsider = s.users(1);
    assert_eq!(s.client.try_roll(&code, &outsider[0]), Err(Ok(Error::NotAPlayer)));
    let dice = s.client.roll(&code, &u[0]);
    assert!((1..=6).contains(&dice));
}

#[test]
fn avanza_lo_que_dice_el_dado_y_pasa_el_turno() {
    let s = setup();
    let (code, _u) = s.started(2);
    s.force_roll(&code, 2);
    assert_eq!(s.pos(&code, 0), 2);
    let r = s.room(&code);
    assert_eq!(r.turn, 1);
    assert_eq!(r.last_roll, 2);
}

#[test]
fn auto_roll_solo_despues_del_plazo() {
    let s = setup();
    let (code, u) = s.started(3);
    // Cualquier jugador (no solo el de turno) puede llamarla, pero no antes de tiempo.
    assert_eq!(s.client.try_auto_roll(&code, &u[2]), Err(Ok(Error::TooEarly)));
    s.advance_time(game::TURN_TIMEOUT_SECS + game::ANNOUNCE_GRACE_SECS + 1);
    s.client.auto_roll(&code, &u[2]);
    let r = s.room(&code);
    let entry = r.log.iter().find(|e| e.kind == LogKind::Roll).unwrap();
    assert_eq!(entry.player, 0);
    assert_eq!(entry.b, 1); // marcada como automática
    assert_eq!(r.players.get(0).unwrap().missed, 1);
    // Alguien de fuera no puede.
    let outsider = s.users(1);
    s.advance_time(100);
    assert_eq!(s.client.try_auto_roll(&code, &outsider[0]), Err(Ok(Error::NotAPlayer)));
}

#[test]
fn jugador_ausente_sigue_recibiendo_tiradas_automaticas() {
    let s = setup();
    let (code, u) = s.started(2);
    // u[0] nunca juega: u[1] fuerza sus turnos y juega los propios.
    for _ in 0..3 {
        s.set_positions(&code, &[0, 0]);
        s.edit(&code, |r| {
            r.turn = 0;
            r.status = Status::Playing;
            r.set_duel(None);
        });
        s.advance_time(game::TURN_TIMEOUT_SECS + game::ANNOUNCE_GRACE_SECS + 1);
        s.client.auto_roll(&code, &u[1]);
    }
    assert_eq!(s.room(&code).players.get(0).unwrap().missed, 3);
}

// ---------------------------------------------------------------- casillas

#[test]
fn casilla_avanza_sin_encadenar() {
    let s = setup();
    let (code, _) = s.started(2);
    // 0 + 3 = casilla 3 (tortugas, avanza 2) -> 5, que es una ola pero no se encadena.
    s.force_roll(&code, 3);
    assert_eq!(s.pos(&code, 0), 5);
}

#[test]
fn ola_retrocede_2() {
    let s = setup();
    let (code, _) = s.started(2);
    s.force_roll(&code, 5);
    assert_eq!(s.pos(&code, 0), 3);
}

#[test]
fn retrocede_n() {
    let s = setup();
    let (code, _) = s.started(2);
    s.set_positions(&code, &[16, 0]);
    s.force_roll(&code, 3); // 19: deslizamiento, retrocede 3
    assert_eq!(s.pos(&code, 0), 16);
}

#[test]
fn tunel_zurqui_es_un_atajo() {
    let s = setup();
    let (code, _) = s.started(2);
    s.set_positions(&code, &[15, 0]);
    s.force_roll(&code, 2); // 17 -> 19 (19 retrocede, pero no se encadena)
    assert_eq!(s.pos(&code, 0), 19);
}

#[test]
fn volcan_vuelve_al_inicio_de_la_montana() {
    let s = setup();
    let (code, _) = s.started(2);
    s.set_positions(&code, &[23, 0]);
    s.force_roll(&code, 2); // 25: cráter
    assert_eq!(s.pos(&code, 0), board::MOUNTAIN_START);
}

#[test]
fn tormenta_pierde_un_turno() {
    let s = setup();
    let (code, _) = s.started(2);
    s.set_positions(&code, &[10, 0]);
    s.force_roll(&code, 1); // 11: tormenta
    assert_eq!(s.room(&code).players.get(0).unwrap().skip, 1);
    assert_eq!(s.room(&code).turn, 1);
    s.force_roll(&code, 1); // juega el 1; el 0 pierde su turno
    let r = s.room(&code);
    assert_eq!(r.turn, 1);
    assert_eq!(r.players.get(0).unwrap().skip, 0);
    assert!(r.log.iter().any(|e| e.kind == LogKind::Skip && e.player == 0));
}

#[test]
fn rana_tira_otra_vez() {
    let s = setup();
    let (code, _) = s.started(2);
    s.set_positions(&code, &[2, 0]);
    s.force_roll(&code, 5); // 7: rana de ojos rojos
    let r = s.room(&code);
    assert_eq!(r.turn, 0);
    assert!(!r.extra_turn);
    assert!(r.log.iter().any(|e| e.kind == LogKind::ExtraTurn));
}

#[test]
fn llegar_o_pasarse_del_tesoro_gana() {
    let s = setup();
    let (code, u) = s.started(2);
    s.set_positions(&code, &[27, 0]);
    s.force_roll(&code, 5); // 32 -> se queda en 30
    let r = s.room(&code);
    assert_eq!(r.status, Status::Finished);
    assert_eq!(r.winner, Some(u[0].clone()));
    assert_eq!(s.pos(&code, 0), GOAL);
    assert_eq!(s.client.try_roll(&code, &u[1]), Err(Ok(Error::NotPlaying)));

    // El resultado pasa al perfil en una llamada aparte (y solo una vez).
    assert_eq!(s.client.get_stats(&u[0]).games, 0);
    s.client.record_result(&code);
    assert_eq!(s.client.try_record_result(&code), Err(Ok(Error::AlreadyRecorded)));

    let st = s.client.get_stats(&u[0]);
    assert_eq!((st.games, st.wins, st.treasures), (1, 1, 1));
    let st1 = s.client.get_stats(&u[1]);
    assert_eq!((st1.games, st1.wins, st1.treasures), (1, 0, 0));
    let rank = s.client.get_ranking();
    assert_eq!(rank.len(), 1);
    assert_eq!(rank.get(0).unwrap().player, u[0]);
}

// ---------------------------------------------------------------- choques y retrocesos

#[test]
fn caer_en_casilla_ocupada_provoca_duelo() {
    let s = setup();
    let (code, _) = s.started(2);
    s.set_positions(&code, &[2, 4]);
    s.force_roll(&code, 2);
    let r = s.room(&code);
    assert_eq!(r.status, Status::Dueling);
    let d = r.get_duel().unwrap();
    assert_eq!((d.a, d.b, d.reason), (0, 1, DuelReason::Collision));
}

#[test]
fn en_la_salida_no_hay_duelo() {
    let s = setup();
    let (code, _) = s.started(2);
    s.set_positions(&code, &[16, 0]);
    s.edit(&code, |r| r.turn = 0);
    s.force_roll(&code, 3); // 19 -> 16, sin rival ahí
    assert_eq!(s.room(&code).status, Status::Playing);
}

#[test]
fn retroceso_nunca_baja_de_cero() {
    let s = setup();
    let (code, _) = s.started(2);
    s.set_positions(&code, &[2, 0]);
    s.env.as_contract(&s.id, || {
        let mut r = load_room(&s.env, &code).unwrap();
        game::retreat(&mut r, 0, 5);
        assert_eq!(r.players.get(0).unwrap().pos, 0);
    });
}

#[test]
fn retroceso_respeta_maximo_2_por_casilla() {
    let s = setup();
    let (code, _) = s.started(4);
    // Dos jugadores en la 5; el 0 retrocede 3 desde la 8 -> 5 está llena -> 4.
    s.set_positions(&code, &[8, 5, 5, 20]);
    s.env.as_contract(&s.id, || {
        let mut r = load_room(&s.env, &code).unwrap();
        game::retreat(&mut r, 0, 3);
        assert_eq!(r.players.get(0).unwrap().pos, 4);
    });
}

#[test]
fn retroceso_sobre_un_jugador_no_provoca_otro_duelo() {
    let s = setup();
    let (code, u) = s.started(3);
    s.set_positions(&code, &[12, 12, 9]);
    // Duelo de dados por choque entre 0 y 1; el perdedor retrocede 3 -> 9, donde está el 2.
    s.force_duel(&code, DuelReason::Collision, 0, 1, DuelKind::Dice);
    loop {
        let r = s.room(&code);
        if r.status != Status::Dueling {
            break;
        }
        let d = r.get_duel().unwrap();
        if d.move_a == 0 {
            s.client.duel_roll(&code, &u[0]);
        } else {
            s.client.duel_roll(&code, &u[1]);
        }
    }
    let r = s.room(&code);
    assert_eq!(r.status, Status::Playing);
    let (p0, p1) = (s.pos(&code, 0), s.pos(&code, 1));
    assert!((p0 == 12 && p1 == 9) || (p0 == 9 && p1 == 12));
}

// ---------------------------------------------------------------- duelo por 6

#[test]
fn seis_con_varios_rivales_pide_escoger() {
    let s = setup();
    let (code, u) = s.started(3);
    s.force_roll(&code, 6);
    let r = s.room(&code);
    assert_eq!(r.status, Status::ChoosingRival);
    assert_eq!(s.pos(&code, 0), 0); // con 6 no se avanza
    assert_eq!(s.client.try_choose_rival(&code, &u[0], &0), Err(Ok(Error::InvalidRival)));
    assert_eq!(s.client.try_choose_rival(&code, &u[1], &2), Err(Ok(Error::NotYourTurn)));
    s.client.choose_rival(&code, &u[0], &2);
    let d = s.room(&code).get_duel().unwrap();
    assert_eq!((d.a, d.b, d.reason), (0, 2, DuelReason::Six));
}

#[test]
fn seis_con_un_solo_rival_reta_directo() {
    let s = setup();
    let (code, _) = s.started(2);
    s.force_roll(&code, 6);
    let r = s.room(&code);
    assert_eq!(r.status, Status::Dueling);
    assert_eq!(r.get_duel().unwrap().b, 1);
}

#[test]
fn escoger_rival_vencido_se_escoge_al_azar() {
    let s = setup();
    let (code, u) = s.started(4);
    s.force_roll(&code, 6);
    s.advance_time(game::TURN_TIMEOUT_SECS + game::ANNOUNCE_GRACE_SECS + 1);
    s.client.auto_roll(&code, &u[3]);
    let r = s.room(&code);
    assert_eq!(r.status, Status::Dueling);
    assert_ne!(r.get_duel().unwrap().b, 0);
}

// ---------------------------------------------------------------- piedra, papel o tijera

#[test]
fn piedra_papel_tijera_commit_reveal() {
    let s = setup();
    let (code, u) = s.started(2);
    s.set_positions(&code, &[10, 12]);
    s.force_duel(&code, DuelReason::Six, 0, 1, DuelKind::Rps);

    let salt_a = BytesN::from_array(&s.env, &[1u8; 32]);
    let salt_b = BytesN::from_array(&s.env, &[2u8; 32]);
    let ha = s.client.hash_move(&ROCK, &salt_a);
    let hb = s.client.hash_move(&SCISSORS, &salt_b);

    // No se puede revelar antes de que los dos se comprometan.
    assert_eq!(
        s.client.try_reveal_move(&code, &u[0], &ROCK, &salt_a),
        Err(Ok(Error::WrongPhase))
    );
    s.client.commit_move(&code, &u[0], &ha);
    assert_eq!(s.client.try_commit_move(&code, &u[0], &ha), Err(Ok(Error::AlreadyCommitted)));
    s.client.commit_move(&code, &u[1], &hb);
    assert_eq!(s.room(&code).get_duel().unwrap().phase, DuelPhase::Reveal);

    // Revelar algo distinto a lo comprometido falla.
    assert_eq!(
        s.client.try_reveal_move(&code, &u[1], &PAPER, &salt_b),
        Err(Ok(Error::BadReveal))
    );
    s.client.reveal_move(&code, &u[1], &SCISSORS, &salt_b);
    s.client.reveal_move(&code, &u[0], &ROCK, &salt_a);

    // Piedra le gana a tijera: el 1 retrocede 5 (duelo por 6).
    let r = s.room(&code);
    assert_eq!(r.status, Status::Playing);
    assert_eq!(s.pos(&code, 0), 10);
    assert_eq!(s.pos(&code, 1), 7);
    assert_eq!(r.turn, 1);
    assert_eq!(r.players.get(0).unwrap().duels, 1);
}

#[test]
fn piedra_papel_tijera_empate_repite() {
    let s = setup();
    let (code, u) = s.started(2);
    s.force_duel(&code, DuelReason::Six, 0, 1, DuelKind::Rps);
    let salt = BytesN::from_array(&s.env, &[3u8; 32]);
    let h = s.client.hash_move(&PAPER, &salt);
    s.client.commit_move(&code, &u[0], &h);
    s.client.commit_move(&code, &u[1], &h);
    s.client.reveal_move(&code, &u[0], &PAPER, &salt);
    s.client.reveal_move(&code, &u[1], &PAPER, &salt);
    let d = s.room(&code).get_duel().unwrap();
    assert_eq!(d.round, 2);
    assert_eq!(d.phase, DuelPhase::Commit);
    assert!(d.commit_a.is_none());
}

#[test]
fn no_comprometerse_a_tiempo_pierde() {
    let s = setup();
    let (code, u) = s.started(2);
    s.set_positions(&code, &[10, 12]);
    s.force_duel(&code, DuelReason::Collision, 0, 1, DuelKind::Rps);
    let salt = BytesN::from_array(&s.env, &[4u8; 32]);
    s.client.commit_move(&code, &u[1], &s.client.hash_move(&ROCK, &salt));
    assert_eq!(s.client.try_auto_roll(&code, &u[1]), Err(Ok(Error::TooEarly)));
    s.advance_time(duel::DUEL_TIMEOUT_SECS + 1);
    s.client.auto_roll(&code, &u[1]);
    // El 0 no mandó nada: pierde y retrocede 3.
    assert_eq!(s.pos(&code, 0), 7);
    assert_eq!(s.pos(&code, 1), 12);
    assert_eq!(s.room(&code).players.get(0).unwrap().missed, 1);
}

#[test]
fn no_revelar_a_tiempo_pierde() {
    let s = setup();
    let (code, u) = s.started(2);
    s.set_positions(&code, &[10, 12]);
    s.force_duel(&code, DuelReason::Six, 0, 1, DuelKind::Rps);
    let salt = BytesN::from_array(&s.env, &[5u8; 32]);
    let h = s.client.hash_move(&ROCK, &salt);
    s.client.commit_move(&code, &u[0], &h);
    s.client.commit_move(&code, &u[1], &h);
    s.client.reveal_move(&code, &u[0], &ROCK, &salt);
    s.advance_time(duel::DUEL_TIMEOUT_SECS + 1);
    s.client.auto_roll(&code, &u[0]);
    assert_eq!(s.pos(&code, 1), 7);
}

#[test]
fn solo_los_duelistas_juegan() {
    let s = setup();
    let (code, u) = s.started(3);
    s.force_duel(&code, DuelReason::Six, 0, 1, DuelKind::Dice);
    assert_eq!(s.client.try_duel_roll(&code, &u[2]), Err(Ok(Error::NotInDuel)));
    let salt = BytesN::from_array(&s.env, &[0u8; 32]);
    assert_eq!(
        s.client.try_commit_move(&code, &u[0], &s.client.hash_move(&ROCK, &salt)),
        Err(Ok(Error::WrongPhase))
    );
}

#[test]
fn registrar_resultado_solo_al_terminar() {
    let s = setup();
    let (code, _) = s.started(2);
    assert_eq!(s.client.try_record_result(&code), Err(Ok(Error::NotFinished)));
}

#[test]
fn codigos_de_sala_distintos_y_deterministas() {
    let s = setup();
    let mut seen = std::collections::BTreeSet::new();
    for n in 0..2000u64 {
        let c = code_from_number(&s.env, n);
        let mut buf = [0u8; 4];
        c.copy_into_slice(&mut buf);
        assert!(seen.insert(buf));
    }
    let u = s.users(2);
    let a = s.client.create_room(&u[0]);
    let b = s.client.create_room(&u[1]);
    assert_ne!(a, b);
    assert_eq!(a, code_from_number(&s.env, 0));
}

#[test]
fn hash_del_commit() {
    let s = setup();
    let salt = BytesN::from_array(&s.env, &[9u8; 32]);
    let expected = s.env.as_contract(&s.id, || commitment(&s.env, PAPER, &salt));
    assert_eq!(s.client.hash_move(&PAPER, &salt), expected);
    // sha256 de [2, 9, 9, ..., 9] calculado aparte: el frontend debe dar lo mismo.
    let mut data = soroban_sdk::Bytes::new(&s.env);
    data.push_back(2);
    for _ in 0..32 {
        data.push_back(9);
    }
    assert_eq!(s.env.crypto().sha256(&data).to_bytes(), expected);
}

// ---------------------------------------------------------------- duelo de dados

#[test]
fn duelo_de_dados_gana_el_mayor() {
    let s = setup();
    let (code, u) = s.started(2);
    s.set_positions(&code, &[10, 12]);
    s.force_duel(&code, DuelReason::Six, 0, 1, DuelKind::Dice);
    s.client.duel_roll(&code, &u[0]);
    assert_eq!(s.client.try_duel_roll(&code, &u[0]), Err(Ok(Error::AlreadyRolled)));
    s.client.duel_roll(&code, &u[1]);
    // Si hubo empate, se repite.
    while s.room(&code).status == Status::Dueling {
        s.client.duel_roll(&code, &u[0]);
        s.client.duel_roll(&code, &u[1]);
    }
    let r = s.room(&code);
    let win = r.log.iter().find(|e| e.kind == LogKind::DuelWin).unwrap();
    let loser = win.a;
    let start = if loser == 0 { 10 } else { 12 };
    assert_eq!(s.pos(&code, loser), start - 5);
}

#[test]
fn duelo_de_dados_vencido_tira_por_el_ausente() {
    let s = setup();
    let (code, u) = s.started(2);
    s.force_duel(&code, DuelReason::Six, 0, 1, DuelKind::Dice);
    s.client.duel_roll(&code, &u[0]);
    s.advance_time(duel::DUEL_TIMEOUT_SECS + 1);
    s.client.auto_roll(&code, &u[0]);
    let r = s.room(&code);
    assert_eq!(r.status, Status::Playing);
    assert_eq!(r.players.get(1).unwrap().missed, 1);
}

// ---------------------------------------------------------------- partidas completas

#[test]
fn partida_completa_de_4_jugadores() {
    let s = setup();
    let (code, u) = s.started(4);
    let r = s.play_out(&code, &u);
    assert_eq!(r.status, Status::Finished);
    let winner = r.winner.unwrap();
    assert!(u.contains(&winner));
    for p in &u {
        assert_eq!(s.client.get_stats(p).games, 1);
    }
    assert_eq!(s.client.get_stats(&winner).wins, 1);
}

#[test]
fn modo_practica_el_contrato_juega_al_rival() {
    let s = setup();
    let u = s.users(1);
    let code = s.client.create_practice(&u[0]);
    let r = s.room(&code);
    assert!(r.practice);
    assert_eq!(r.status, Status::Playing);
    assert_eq!(r.players.len(), 2);
    assert!(r.players.get(1).unwrap().bot);
    // Nadie se puede unir a una sala de práctica.
    let other = s.users(1);
    assert_eq!(s.client.try_join_room(&code, &other[0]), Err(Ok(Error::NotInLobby)));

    // Tras cada tirada del humano el bot juega en la misma transacción:
    // cuando esperamos un dado, siempre es el turno del humano.
    s.client.roll(&code, &u[0]);
    let r = s.room(&code);
    if r.status == Status::Playing {
        assert_eq!(r.turn, 0);
    }
    let r = s.play_out(&code, &u);
    assert_eq!(r.status, Status::Finished);
    let st = s.client.get_stats(&u[0]);
    assert_eq!(st.games, 1);
    assert_eq!(st.wins, 0); // la práctica no suma victorias ni ranking
    assert!(s.client.get_ranking().is_empty());
}

#[test]
fn varias_partidas_de_practica_terminan() {
    let s = setup();
    let u = s.users(1);
    for _ in 0..5 {
        let code = s.client.create_practice(&u[0]);
        assert_eq!(s.play_out(&code, &u).status, Status::Finished);
    }
    assert_eq!(s.client.get_stats(&u[0]).games, 5);
}

#[test]
fn ranking_ordenado_por_victorias() {
    let s = setup();
    let u = s.users(3);
    s.env.as_contract(&s.id, || {
        game::update_ranking(&s.env, &u[0], 1, 1);
        game::update_ranking(&s.env, &u[1], 3, 3);
        game::update_ranking(&s.env, &u[2], 2, 2);
        game::update_ranking(&s.env, &u[0], 4, 4);
    });
    let rank = s.client.get_ranking();
    assert_eq!(rank.len(), 3);
    assert_eq!(rank.get(0).unwrap().player, u[0]);
    assert_eq!(rank.get(1).unwrap().player, u[1]);
    assert_eq!(rank.get(2).unwrap().player, u[2]);
}

// ---------------------------------------------------------------- TTL

#[test]
fn la_sala_es_temporary_y_se_extiende_en_cada_accion() {
    let s = setup();
    let (code, u) = s.started(2);
    let key = DataKey::Room(code.clone());
    let ttl = s.env.as_contract(&s.id, || s.env.storage().temporary().get_ttl(&key));
    assert_eq!(ttl, ROOM_TTL_EXTEND_TO);

    // Pasa más de medio día sin jugar: queda bajo el umbral...
    let seq = s.env.ledger().sequence();
    s.env.ledger().set_sequence_number(seq + ROOM_TTL_THRESHOLD + 10);
    let ttl = s.env.as_contract(&s.id, || s.env.storage().temporary().get_ttl(&key));
    assert!(ttl < ROOM_TTL_THRESHOLD);
    // ...y una acción la vuelve a extender a 1 día.
    s.client.roll(&code, &u[0]);
    let ttl = s.env.as_contract(&s.id, || s.env.storage().temporary().get_ttl(&key));
    assert_eq!(ttl, ROOM_TTL_EXTEND_TO);
}

#[test]
fn sala_abandonada_expira_sola() {
    let s = setup();
    let u = s.users(1);
    let code = s.client.create_room(&u[0]);
    let seq = s.env.ledger().sequence();
    s.env.ledger().set_sequence_number(seq + ROOM_TTL_EXTEND_TO + 1);
    assert_eq!(s.client.try_get_room(&code), Err(Ok(Error::RoomNotFound)));
}

#[test]
fn perfil_y_ranking_son_persistent_por_30_dias() {
    let s = setup();
    let (code, u) = s.started(2);
    s.set_positions(&code, &[28, 0]);
    s.force_roll(&code, 2);
    s.client.record_result(&code);
    s.env.as_contract(&s.id, || {
        let p = s.env.storage().persistent();
        assert_eq!(p.get_ttl(&DataKey::Stats(u[0].clone())), STATS_TTL_EXTEND_TO);
        assert_eq!(p.get_ttl(&DataKey::Stats(u[1].clone())), STATS_TTL_EXTEND_TO);
        assert_eq!(p.get_ttl(&DataKey::Ranking), STATS_TTL_EXTEND_TO);
    });
}

#[test]
fn instancia_con_tablero_se_extiende() {
    let s = setup();
    let ttl = s.env.as_contract(&s.id, || s.env.storage().instance().get_ttl());
    assert_eq!(ttl, INSTANCE_TTL_EXTEND_TO);
    let seq = s.env.ledger().sequence();
    s.env.ledger().set_sequence_number(seq + 25 * DAY_IN_LEDGERS);
    s.client.extend_ttl();
    let ttl = s.env.as_contract(&s.id, || s.env.storage().instance().get_ttl());
    assert_eq!(ttl, INSTANCE_TTL_EXTEND_TO);
}

// ---------------------------------------------------------------- tablero y admin

#[test]
fn tablero_por_defecto() {
    let s = setup();
    let b = s.client.get_board();
    assert_eq!(b.tiles.len(), GOAL + 1);
    assert_eq!(b.tiles.get(17), Some(Tile::Tunnel));
    assert_eq!(b.tiles.get(25), Some(Tile::Volcano));
    let c = s.client.get_config();
    assert_eq!(c.turn_timeout, 15);
    assert_eq!(c.announce_grace, 9);
    assert_eq!((c.min_players, c.max_players, c.board_size), (2, 4, 30));
}

#[test]
fn solo_el_admin_cambia_el_tablero() {
    let s = setup();
    let other = s.users(1);
    let mut b = s.client.get_board();
    b.tiles.set(1, Tile::Frog);
    assert_eq!(s.client.try_set_board(&other[0], &b), Err(Ok(Error::NotAdmin)));
    s.client.set_board(&s.admin, &b);
    assert_eq!(s.client.get_board().tiles.get(1), Some(Tile::Frog));
    b.tiles.pop_back();
    assert_eq!(s.client.try_set_board(&s.admin, &b), Err(Ok(Error::InvalidBoard)));
}

// ---------------------------------------------------------------- llaves de sesión

#[test]
fn con_sesion_firma_la_llave_y_no_la_wallet() {
    let s = setup();
    let (code, u) = s.started(2);
    let key = Address::generate(&s.env);
    let ses = s.client.start_session(&u[0], &key);
    assert_eq!(ses.key, key);
    assert_eq!(s.env.auths()[0].0, u[0]); // registrar la sesión lo firma la wallet
    s.client.roll(&code, &u[0]);
    assert_eq!(s.env.auths()[0].0, key); // tirar lo firma la llave de sesión
    assert_eq!(s.client.get_session(&u[0]).len(), 1);
}

#[test]
fn sin_sesion_firma_el_jugador_directo() {
    let s = setup();
    let (code, u) = s.started(2);
    s.client.roll(&code, &u[0]);
    assert_eq!(s.env.auths()[0].0, u[0]);
}

#[test]
fn sesion_vencida_vuelve_a_pedir_la_wallet() {
    let s = setup();
    let (code, u) = s.started(2);
    let key = Address::generate(&s.env);
    s.client.start_session(&u[0], &key);
    // La sala y la sesión duran lo mismo; para probar solo la sesión,
    // la dejamos vencida a mano (expires en el pasado).
    s.env.ledger().set_sequence_number(s.env.ledger().sequence() + 10);
    s.env.as_contract(&s.id, || {
        let mut ses = load_session(&s.env, &u[0]).unwrap();
        ses.expires = s.env.ledger().sequence() - 1;
        save_session(&s.env, &u[0], &ses);
    });
    assert_eq!(s.client.get_session(&u[0]).len(), 0);
    s.client.roll(&code, &u[0]);
    assert_eq!(s.env.auths()[0].0, u[0]);
}

#[test]
#[should_panic]
fn llave_ajena_no_sirve() {
    // Solo la llave registrada puede firmar: si firma otra cuenta, falla.
    use soroban_sdk::testutils::{MockAuth, MockAuthInvoke};
    use soroban_sdk::IntoVal;
    let s = setup();
    let (code, u) = s.started(2);
    let key = Address::generate(&s.env);
    s.client.start_session(&u[0], &key);
    let intruso = Address::generate(&s.env);
    s.env.mock_auths(&[MockAuth {
        address: &intruso,
        invoke: &MockAuthInvoke {
            contract: &s.id,
            fn_name: "roll",
            args: (code.clone(), u[0].clone()).into_val(&s.env),
            sub_invokes: &[],
        },
    }]);
    s.client.roll(&code, &u[0]);
}

#[test]
fn registrar_sesion_siempre_pide_la_wallet() {
    let s = setup();
    let u = s.users(1);
    let key = Address::generate(&s.env);
    s.client.start_session(&u[0], &key);
    // Aunque ya haya sesión, una nueva la tiene que firmar la wallet, no la llave.
    s.client.start_session(&u[0], &Address::generate(&s.env));
    assert_eq!(s.env.auths()[0].0, u[0]);
    assert_eq!(s.client.try_start_session(&u[0], &u[0]), Err(Ok(Error::InvalidSession)));
}

#[test]
fn la_sesion_es_temporary_y_se_extiende_con_actividad() {
    let s = setup();
    let (code, u) = s.started(2);
    let key = Address::generate(&s.env);
    s.client.start_session(&u[0], &key);
    let k = DataKey::Session(u[0].clone());
    let ttl = s.env.as_contract(&s.id, || s.env.storage().temporary().get_ttl(&k));
    assert_eq!(ttl, SESSION_LEDGERS);
    // Pasan 18 h: al jugar, la sesión se renueva por otro día.
    let seq = s.env.ledger().sequence();
    s.env.ledger().set_sequence_number(seq + SESSION_LEDGERS * 3 / 4);
    s.client.roll(&code, &u[0]);
    let ses = s.client.get_session(&u[0]).get(0).unwrap();
    assert_eq!(ses.expires, s.env.ledger().sequence() + SESSION_LEDGERS);
    let ttl = s.env.as_contract(&s.id, || s.env.storage().temporary().get_ttl(&k));
    assert_eq!(ttl, SESSION_LEDGERS);
}

#[test]
fn terminar_sesion() {
    let s = setup();
    let u = s.users(1);
    s.client.start_session(&u[0], &Address::generate(&s.env));
    s.client.end_session(&u[0]);
    assert_eq!(s.client.get_session(&u[0]).len(), 0);
}

#[test]
fn el_duelo_anota_las_jugadas() {
    let s = setup();
    let (code, u) = s.started(2);
    s.force_duel(&code, DuelReason::Six, 0, 1, DuelKind::Dice);
    while s.room(&code).status == Status::Dueling {
        let d = s.room(&code).get_duel().unwrap();
        if d.move_a == 0 {
            s.client.duel_roll(&code, &u[0]);
        } else {
            s.client.duel_roll(&code, &u[1]);
        }
    }
    let r = s.room(&code);
    let m = r.log.iter().find(|e| e.kind == LogKind::DuelMoves).unwrap();
    assert!(m.a >= 1 && m.b >= 1 && m.a != m.b);
}

// ---------------------------------------------------------------- duelo contra el bot

/// Piedra, papel o tijera contra el Mono Congo: se resuelve apenas el humano
/// revela (el bot se compromete y revela solo), sin esperar ningún plazo.
#[test]
fn piedra_papel_tijera_contra_el_bot_sin_esperar_plazo() {
    let s = setup();
    let u = s.users(1);
    let code = s.client.create_practice(&u[0]);
    s.set_positions(&code, &[10, 12]);
    s.edit(&code, |r| r.turn = 0);
    s.force_duel(&code, DuelReason::Six, 0, 1, DuelKind::Rps);
    // El bot ya está comprometido: falta solo el humano.
    let d = s.room(&code).get_duel().unwrap();
    assert!(d.commit_b.is_some());
    let t0 = s.env.ledger().timestamp();
    let mut ties = 0;
    for round in 0..50u8 {
        let r = s.room(&code);
        // Terminado el duelo, el bot puede seguir jugando (y hasta retar de nuevo):
        // por eso miramos el resultado en la bitácora y no el estado.
        if r.log.iter().any(|e| e.kind == LogKind::DuelWin) {
            break;
        }
        let d = r.get_duel().unwrap();
        assert_eq!(d.phase, DuelPhase::Commit);
        let salt = BytesN::from_array(&s.env, &[round; 32]);
        s.client.commit_move(&code, &u[0], &s.client.hash_move(&ROCK, &salt));
        // Tras el commit el bot ya reveló: el humano revela y se decide.
        let d = s.room(&code).get_duel().unwrap();
        assert_eq!(d.phase, DuelPhase::Reveal);
        assert!(d.move_b >= ROCK && d.move_b <= SCISSORS);
        s.client.reveal_move(&code, &u[0], &ROCK, &salt);
        if d.move_b == ROCK {
            ties += 1; // empate: nueva ronda
        }
    }
    let r = s.room(&code);
    assert!(r.log.iter().any(|e| e.kind == LogKind::DuelWin));
    assert_eq!(s.env.ledger().timestamp(), t0); // nunca pasó el tiempo
    let moves = r.log.iter().find(|e| e.kind == LogKind::DuelMoves).unwrap();
    assert_eq!(moves.a, ROCK);
    let win = r.log.iter().find(|e| e.kind == LogKind::DuelWin).unwrap();
    assert_eq!(win.b, 5);
    if moves.b == SCISSORS {
        assert_eq!(win.player, 0);
    } else {
        assert_eq!(moves.b, PAPER);
        assert_eq!(win.player, 1);
    }
    let logged_ties = r.log.iter().filter(|e| e.kind == LogKind::DuelTie).count() as u32;
    assert!(logged_ties <= ties);
}

/// Empate contra el bot: se abre otra ronda y el bot vuelve a comprometerse solo.
#[test]
fn empate_contra_el_bot_abre_otra_ronda() {
    let s = setup();
    let u = s.users(1);
    let code = s.client.create_practice(&u[0]);
    s.edit(&code, |r| r.turn = 0);
    s.force_duel(&code, DuelReason::Collision, 0, 1, DuelKind::Rps);
    let salt = BytesN::from_array(&s.env, &[1u8; 32]);
    // Juega lo mismo que eligió el bot para forzar el empate.
    s.client.commit_move(&code, &u[0], &s.client.hash_move(&ROCK, &salt));
    let bot = s.room(&code).get_duel().unwrap().move_b;
    // El bot escoge al azar: comprobamos el empate cuando coincide, y si no,
    // que el duelo se haya resuelto en el acto.
    s.client.reveal_move(&code, &u[0], &ROCK, &salt);
    let r = s.room(&code);
    if bot == ROCK {
        let d = r.get_duel().unwrap();
        assert_eq!(d.round, 2);
        assert_eq!(d.phase, DuelPhase::Commit);
        assert!(d.commit_b.is_some()); // el bot ya se comprometió de nuevo
        assert!(r.log.iter().any(|e| e.kind == LogKind::DuelTie));
    } else {
        assert!(r.log.iter().any(|e| e.kind == LogKind::DuelWin));
    }
}
