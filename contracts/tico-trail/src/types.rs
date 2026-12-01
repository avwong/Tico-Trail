// Tipos de datos que el contrato guarda y devuelve.
// Todo lo que lleva #[contracttype] se puede guardar en storage y viaja
// tal cual al frontend (los bindings de TypeScript se generan de aquí).
use soroban_sdk::{contracttype, Address, BytesN, String, Vec};

/// Claves del storage. Cada variante vive en un tipo de storage distinto
/// (ver storage.rs para el porqué de cada TTL).
#[contracttype]
#[derive(Clone)]
pub enum DataKey {
    /// instance: quien desplegó el contrato (puede cambiar el tablero).
    Admin,
    /// instance: configuración del tablero.
    Board,
    /// temporary: una sala/partida, por su código de 4 letras.
    Room(String),
    /// persistent: perfil y estadísticas de un jugador.
    Stats(Address),
    /// persistent: ranking global (top 10 por victorias).
    Ranking,
    /// instance: cuántas salas se han creado (de aquí sale el código).
    RoomCounter,
    /// temporary: llave de sesión vigente de un jugador.
    Session(Address),
}

/// Tipo de casilla. Las zonas (playa, palmeras, montaña, volcán) son solo
/// ambientación; lo que importa para las reglas es esto.
#[contracttype]
#[derive(Clone, Debug, Eq, PartialEq)]
pub enum Tile {
    Normal,
    /// Avanza N casillas.
    Advance(u32),
    /// Retrocede N casillas.
    Back(u32),
    /// Ola: retrocede 2.
    Wave,
    /// Túnel Zurquí: atajo, avanza 2.
    Tunnel,
    /// Volcán: vuelve al inicio de la zona de montaña.
    Volcano,
    /// Tormenta: pierde el siguiente turno.
    Storm,
    /// Rana de ojos rojos: tira otra vez.
    Frog,
}

#[contracttype]
#[derive(Clone, Debug, Eq, PartialEq)]
pub struct Board {
    /// tiles[i] es la casilla i; tiles[0] es la salida y tiles[30] el tesoro.
    pub tiles: Vec<Tile>,
    /// Primera casilla de la zona de montaña (destino del volcán).
    pub mountain_start: u32,
}

#[contracttype]
#[derive(Clone, Copy, Debug, Eq, PartialEq)]
pub enum Status {
    /// Esperando jugadores; el creador la inicia.
    Lobby,
    /// Esperando que el jugador de turno tire el dado.
    Playing,
    /// Salió un 6: el jugador de turno debe escoger rival.
    ChoosingRival,
    /// Hay un duelo en curso (ver Room.duel).
    Dueling,
    /// Alguien llegó al tesoro.
    Finished,
}

#[contracttype]
#[derive(Clone, Debug, Eq, PartialEq)]
pub struct Player {
    pub addr: Address,
    pub pos: u32,
    /// Rival automático del modo práctica (lo juega el contrato).
    pub bot: bool,
    /// Turnos que debe saltarse (tormenta).
    pub skip: u32,
    /// Veces seguidas que se le jugó automático por no responder.
    pub missed: u32,
    /// Duelos ganados en esta partida.
    pub duels: u32,
}

#[contracttype]
#[derive(Clone, Copy, Debug, Eq, PartialEq)]
pub enum DuelKind {
    /// Piedra, papel o tijera con commit-reveal.
    Rps,
    /// Cada uno tira un dado, gana el mayor; empate se repite.
    Dice,
}

#[contracttype]
#[derive(Clone, Copy, Debug, Eq, PartialEq)]
pub enum DuelReason {
    /// Salió 6 en el dado: el perdedor retrocede 5.
    Six,
    /// Cayó en una casilla ocupada: el perdedor retrocede 3.
    Collision,
}

#[contracttype]
#[derive(Clone, Copy, Debug, Eq, PartialEq)]
pub enum DuelPhase {
    /// Piedra/papel/tijera: cada uno manda sha256(jugada || sal).
    Commit,
    /// Piedra/papel/tijera: cada uno revela jugada y sal.
    Reveal,
    /// Duelo de dados: cada uno tira.
    Roll,
}

