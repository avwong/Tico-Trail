// Tablero por defecto: 31 casillas (0 = salida, 30 = tesoro), un solo camino.
//
// Zonas (solo ambientación, el frontend las dibuja):
//   1-7   playa       (olas, tortugas)
//   8-15  palmeras    (ranas, tormenta)
//   16-23 montaña     (Túnel Zurquí, quetzal, deslizamiento)
//   24-29 volcán      (cráteres que te devuelven a la montaña)
//   30    tesoro
use soroban_sdk::{vec, Env};

use crate::errors::Error;
use crate::types::{Board, Tile};

/// Casilla del tesoro (gana quien llega primero).
pub const GOAL: u32 = 30;
pub const MOUNTAIN_START: u32 = 16;

pub fn default_board(env: &Env) -> Board {
    use Tile::*;
    let tiles = vec![
        env,
        Normal,     // 0  salida
        Normal,     // 1
        Normal,     // 2
        Advance(2), // 3  tortugas te llevan
        Normal,     // 4
        Wave,       // 5  ola
        Normal,     // 6
        Frog,       // 7  rana de ojos rojos
        Normal,     // 8
        Back(2),    // 9  cae un coco
        Normal,     // 10
        Storm,      // 11 tormenta tropical
        Normal,     // 12
        Wave,       // 13 ola (manglar)
        Frog,       // 14 rana de ojos rojos
        Normal,     // 15
        Normal,     // 16 inicio de la montaña
        Tunnel,     // 17 Túnel Zurquí
        Normal,     // 18
        Back(3),    // 19 deslizamiento
        Normal,     // 20
        Advance(3), // 21 sigues al quetzal
        Storm,      // 22 neblina y tormenta
        Normal,     // 23
        Normal,     // 24
        Volcano,    // 25 cráter
        Frog,       // 26 rana de ojos rojos
        Normal,     // 27
        Volcano,    // 28 cráter
        Back(4),    // 29 ceniza
        Normal,     // 30 tesoro
    ];
    Board {
        tiles,
        mountain_start: MOUNTAIN_START,
    }
}

/// Un tablero válido tiene exactamente GOAL + 1 casillas, salida y tesoro
/// normales, y la montaña dentro del camino.
pub fn validate(board: &Board) -> Result<(), Error> {
    if board.tiles.len() != GOAL + 1
        || board.mountain_start == 0
        || board.mountain_start >= GOAL
        || board.tiles.get(0) != Some(Tile::Normal)
        || board.tiles.get(GOAL) != Some(Tile::Normal)
    {
        return Err(Error::InvalidBoard);
    }
    Ok(())
}
