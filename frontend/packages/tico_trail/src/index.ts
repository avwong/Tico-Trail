import { Buffer } from "buffer";
import { Address } from "@stellar/stellar-sdk";
import {
  AssembledTransaction,
  Client as ContractClient,
  ClientOptions as ContractClientOptions,
  MethodOptions,
  Result,
  Spec as ContractSpec,
} from "@stellar/stellar-sdk/contract";
import type {
  u32,
  i32,
  u64,
  i64,
  u128,
  i128,
  u256,
  i256,
  Option,
  Timepoint,
  Duration,
} from "@stellar/stellar-sdk/contract";
export * from "@stellar/stellar-sdk";
export * as contract from "@stellar/stellar-sdk/contract";
export * as rpc from "@stellar/stellar-sdk/rpc";

if (typeof window !== "undefined") {
  //@ts-ignore Buffer exists
  window.Buffer = window.Buffer || Buffer;
}


export const networks = {
  testnet: {
    networkPassphrase: "Test SDF Network ; September 2015",
    contractId: "CCUQJRDEFAKK5ZHOSF43RBBA5RRK3BGLB6I7SR57TRK3AVNW3DUBGSL6",
  }
} as const


export interface Duel {
  /**
 * Índice de quien retó (o quien cayó en la casilla).
 */
a: u32;
  /**
 * Índice del retado (o quien ya estaba en la casilla).
 */
b: u32;
  commit_a: Option<Buffer>;
  commit_b: Option<Buffer>;
  /**
 * Timestamp del ledger a partir del cual cualquiera puede forzar la resolución.
 */
deadline: u64;
  kind: DuelKind;
  /**
 * Jugada revelada (1 piedra, 2 papel, 3 tijera) o valor del dado; 0 = todavía no.
 */
move_a: u32;
  move_b: u32;
  phase: DuelPhase;
  reason: DuelReason;
  /**
 * Ronda del duelo (sube con cada empate).
 */
round: u32;
}


export interface Room {
  code: string;
  created_at: u64;
  creator: string;
  /**
 * Plazo para tirar (o escoger rival). Pasado esto, cualquier jugador
 * puede llamar a auto_roll.
 */
deadline: u64;
  /**
 * Duelo en curso: 0 o 1 elemento (Option<struct> no se puede usar aquí).
 */
duel: Array<Duel>;
  /**
 * La rana dio un turno extra que se usará al terminar este.
 */
extra_turn: boolean;
  last_roll: u32;
  /**
 * Últimos eventos de la partida (máximo LOG_SIZE).
 */
log: Array<LogEntry>;
  players: Array<Player>;
  /**
 * Modo práctica: 1 humano contra el rival automático.
 */
practice: boolean;
  /**
 * Ya se pasó el resultado a las estadísticas (record_result).
 */
recorded: boolean;
  /**
 * Contador de eventos; el frontend lo usa para saber si algo cambió.
 */
seq: u32;
  status: Status;
  /**
 * Índice del jugador de turno.
 */
turn: u32;
  winner: Option<string>;
}

/**
 * Tipo de casilla. Las zonas (playa, palmeras, montaña, volcán) son solo
 * ambientación; lo que importa para las reglas es esto.
 */
export type Tile = {tag: "Normal", values: void} | {tag: "Advance", values: readonly [u32]} | {tag: "Back", values: readonly [u32]} | {tag: "Wave", values: void} | {tag: "Tunnel", values: void} | {tag: "Volcano", values: void} | {tag: "Storm", values: void} | {tag: "Frog", values: void};


export interface Board {
  /**
 * Primera casilla de la zona de montaña (destino del volcán).
 */
mountain_start: u32;
  /**
 * tiles[i] es la casilla i; tiles[0] es la salida y tiles[30] el tesoro.
 */
tiles: Array<Tile>;
}


/**
 * Constantes del juego que el frontend necesita conocer.
 */
export interface Config {
  /**
 * Segundos extra que se suman al plazo de cada turno para que el
 * frontend alcance a mostrar los anuncios de lo que pasó.
 */
announce_grace: u64;
  board_size: u32;
  duel_timeout: u64;
  max_players: u32;
  min_players: u32;
  /**
 * Duración de una llave de sesión, en ledgers.
 */
session_ledgers: u32;
  turn_timeout: u64;
}


export interface Player {
  addr: string;
  /**
 * Rival automático del modo práctica (lo juega el contrato).
 */
bot: boolean;
  /**
 * Duelos ganados en esta partida.
 */
duels: u32;
  /**
 * Veces seguidas que se le jugó automático por no responder.
 */
missed: u32;
  pos: u32;
  /**
 * Turnos que debe saltarse (tormenta).
 */
skip: u32;
}

export type Status = {tag: "Lobby", values: void} | {tag: "Playing", values: void} | {tag: "ChoosingRival", values: void} | {tag: "Dueling", values: void} | {tag: "Finished", values: void};

export type LogKind = {tag: "Start", values: void} | {tag: "Roll", values: void} | {tag: "Move", values: void} | {tag: "Special", values: void} | {tag: "Skip", values: void} | {tag: "DuelStart", values: void} | {tag: "DuelTie", values: void} | {tag: "DuelWin", values: void} | {tag: "Retreat", values: void} | {tag: "ExtraTurn", values: void} | {tag: "Win", values: void} | {tag: "DuelMoves", values: void};


/**
 * Llave de sesión: una cuenta temporal que firma las acciones del juego en
 * nombre del jugador, para no abrir la wallet en cada tirada.
 */
export interface Session {
  /**
 * Último ledger en que la sesión es válida.
 */
expires: u32;
  key: string;
}

export type DuelKind = {tag: "Rps", values: void} | {tag: "Dice", values: void};