#[contracttype]
#[derive(Clone, Debug, Eq, PartialEq)]
pub struct Duel {
    pub kind: DuelKind,
    pub reason: DuelReason,
    pub phase: DuelPhase,
    /// Índice de quien retó (o quien cayó en la casilla).
    pub a: u32,
    /// Índice del retado (o quien ya estaba en la casilla).
    pub b: u32,
    pub commit_a: Option<BytesN<32>>,
    pub commit_b: Option<BytesN<32>>,
    /// Jugada revelada (1 piedra, 2 papel, 3 tijera) o valor del dado; 0 = todavía no.
    pub move_a: u32,
    pub move_b: u32,
    /// Timestamp del ledger a partir del cual cualquiera puede forzar la resolución.
    pub deadline: u64,
    /// Ronda del duelo (sube con cada empate).
    pub round: u32,
}

#[contracttype]
#[derive(Clone, Copy, Debug, Eq, PartialEq)]
pub enum LogKind {
    Start,
    /// a = valor del dado, b = 1 si fue tirada automática.
    Roll,
    /// a = casilla final del movimiento.
    Move,
    /// a = casilla nueva tras el efecto, b = casilla especial donde cayó.
    Special,
    /// El jugador pierde este turno por la tormenta.
    Skip,
    /// a = rival, b = 0 piedra-papel-tijera / 1 dados.
    DuelStart,
    /// a = ronda nueva.
    DuelTie,
    /// a = perdedor, b = casillas que retrocede.
    DuelWin,
    /// a = casilla nueva.
    Retreat,
    ExtraTurn,
    Win,
    /// Jugadas del duelo antes del resultado: player = a, a = jugada/dado de a, b = jugada/dado de b.
    DuelMoves,
}

#[contracttype]
#[derive(Clone, Debug, Eq, PartialEq)]
pub struct LogEntry {
    pub seq: u32,
    pub kind: LogKind,
    pub player: u32,
    pub a: u32,
    pub b: u32,
}

#[contracttype]
#[derive(Clone, Debug, Eq, PartialEq)]
pub struct Room {
    pub code: String,
    pub creator: Address,
    /// Modo práctica: 1 humano contra el rival automático.
    pub practice: bool,
    pub status: Status,
    pub players: Vec<Player>,
    /// Índice del jugador de turno.
    pub turn: u32,
    /// Plazo para tirar (o escoger rival). Pasado esto, cualquier jugador
    /// puede llamar a auto_roll.
    pub deadline: u64,
    /// La rana dio un turno extra que se usará al terminar este.
    pub extra_turn: bool,
    pub last_roll: u32,
    pub winner: Option<Address>,
    /// Duelo en curso: 0 o 1 elemento (Option<struct> no se puede usar aquí).
    pub duel: Vec<Duel>,
    /// Contador de eventos; el frontend lo usa para saber si algo cambió.
    pub seq: u32,
    /// Últimos eventos de la partida (máximo LOG_SIZE).
    pub log: Vec<LogEntry>,
    pub created_at: u64,
    /// Ya se pasó el resultado a las estadísticas (record_result).
    pub recorded: bool,
}

impl Room {
    pub fn get_duel(&self) -> Option<Duel> {
        self.duel.get(0)
    }

    pub fn set_duel(&mut self, duel: Option<Duel>) {
        let mut v = Vec::new(self.duel.env());
        if let Some(d) = duel {
            v.push_back(d);
        }
        self.duel = v;
    }
}

#[contracttype]
#[derive(Clone, Debug, Default, Eq, PartialEq)]
pub struct PlayerStats {
    pub games: u32,
    /// Victorias en partidas multijugador (las de práctica no cuentan).
    pub wins: u32,
    /// Veces que llegó al tesoro (incluye práctica).
    pub treasures: u32,
    pub duels_won: u32,
    pub last_played: u64,
}

#[contracttype]
#[derive(Clone, Debug, Eq, PartialEq)]
pub struct RankEntry {
    pub player: Address,
    pub wins: u32,
    pub treasures: u32,
}

/// Llave de sesión: una cuenta temporal que firma las acciones del juego en
/// nombre del jugador, para no abrir la wallet en cada tirada.
#[contracttype]
#[derive(Clone, Debug, Eq, PartialEq)]
pub struct Session {
    pub key: Address,
    /// Último ledger en que la sesión es válida.
    pub expires: u32,
}

/// Constantes del juego que el frontend necesita conocer.
#[contracttype]
#[derive(Clone, Debug, Eq, PartialEq)]
pub struct Config {
    pub board_size: u32,
    pub min_players: u32,
    pub max_players: u32,
    pub turn_timeout: u64,
    pub duel_timeout: u64,
    /// Segundos extra que se suman al plazo de cada turno para que el
    /// frontend alcance a mostrar los anuncios de lo que pasó.
    pub announce_grace: u64,
    /// Duración de una llave de sesión, en ledgers.
    pub session_ledgers: u32,
}
