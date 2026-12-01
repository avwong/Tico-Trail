// Tico Trail: juego de tablero on-chain para 2 a 4 jugadores.
#![no_std]
use soroban_sdk::{contract, contractimpl, Address, Env};

mod errors;
mod storage;
mod types;

pub use errors::Error;
pub use types::*;

#[contract]
pub struct TicoTrail;

#[contractimpl]
impl TicoTrail {
    pub fn __constructor(_env: Env, _admin: Address) {}
}