export interface LogEntry {
  a: u32;
  b: u32;
  kind: LogKind;
  player: u32;
  seq: u32;
}

export type DuelPhase = {tag: "Commit", values: void} | {tag: "Reveal", values: void} | {tag: "Roll", values: void};


export interface RankEntry {
  player: string;
  treasures: u32;
  wins: u32;
}

export type DuelReason = {tag: "Six", values: void} | {tag: "Collision", values: void};


export interface PlayerStats {
  duels_won: u32;
  games: u32;
  last_played: u64;
  /**
 * Veces que llegó al tesoro (incluye práctica).
 */
treasures: u32;
  /**
 * Victorias en partidas multijugador (las de práctica no cuentan).
 */
wins: u32;
}

/**
 * Errores del contrato. El número es lo que ve el frontend
 * (Error(Contract, #n)), por eso no se deben reordenar.
 */
export const Errors = {
  1: {message:"RoomNotFound"},
  2: {message:"RoomFull"},
  3: {message:"AlreadyJoined"},
  4: {message:"NotInLobby"},
  5: {message:"NotCreator"},
  6: {message:"NotEnoughPlayers"},
  7: {message:"NotPlaying"},
  8: {message:"NotYourTurn"},
  9: {message:"NotAPlayer"},
  10: {message:"TooEarly"},
  11: {message:"InvalidRival"},
  12: {message:"NoDuel"},
  13: {message:"NotInDuel"},
  14: {message:"WrongPhase"},
  15: {message:"AlreadyCommitted"},
  16: {message:"AlreadyRevealed"},
  17: {message:"BadReveal"},
  18: {message:"InvalidChoice"},
  19: {message:"AlreadyRolled"},
  20: {message:"CodeGenFailed"},
  21: {message:"InvalidCode"},
  22: {message:"NotAdmin"},
  23: {message:"InvalidBoard"},
  24: {message:"CreatorCannotLeave"},
  25: {message:"NotFinished"},
  26: {message:"AlreadyRecorded"},
  27: {message:"InvalidSession"}
}

export interface Client {
  /**
   * Construct and simulate a roll transaction. Returns an `AssembledTransaction` object which will have a `result` field containing the result of the simulation. If this transaction changes contract state, you will need to call `signAndSend()` on the returned object.
   * Tira el dado (solo el jugador de turno).
   */
  roll: ({code, player}: {code: string, player: string}, options?: MethodOptions) => Promise<AssembledTransaction<Result<u32>>>

  /**
   * Construct and simulate a get_room transaction. Returns an `AssembledTransaction` object which will have a `result` field containing the result of the simulation. If this transaction changes contract state, you will need to call `signAndSend()` on the returned object.
   */
  get_room: ({code}: {code: string}, options?: MethodOptions) => Promise<AssembledTransaction<Result<Room>>>

  /**
   * Construct and simulate a auto_roll transaction. Returns an `AssembledTransaction` object which will have a `result` field containing the result of the simulation. If this transaction changes contract state, you will need to call `signAndSend()` on the returned object.
   * Tirada automática permisiva: cuando venció el plazo, CUALQUIER jugador
   * de la sala puede llamarla. El contrato verifica el plazo contra el
   * timestamp del ledger, así que nadie puede adelantarse.
   * - Esperando dado: tira por el jugador de turno.
   * - Esperando rival: escoge uno al azar.
   * - Duelo: resuelve contra quien no respondió.
   */
  auto_roll: ({code, caller}: {code: string, caller: string}, options?: MethodOptions) => Promise<AssembledTransaction<Result<void>>>

  /**
   * Construct and simulate a duel_roll transaction. Returns an `AssembledTransaction` object which will have a `result` field containing the result of the simulation. If this transaction changes contract state, you will need to call `signAndSend()` on the returned object.
   * Duelo de dados: tira tu dado.
   */
  duel_roll: ({code, player}: {code: string, player: string}, options?: MethodOptions) => Promise<AssembledTransaction<Result<void>>>

  /**
   * Construct and simulate a get_board transaction. Returns an `AssembledTransaction` object which will have a `result` field containing the result of the simulation. If this transaction changes contract state, you will need to call `signAndSend()` on the returned object.
   */
  get_board: (options?: MethodOptions) => Promise<AssembledTransaction<Board>>

  /**
   * Construct and simulate a get_stats transaction. Returns an `AssembledTransaction` object which will have a `result` field containing the result of the simulation. If this transaction changes contract state, you will need to call `signAndSend()` on the returned object.
   */
  get_stats: ({player}: {player: string}, options?: MethodOptions) => Promise<AssembledTransaction<PlayerStats>>

  /**
   * Construct and simulate a hash_move transaction. Returns an `AssembledTransaction` object which will have a `result` field containing the result of the simulation. If this transaction changes contract state, you will need to call `signAndSend()` on the returned object.
   * Hash que hay que mandar en commit_move (útil para probar desde la CLI).
   */
  hash_move: ({choice, salt}: {choice: u32, salt: Buffer}, options?: MethodOptions) => Promise<AssembledTransaction<Buffer>>

  /**
   * Construct and simulate a join_room transaction. Returns an `AssembledTransaction` object which will have a `result` field containing the result of the simulation. If this transaction changes contract state, you will need to call `signAndSend()` on the returned object.
   * Se une a una sala en espera (máximo 4 jugadores).
   */
  join_room: ({code, player}: {code: string, player: string}, options?: MethodOptions) => Promise<AssembledTransaction<Result<void>>>

  /**
   * Construct and simulate a set_board transaction. Returns an `AssembledTransaction` object which will have a `result` field containing the result of the simulation. If this transaction changes contract state, you will need to call `signAndSend()` on the returned object.
   * Cambia el tablero (solo el admin). Vive en instance storage.
   */
  set_board: ({admin, board}: {admin: string, board: Board}, options?: MethodOptions) => Promise<AssembledTransaction<Result<void>>>

