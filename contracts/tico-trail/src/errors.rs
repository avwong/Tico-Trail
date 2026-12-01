use soroban_sdk::contracterror;

/// Errores del contrato. El número es lo que ve el frontend
/// (Error(Contract, #n)), por eso no se deben reordenar.
#[contracterror]
#[derive(Copy, Clone, Debug, Eq, PartialEq, PartialOrd, Ord)]
#[repr(u32)]
pub enum Error {
    RoomNotFound = 1,
    RoomFull = 2,
    AlreadyJoined = 3,
    NotInLobby = 4,
    NotCreator = 5,
    NotEnoughPlayers = 6,
    NotPlaying = 7,
    NotYourTurn = 8,
    NotAPlayer = 9,
    TooEarly = 10,
    InvalidRival = 11,
    NoDuel = 12,
    NotInDuel = 13,
    WrongPhase = 14,
    AlreadyCommitted = 15,
    AlreadyRevealed = 16,
    BadReveal = 17,
    InvalidChoice = 18,
    AlreadyRolled = 19,
    CodeGenFailed = 20,
    InvalidCode = 21,
    NotAdmin = 22,
    InvalidBoard = 23,
    CreatorCannotLeave = 24,
    NotFinished = 25,
    AlreadyRecorded = 26,
    InvalidSession = 27,
}