  /**
   * Construct and simulate a extend_ttl transaction. Returns an `AssembledTransaction` object which will have a `result` field containing the result of the simulation. If this transaction changes contract state, you will need to call `signAndSend()` on the returned object.
   * Extiende el TTL de la instancia sin jugar (cualquiera puede pagarlo).
   */
  extend_ttl: (options?: MethodOptions) => Promise<AssembledTransaction<null>>

  /**
   * Construct and simulate a get_config transaction. Returns an `AssembledTransaction` object which will have a `result` field containing the result of the simulation. If this transaction changes contract state, you will need to call `signAndSend()` on the returned object.
   */
  get_config: (options?: MethodOptions) => Promise<AssembledTransaction<Config>>

  /**
   * Construct and simulate a leave_room transaction. Returns an `AssembledTransaction` object which will have a `result` field containing the result of the simulation. If this transaction changes contract state, you will need to call `signAndSend()` on the returned object.
   * Sale de una sala que todavía no empezó (el creador no puede salir).
   */
  leave_room: ({code, player}: {code: string, player: string}, options?: MethodOptions) => Promise<AssembledTransaction<Result<void>>>

  /**
   * Construct and simulate a start_game transaction. Returns an `AssembledTransaction` object which will have a `result` field containing the result of the simulation. If this transaction changes contract state, you will need to call `signAndSend()` on the returned object.
   * El creador inicia la partida cuando hay entre 2 y 4 jugadores.
   */
  start_game: ({code, creator}: {code: string, creator: string}, options?: MethodOptions) => Promise<AssembledTransaction<Result<void>>>

  /**
   * Construct and simulate a commit_move transaction. Returns an `AssembledTransaction` object which will have a `result` field containing the result of the simulation. If this transaction changes contract state, you will need to call `signAndSend()` on the returned object.
   * Piedra, papel o tijera, fase 1: manda sha256(jugada || sal).
   * jugada: 1 piedra, 2 papel, 3 tijera (1 byte); sal: 32 bytes al azar.
   */
  commit_move: ({code, player, hash}: {code: string, player: string, hash: Buffer}, options?: MethodOptions) => Promise<AssembledTransaction<Result<void>>>

  /**
   * Construct and simulate a create_room transaction. Returns an `AssembledTransaction` object which will have a `result` field containing the result of the simulation. If this transaction changes contract state, you will need to call `signAndSend()` on the returned object.
   * Crea una sala y devuelve su código de 4 letras.
   */
  create_room: ({creator}: {creator: string}, options?: MethodOptions) => Promise<AssembledTransaction<Result<string>>>

  /**
   * Construct and simulate a end_session transaction. Returns an `AssembledTransaction` object which will have a `result` field containing the result of the simulation. If this transaction changes contract state, you will need to call `signAndSend()` on the returned object.
   * Termina la sesión (la puede cerrar el jugador o la llave misma).
   */
  end_session: ({player}: {player: string}, options?: MethodOptions) => Promise<AssembledTransaction<null>>

  /**
   * Construct and simulate a get_ranking transaction. Returns an `AssembledTransaction` object which will have a `result` field containing the result of the simulation. If this transaction changes contract state, you will need to call `signAndSend()` on the returned object.
   */
  get_ranking: (options?: MethodOptions) => Promise<AssembledTransaction<Array<RankEntry>>>

  /**
   * Construct and simulate a get_session transaction. Returns an `AssembledTransaction` object which will have a `result` field containing the result of the simulation. If this transaction changes contract state, you will need to call `signAndSend()` on the returned object.
   * Sesión vigente del jugador: lista vacía si no tiene.
   */
  get_session: ({player}: {player: string}, options?: MethodOptions) => Promise<AssembledTransaction<Array<Session>>>

  /**
   * Construct and simulate a reveal_move transaction. Returns an `AssembledTransaction` object which will have a `result` field containing the result of the simulation. If this transaction changes contract state, you will need to call `signAndSend()` on the returned object.
   * Piedra, papel o tijera, fase 2: revela jugada y sal.
   */
  reveal_move: ({code, player, choice, salt}: {code: string, player: string, choice: u32, salt: Buffer}, options?: MethodOptions) => Promise<AssembledTransaction<Result<void>>>

  /**
   * Construct and simulate a choose_rival transaction. Returns an `AssembledTransaction` object which will have a `result` field containing the result of the simulation. If this transaction changes contract state, you will need to call `signAndSend()` on the returned object.
   * Después de sacar 6: escoge a qué rival retar (índice en players).
   */
  choose_rival: ({code, player, rival}: {code: string, player: string, rival: u32}, options?: MethodOptions) => Promise<AssembledTransaction<Result<void>>>

  /**
   * Construct and simulate a record_result transaction. Returns an `AssembledTransaction` object which will have a `result` field containing the result of the simulation. If this transaction changes contract state, you will need to call `signAndSend()` on the returned object.
   * Pasa el resultado de una partida terminada al perfil (persistent) de
   * cada jugador y al ranking. Cualquiera puede llamarla, una sola vez.
   * Es una llamada aparte porque quién gana depende del azar (ver game::finish).
   */
  record_result: ({code}: {code: string}, options?: MethodOptions) => Promise<AssembledTransaction<Result<void>>>

  /**
   * Construct and simulate a start_session transaction. Returns an `AssembledTransaction` object which will have a `result` field containing the result of the simulation. If this transaction changes contract state, you will need to call `signAndSend()` on the returned object.
   * Registra una llave de sesión (firma la WALLET del jugador, una sola vez).
   * Desde ahí las acciones del juego las puede firmar `session` durante
   * ~1 día (SESSION_LEDGERS). Reemplaza cualquier sesión anterior.
   */
  start_session: ({player, session}: {player: string, session: string}, options?: MethodOptions) => Promise<AssembledTransaction<Result<Session>>>

  /**
   * Construct and simulate a create_practice transaction. Returns an `AssembledTransaction` object which will have a `result` field containing the result of the simulation. If this transaction changes contract state, you will need to call `signAndSend()` on the returned object.
   * Modo práctica: crea una sala de 1 humano contra el rival automático
   * (el contrato juega sus turnos en la misma transacción). Empieza ya.
   */
  create_practice: ({player}: {player: string}, options?: MethodOptions) => Promise<AssembledTransaction<Result<string>>>

}
export class Client extends ContractClient {
  static async deploy<T = Client>(
        /** Constructor/Initialization Args for the contract's `__constructor` method */
        {admin}: {admin: string},
    /** Options for initializing a Client as well as for calling a method, with extras specific to deploying. */
    options: MethodOptions &
      Omit<ContractClientOptions, "contractId"> & {
        /** The hash of the Wasm blob, which must already be installed on-chain. */
        wasmHash: Buffer | string;
        /** Salt used to generate the contract's ID. Passed through to {@link Operation.createCustomContract}. Default: random. */
        salt?: Buffer | Uint8Array;
        /** The format used to decode `wasmHash`, if it's provided as a string. */
        format?: "hex" | "base64";
      }
  ): Promise<AssembledTransaction<T>> {
    return ContractClient.deploy({admin}, options)
  }
  constructor(public readonly options: ContractClientOptions) {
    super(
      new ContractSpec([ "AAAAAAAAAChUaXJhIGVsIGRhZG8gKHNvbG8gZWwganVnYWRvciBkZSB0dXJubykuAAAABHJvbGwAAAACAAAAAAAAAARjb2RlAAAAEAAAAAAAAAAGcGxheWVyAAAAAAATAAAAAQAAA+kAAAAEAAAAAw==",
        "AAAAAAAAAAAAAAAIZ2V0X3Jvb20AAAABAAAAAAAAAARjb2RlAAAAEAAAAAEAAAPpAAAH0AAAAARSb29tAAAAAw==",
        "AAAAAAAAAUhUaXJhZGEgYXV0b23DoXRpY2EgcGVybWlzaXZhOiBjdWFuZG8gdmVuY2nDsyBlbCBwbGF6bywgQ1VBTFFVSUVSIGp1Z2Fkb3IKZGUgbGEgc2FsYSBwdWVkZSBsbGFtYXJsYS4gRWwgY29udHJhdG8gdmVyaWZpY2EgZWwgcGxhem8gY29udHJhIGVsCnRpbWVzdGFtcCBkZWwgbGVkZ2VyLCBhc8OtIHF1ZSBuYWRpZSBwdWVkZSBhZGVsYW50YXJzZS4KLSBFc3BlcmFuZG8gZGFkbzogdGlyYSBwb3IgZWwganVnYWRvciBkZSB0dXJuby4KLSBFc3BlcmFuZG8gcml2YWw6IGVzY29nZSB1bm8gYWwgYXphci4KLSBEdWVsbzogcmVzdWVsdmUgY29udHJhIHF1aWVuIG5vIHJlc3BvbmRpw7MuAAAACWF1dG9fcm9sbAAAAAAAAAIAAAAAAAAABGNvZGUAAAAQAAAAAAAAAAZjYWxsZXIAAAAAABMAAAABAAAD6QAAAAIAAAAD",
        "AAAAAAAAAB1EdWVsbyBkZSBkYWRvczogdGlyYSB0dSBkYWRvLgAAAAAAAAlkdWVsX3JvbGwAAAAAAAACAAAAAAAAAARjb2RlAAAAEAAAAAAAAAAGcGxheWVyAAAAAAATAAAAAQAAA+kAAAACAAAAAw==",
        "AAAAAAAAAAAAAAAJZ2V0X2JvYXJkAAAAAAAAAAAAAAEAAAfQAAAABUJvYXJkAAAA",
        "AAAAAAAAAAAAAAAJZ2V0X3N0YXRzAAAAAAAAAQAAAAAAAAAGcGxheWVyAAAAAAATAAAAAQAAB9AAAAALUGxheWVyU3RhdHMA",
        "AAAAAAAAAEhIYXNoIHF1ZSBoYXkgcXVlIG1hbmRhciBlbiBjb21taXRfbW92ZSAow7p0aWwgcGFyYSBwcm9iYXIgZGVzZGUgbGEgQ0xJKS4AAAAJaGFzaF9tb3ZlAAAAAAAAAgAAAAAAAAAGY2hvaWNlAAAAAAAEAAAAAAAAAARzYWx0AAAD7gAAACAAAAABAAAD7gAAACA=",
        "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",
        "AAAAAAAAANZQYXNhIGVsIHJlc3VsdGFkbyBkZSB1bmEgcGFydGlkYSB0ZXJtaW5hZGEgYWwgcGVyZmlsIChwZXJzaXN0ZW50KSBkZQpjYWRhIGp1Z2Fkb3IgeSBhbCByYW5raW5nLiBDdWFscXVpZXJhIHB1ZWRlIGxsYW1hcmxhLCB1bmEgc29sYSB2ZXouCkVzIHVuYSBsbGFtYWRhIGFwYXJ0ZSBwb3JxdWUgcXVpw6luIGdhbmEgZGVwZW5kZSBkZWwgYXphciAodmVyIGdhbWU6OmZpbmlzaCkuAAAAAAANcmVjb3JkX3Jlc3VsdAAAAAAAAAEAAAAAAAAABGNvZGUAAAAQAAAAAQAAA+kAAAACAAAAAw==",
        "AAAAAAAAANBSZWdpc3RyYSB1bmEgbGxhdmUgZGUgc2VzacOzbiAoZmlybWEgbGEgV0FMTEVUIGRlbCBqdWdhZG9yLCB1bmEgc29sYSB2ZXopLgpEZXNkZSBhaMOtIGxhcyBhY2Npb25lcyBkZWwganVlZ28gbGFzIHB1ZWRlIGZpcm1hciBgc2Vzc2lvbmAgZHVyYW50ZQp+MSBkw61hIChTRVNTSU9OX0xFREdFUlMpLiBSZWVtcGxhemEgY3VhbHF1aWVyIHNlc2nDs24gYW50ZXJpb3IuAAAADXN0YXJ0X3Nlc3Npb24AAAAAAAACAAAAAAAAAAZwbGF5ZXIAAAAAABMAAAAAAAAAB3Nlc3Npb24AAAAAEwAAAAEAAAPpAAAH0AAAAAdTZXNzaW9uAAAAAAM=",
        "AAAAAAAAAIpNb2RvIHByw6FjdGljYTogY3JlYSB1bmEgc2FsYSBkZSAxIGh1bWFubyBjb250cmEgZWwgcml2YWwgYXV0b23DoXRpY28KKGVsIGNvbnRyYXRvIGp1ZWdhIHN1cyB0dXJub3MgZW4gbGEgbWlzbWEgdHJhbnNhY2Npw7NuKS4gRW1waWV6YSB5YS4AAAAAAA9jcmVhdGVfcHJhY3RpY2UAAAAAAQAAAAAAAAAGcGxheWVyAAAAAAATAAAAAQAAA+kAAAAQAAAAAw==",
        "AAAAAQAAAAAAAAAAAAAABER1ZWwAAAALAAAANcONbmRpY2UgZGUgcXVpZW4gcmV0w7MgKG8gcXVpZW4gY2F5w7MgZW4gbGEgY2FzaWxsYSkuAAAAAAAAAWEAAAAAAAAEAAAANcONbmRpY2UgZGVsIHJldGFkbyAobyBxdWllbiB5YSBlc3RhYmEgZW4gbGEgY2FzaWxsYSkuAAAAAAAAAWIAAAAAAAAEAAAAAAAAAAhjb21taXRfYQAAA+gAAAPuAAAAIAAAAAAAAAAIY29tbWl0X2IAAAPoAAAD7gAAACAAAABOVGltZXN0YW1wIGRlbCBsZWRnZXIgYSBwYXJ0aXIgZGVsIGN1YWwgY3VhbHF1aWVyYSBwdWVkZSBmb3J6YXIgbGEgcmVzb2x1Y2nDs24uAAAAAAAIZGVhZGxpbmUAAAAGAAAAAAAAAARraW5kAAAH0AAAAAhEdWVsS2luZAAAAFBKdWdhZGEgcmV2ZWxhZGEgKDEgcGllZHJhLCAyIHBhcGVsLCAzIHRpamVyYSkgbyB2YWxvciBkZWwgZGFkbzsgMCA9IHRvZGF2w61hIG5vLgAAAAZtb3ZlX2EAAAAAAAQAAAAAAAAABm1vdmVfYgAAAAAABAAAAAAAAAAFcGhhc2UAAAAAAAfQAAAACUR1ZWxQaGFzZQAAAAAAAAAAAAAGcmVhc29uAAAAAAfQAAAACkR1ZWxSZWFzb24AAAAAACdSb25kYSBkZWwgZHVlbG8gKHN1YmUgY29uIGNhZGEgZW1wYXRlKS4AAAAABXJvdW5kAAAAAAAABA==",
        "AAAAAQAAAAAAAAAAAAAABFJvb20AAAAPAAAAAAAAAARjb2RlAAAAEAAAAAAAAAAKY3JlYXRlZF9hdAAAAAAABgAAAAAAAAAHY3JlYXRvcgAAAAATAAAAXFBsYXpvIHBhcmEgdGlyYXIgKG8gZXNjb2dlciByaXZhbCkuIFBhc2FkbyBlc3RvLCBjdWFscXVpZXIganVnYWRvcgpwdWVkZSBsbGFtYXIgYSBhdXRvX3JvbGwuAAAACGRlYWRsaW5lAAAABgAAAEdEdWVsbyBlbiBjdXJzbzogMCBvIDEgZWxlbWVudG8gKE9wdGlvbjxzdHJ1Y3Q+IG5vIHNlIHB1ZWRlIHVzYXIgYXF1w60pLgAAAAAEZHVlbAAAA+oAAAfQAAAABER1ZWwAAAA6TGEgcmFuYSBkaW8gdW4gdHVybm8gZXh0cmEgcXVlIHNlIHVzYXLDoSBhbCB0ZXJtaW5hciBlc3RlLgAAAAAACmV4dHJhX3R1cm4AAAAAAAEAAAAAAAAACWxhc3Rfcm9sbAAAAAAAAAQAAAAyw5psdGltb3MgZXZlbnRvcyBkZSBsYSBwYXJ0aWRhIChtw6F4aW1vIExPR19TSVpFKS4AAAAAAANsb2cAAAAD6gAAB9AAAAAITG9nRW50cnkAAAAAAAAAB3BsYXllcnMAAAAD6gAAB9AAAAAGUGxheWVyAAAAAAA1TW9kbyBwcsOhY3RpY2E6IDEgaHVtYW5vIGNvbnRyYSBlbCByaXZhbCBhdXRvbcOhdGljby4AAAAAAAAIcHJhY3RpY2UAAAABAAAAPVlhIHNlIHBhc8OzIGVsIHJlc3VsdGFkbyBhIGxhcyBlc3RhZMOtc3RpY2FzIChyZWNvcmRfcmVzdWx0KS4AAAAAAAAIcmVjb3JkZWQAAAABAAAAQ0NvbnRhZG9yIGRlIGV2ZW50b3M7IGVsIGZyb250ZW5kIGxvIHVzYSBwYXJhIHNhYmVyIHNpIGFsZ28gY2FtYmnDsy4AAAAAA3NlcQAAAAAEAAAAAAAAAAZzdGF0dXMAAAAAB9AAAAAGU3RhdHVzAAAAAAAdw41uZGljZSBkZWwganVnYWRvciBkZSB0dXJuby4AAAAAAAAEdHVybgAAAAQAAAAAAAAABndpbm5lcgAAAAAD6AAAABM=",
        "AAAAAgAAAH9UaXBvIGRlIGNhc2lsbGEuIExhcyB6b25hcyAocGxheWEsIHBhbG1lcmFzLCBtb250YcOxYSwgdm9sY8Ohbikgc29uIHNvbG8KYW1iaWVudGFjacOzbjsgbG8gcXVlIGltcG9ydGEgcGFyYSBsYXMgcmVnbGFzIGVzIGVzdG8uAAAAAAAAAAAEVGlsZQAAAAgAAAAAAAAAAAAAAAZOb3JtYWwAAAAAAAEAAAASQXZhbnphIE4gY2FzaWxsYXMuAAAAAAAHQWR2YW5jZQAAAAABAAAABAAAAAEAAAAVUmV0cm9jZWRlIE4gY2FzaWxsYXMuAAAAAAAABEJhY2sAAAABAAAABAAAAAAAAAART2xhOiByZXRyb2NlZGUgMi4AAAAAAAAEV2F2ZQAAAAAAAAAgVMO6bmVsIFp1cnF1w606IGF0YWpvLCBhdmFuemEgMi4AAAAGVHVubmVsAAAAAAAAAAAAMVZvbGPDoW46IHZ1ZWx2ZSBhbCBpbmljaW8gZGUgbGEgem9uYSBkZSBtb250YcOxYS4AAAAAAAAHVm9sY2FubwAAAAAAAAAAJFRvcm1lbnRhOiBwaWVyZGUgZWwgc2lndWllbnRlIHR1cm5vLgAAAAVTdG9ybQAAAAAAAAAAAAAiUmFuYSBkZSBvam9zIHJvam9zOiB0aXJhIG90cmEgdmV6LgAAAAAABEZyb2c=",
        "AAAAAQAAAAAAAAAAAAAABUJvYXJkAAAAAAAAAgAAAD1QcmltZXJhIGNhc2lsbGEgZGUgbGEgem9uYSBkZSBtb250YcOxYSAoZGVzdGlubyBkZWwgdm9sY8OhbikuAAAAAAAADm1vdW50YWluX3N0YXJ0AAAAAAAEAAAARnRpbGVzW2ldIGVzIGxhIGNhc2lsbGEgaTsgdGlsZXNbMF0gZXMgbGEgc2FsaWRhIHkgdGlsZXNbMzBdIGVsIHRlc29yby4AAAAAAAV0aWxlcwAAAAAAA+oAAAfQAAAABFRpbGU=",
        "AAAAAQAAADZDb25zdGFudGVzIGRlbCBqdWVnbyBxdWUgZWwgZnJvbnRlbmQgbmVjZXNpdGEgY29ub2Nlci4AAAAAAAAAAAAGQ29uZmlnAAAAAAAHAAAAd1NlZ3VuZG9zIGV4dHJhIHF1ZSBzZSBzdW1hbiBhbCBwbGF6byBkZSBjYWRhIHR1cm5vIHBhcmEgcXVlIGVsCmZyb250ZW5kIGFsY2FuY2UgYSBtb3N0cmFyIGxvcyBhbnVuY2lvcyBkZSBsbyBxdWUgcGFzw7MuAAAAAA5hbm5vdW5jZV9ncmFjZQAAAAAABgAAAAAAAAAKYm9hcmRfc2l6ZQAAAAAABAAAAAAAAAAMZHVlbF90aW1lb3V0AAAABgAAAAAAAAALbWF4X3BsYXllcnMAAAAABAAAAAAAAAALbWluX3BsYXllcnMAAAAABAAAAC5EdXJhY2nDs24gZGUgdW5hIGxsYXZlIGRlIHNlc2nDs24sIGVuIGxlZGdlcnMuAAAAAAAPc2Vzc2lvbl9sZWRnZXJzAAAAAAQAAAAAAAAADHR1cm5fdGltZW91dAAAAAY=",
        "AAAAAQAAAAAAAAAAAAAABlBsYXllcgAAAAAABgAAAAAAAAAEYWRkcgAAABMAAAA8Uml2YWwgYXV0b23DoXRpY28gZGVsIG1vZG8gcHLDoWN0aWNhIChsbyBqdWVnYSBlbCBjb250cmF0bykuAAAAA2JvdAAAAAABAAAAH0R1ZWxvcyBnYW5hZG9zIGVuIGVzdGEgcGFydGlkYS4AAAAABWR1ZWxzAAAAAAAABAAAADxWZWNlcyBzZWd1aWRhcyBxdWUgc2UgbGUganVnw7MgYXV0b23DoXRpY28gcG9yIG5vIHJlc3BvbmRlci4AAAAGbWlzc2VkAAAAAAAEAAAAAAAAAANwb3MAAAAABAAAACRUdXJub3MgcXVlIGRlYmUgc2FsdGFyc2UgKHRvcm1lbnRhKS4AAAAEc2tpcAAAAAQ=",
        "AAAAAgAAAAAAAAAAAAAABlN0YXR1cwAAAAAABQAAAAAAAAAqRXNwZXJhbmRvIGp1Z2Fkb3JlczsgZWwgY3JlYWRvciBsYSBpbmljaWEuAAAAAAAFTG9iYnkAAAAAAAAAAAAAL0VzcGVyYW5kbyBxdWUgZWwganVnYWRvciBkZSB0dXJubyB0aXJlIGVsIGRhZG8uAAAAAAdQbGF5aW5nAAAAAAAAAAA0U2FsacOzIHVuIDY6IGVsIGp1Z2Fkb3IgZGUgdHVybm8gZGViZSBlc2NvZ2VyIHJpdmFsLgAAAA1DaG9vc2luZ1JpdmFsAAAAAAAAAAAAACZIYXkgdW4gZHVlbG8gZW4gY3Vyc28gKHZlciBSb29tLmR1ZWwpLgAAAAAAB0R1ZWxpbmcAAAAAAAAAABlBbGd1aWVuIGxsZWfDsyBhbCB0ZXNvcm8uAAAAAAAACEZpbmlzaGVk",
        "AAAAAgAAAAAAAAAAAAAAB0xvZ0tpbmQAAAAADAAAAAAAAAAAAAAABVN0YXJ0AAAAAAAAAAAAADRhID0gdmFsb3IgZGVsIGRhZG8sIGIgPSAxIHNpIGZ1ZSB0aXJhZGEgYXV0b23DoXRpY2EuAAAABFJvbGwAAAAAAAAAIWEgPSBjYXNpbGxhIGZpbmFsIGRlbCBtb3ZpbWllbnRvLgAAAAAAAARNb3ZlAAAAAAAAAENhID0gY2FzaWxsYSBudWV2YSB0cmFzIGVsIGVmZWN0bywgYiA9IGNhc2lsbGEgZXNwZWNpYWwgZG9uZGUgY2F5w7MuAAAAAAdTcGVjaWFsAAAAAAAAAAAtRWwganVnYWRvciBwaWVyZGUgZXN0ZSB0dXJubyBwb3IgbGEgdG9ybWVudGEuAAAAAAAABFNraXAAAAAAAAAAL2EgPSByaXZhbCwgYiA9IDAgcGllZHJhLXBhcGVsLXRpamVyYSAvIDEgZGFkb3MuAAAAAAlEdWVsU3RhcnQAAAAAAAAAAAAAEGEgPSByb25kYSBudWV2YS4AAAAHRHVlbFRpZQAAAAAAAAAAKWEgPSBwZXJkZWRvciwgYiA9IGNhc2lsbGFzIHF1ZSByZXRyb2NlZGUuAAAAAAAAB0R1ZWxXaW4AAAAAAAAAABJhID0gY2FzaWxsYSBudWV2YS4AAAAAAAdSZXRyZWF0AAAAAAAAAAAAAAAACUV4dHJhVHVybgAAAAAAAAAAAAAAAAAAA1dpbgAAAAAAAAAAXkp1Z2FkYXMgZGVsIGR1ZWxvIGFudGVzIGRlbCByZXN1bHRhZG86IHBsYXllciA9IGEsIGEgPSBqdWdhZGEvZGFkbyBkZSBhLCBiID0ganVnYWRhL2RhZG8gZGUgYi4AAAAAAAlEdWVsTW92ZXMAAAA=",
        "AAAAAQAAAIVMbGF2ZSBkZSBzZXNpw7NuOiB1bmEgY3VlbnRhIHRlbXBvcmFsIHF1ZSBmaXJtYSBsYXMgYWNjaW9uZXMgZGVsIGp1ZWdvIGVuCm5vbWJyZSBkZWwganVnYWRvciwgcGFyYSBubyBhYnJpciBsYSB3YWxsZXQgZW4gY2FkYSB0aXJhZGEuAAAAAAAAAAAAAAdTZXNzaW9uAAAAAAIAAAAsw5psdGltbyBsZWRnZXIgZW4gcXVlIGxhIHNlc2nDs24gZXMgdsOhbGlkYS4AAAAHZXhwaXJlcwAAAAAEAAAAAAAAAANrZXkAAAAAEw==",
        "AAAAAgAAAAAAAAAAAAAACER1ZWxLaW5kAAAAAgAAAAAAAAApUGllZHJhLCBwYXBlbCBvIHRpamVyYSBjb24gY29tbWl0LXJldmVhbC4AAAAAAAADUnBzAAAAAAAAAAA3Q2FkYSB1bm8gdGlyYSB1biBkYWRvLCBnYW5hIGVsIG1heW9yOyBlbXBhdGUgc2UgcmVwaXRlLgAAAAAERGljZQ==",
        "AAAAAQAAAAAAAAAAAAAACExvZ0VudHJ5AAAABQAAAAAAAAABYQAAAAAAAAQAAAAAAAAAAWIAAAAAAAAEAAAAAAAAAARraW5kAAAH0AAAAAdMb2dLaW5kAAAAAAAAAAAGcGxheWVyAAAAAAAEAAAAAAAAAANzZXEAAAAABA==",
        "AAAAAgAAAAAAAAAAAAAACUR1ZWxQaGFzZQAAAAAAAAMAAAAAAAAAOlBpZWRyYS9wYXBlbC90aWplcmE6IGNhZGEgdW5vIG1hbmRhIHNoYTI1NihqdWdhZGEgfHwgc2FsKS4AAAAAAAZDb21taXQAAAAAAAAAAAAyUGllZHJhL3BhcGVsL3RpamVyYTogY2FkYSB1bm8gcmV2ZWxhIGp1Z2FkYSB5IHNhbC4AAAAAAAZSZXZlYWwAAAAAAAAAAAAeRHVlbG8gZGUgZGFkb3M6IGNhZGEgdW5vIHRpcmEuAAAAAAAEUm9sbA==",
        "AAAAAQAAAAAAAAAAAAAACVJhbmtFbnRyeQAAAAAAAAMAAAAAAAAABnBsYXllcgAAAAAAEwAAAAAAAAAJdHJlYXN1cmVzAAAAAAAABAAAAAAAAAAEd2lucwAAAAQ=",
        "AAAAAgAAAAAAAAAAAAAACkR1ZWxSZWFzb24AAAAAAAIAAAAAAAAALVNhbGnDsyA2IGVuIGVsIGRhZG86IGVsIHBlcmRlZG9yIHJldHJvY2VkZSA1LgAAAAAAAANTaXgAAAAAAAAAADZDYXnDsyBlbiB1bmEgY2FzaWxsYSBvY3VwYWRhOiBlbCBwZXJkZWRvciByZXRyb2NlZGUgMy4AAAAAAAlDb2xsaXNpb24AAAA=",
        "AAAAAQAAAAAAAAAAAAAAC1BsYXllclN0YXRzAAAAAAUAAAAAAAAACWR1ZWxzX3dvbgAAAAAAAAQAAAAAAAAABWdhbWVzAAAAAAAABAAAAAAAAAALbGFzdF9wbGF5ZWQAAAAABgAAAC9WZWNlcyBxdWUgbGxlZ8OzIGFsIHRlc29ybyAoaW5jbHV5ZSBwcsOhY3RpY2EpLgAAAAAJdHJlYXN1cmVzAAAAAAAABAAAAEFWaWN0b3JpYXMgZW4gcGFydGlkYXMgbXVsdGlqdWdhZG9yIChsYXMgZGUgcHLDoWN0aWNhIG5vIGN1ZW50YW4pLgAAAAAAAAR3aW5zAAAABA==",
        "AAAABAAAAG9FcnJvcmVzIGRlbCBjb250cmF0by4gRWwgbsO6bWVybyBlcyBsbyBxdWUgdmUgZWwgZnJvbnRlbmQKKEVycm9yKENvbnRyYWN0LCAjbikpLCBwb3IgZXNvIG5vIHNlIGRlYmVuIHJlb3JkZW5hci4AAAAAAAAAAAVFcnJvcgAAAAAAABsAAAAAAAAADFJvb21Ob3RGb3VuZAAAAAEAAAAAAAAACFJvb21GdWxsAAAAAgAAAAAAAAANQWxyZWFkeUpvaW5lZAAAAAAAAAMAAAAAAAAACk5vdEluTG9iYnkAAAAAAAQAAAAAAAAACk5vdENyZWF0b3IAAAAAAAUAAAAAAAAAEE5vdEVub3VnaFBsYXllcnMAAAAGAAAAAAAAAApOb3RQbGF5aW5nAAAAAAAHAAAAAAAAAAtOb3RZb3VyVHVybgAAAAAIAAAAAAAAAApOb3RBUGxheWVyAAAAAAAJAAAAAAAAAAhUb29FYXJseQAAAAoAAAAAAAAADEludmFsaWRSaXZhbAAAAAsAAAAAAAAABk5vRHVlbAAAAAAADAAAAAAAAAAJTm90SW5EdWVsAAAAAAAADQAAAAAAAAAKV3JvbmdQaGFzZQAAAAAADgAAAAAAAAAQQWxyZWFkeUNvbW1pdHRlZAAAAA8AAAAAAAAAD0FscmVhZHlSZXZlYWxlZAAAAAAQAAAAAAAAAAlCYWRSZXZlYWwAAAAAAAARAAAAAAAAAA1JbnZhbGlkQ2hvaWNlAAAAAAAAEgAAAAAAAAANQWxyZWFkeVJvbGxlZAAAAAAAABMAAAAAAAAADUNvZGVHZW5GYWlsZWQAAAAAAAAUAAAAAAAAAAtJbnZhbGlkQ29kZQAAAAAVAAAAAAAAAAhOb3RBZG1pbgAAABYAAAAAAAAADEludmFsaWRCb2FyZAAAABcAAAAAAAAAEkNyZWF0b3JDYW5ub3RMZWF2ZQAAAAAAGAAAAAAAAAALTm90RmluaXNoZWQAAAAAGQAAAAAAAAAPQWxyZWFkeVJlY29yZGVkAAAAABoAAAAAAAAADkludmFsaWRTZXNzaW9uAAAAAAAb" ]),
      options
    )
  }
  public readonly fromJSON = {
    roll: this.txFromJSON<Result<u32>>,
        get_room: this.txFromJSON<Result<Room>>,
        auto_roll: this.txFromJSON<Result<void>>,
        duel_roll: this.txFromJSON<Result<void>>,
        get_board: this.txFromJSON<Board>,
        get_stats: this.txFromJSON<PlayerStats>,
        hash_move: this.txFromJSON<Buffer>,
        join_room: this.txFromJSON<Result<void>>,
        set_board: this.txFromJSON<Result<void>>,
        extend_ttl: this.txFromJSON<null>,
        get_config: this.txFromJSON<Config>,
        leave_room: this.txFromJSON<Result<void>>,
        start_game: this.txFromJSON<Result<void>>,
        commit_move: this.txFromJSON<Result<void>>,
        create_room: this.txFromJSON<Result<string>>,
        end_session: this.txFromJSON<null>,
        get_ranking: this.txFromJSON<Array<RankEntry>>,
        get_session: this.txFromJSON<Array<Session>>,
        reveal_move: this.txFromJSON<Result<void>>,
        choose_rival: this.txFromJSON<Result<void>>,
        record_result: this.txFromJSON<Result<void>>,
        start_session: this.txFromJSON<Result<Session>>,
        create_practice: this.txFromJSON<Result<string>>
  }
}