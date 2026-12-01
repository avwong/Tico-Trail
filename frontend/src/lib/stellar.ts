// Acceso al contrato en Stellar Testnet usando los bindings generados.
// No hay servidor: lecturas = simulaciones contra el RPC; escrituras =
// transacciones firmadas por la wallet del jugador.
import { Buffer } from 'buffer'
import { Client, networks, SorobanDataBuilder, contract, rpc } from 'tico_trail'
import type { Room, Board, PlayerStats, RankEntry } from 'tico_trail'

export type { Room, Board, PlayerStats, RankEntry, Player, Duel, LogEntry, Tile } from 'tico_trail'

// En Node (pruebas) import.meta.env no existe.
const ENV: Record<string, string | undefined> = (import.meta as { env?: Record<string, string> }).env ?? {}

export const RPC_URL = ENV.VITE_RPC_URL ?? 'https://soroban-testnet.stellar.org'
export const NETWORK_PASSPHRASE = networks.testnet.networkPassphrase
export const CONTRACT_ID: string = ENV.VITE_CONTRACT_ID ?? networks.testnet.contractId

/** Función de firma que entrega la wallet (Stellar Wallets Kit). */
export type Signer = (xdr: string, opts?: { networkPassphrase?: string; address?: string }) =>
  Promise<{ signedTxXdr: string; signerAddress?: string }>

/** Cliente de solo lectura (las lecturas no necesitan cuenta ni firma). */
const reader = new Client({
  contractId: CONTRACT_ID,
  networkPassphrase: NETWORK_PASSPHRASE,
  rpcUrl: RPC_URL,
})

function writer(publicKey: string, signTransaction: Signer) {
  return new Client({
    contractId: CONTRACT_ID,
    networkPassphrase: NETWORK_PASSPHRASE,
    rpcUrl: RPC_URL,
    publicKey,
    signTransaction,
  })
}

// ---------------------------------------------------------------- errores

/** Mensajes en español para los errores del contrato (Error(Contract, #n)). */
const ERRORS: Record<number, string> = {
  1: 'No existe esa sala (o ya expiró).',
  2: 'La sala está llena (máximo 4).',
  3: 'Ya estás en esa sala.',
  4: 'La sala ya no está esperando jugadores.',
  5: 'Solo quien creó la sala puede iniciarla.',
  6: 'Se necesitan al menos 2 jugadores.',
  7: 'La partida no está esperando una tirada.',
  8: 'No es tu turno.',
  9: 'No eres jugador de esta sala.',
  10: 'Todavía no se vence el plazo.',
  11: 'Rival inválido.',
  12: 'No hay duelo en curso.',
  13: 'No participas en este duelo.',
  14: 'Esa acción no corresponde a esta fase.',
  15: 'Ya mandaste tu jugada.',
  16: 'Ya revelaste tu jugada.',
  17: 'La jugada revelada no coincide con el compromiso.',
  18: 'Jugada inválida.',
  19: 'Ya tiraste tu dado.',
  20: 'No se pudo generar un código de sala.',
  25: 'La partida todavía no termina.',
  26: 'El resultado ya se registró.',
  27: 'Llave de sesión inválida.',
}

/** La cuenta no existe en Testnet hasta que recibe XLM (Friendbot). */
export const NO_ACCOUNT = 'Tu cuenta todavía no existe en Testnet: necesita XLM de prueba.'

/** La wallet está en Mainnet (u otra red) y no puede firmar transacciones de Testnet. */
export const WRONG_NETWORK = 'Tu wallet está en otra red (por ejemplo Mainnet). Este juego funciona en Testnet.'

/** Pide 10 000 XLM de prueba a Friendbot para crear/fondear la cuenta en Testnet. */
export async function fundWithFriendbot(address: string): Promise<void> {
  const res = await fetch(`https://friendbot.stellar.org/?addr=${encodeURIComponent(address)}`)
  // Si ya tenía fondos, Friendbot responde error pero la cuenta igual sirve.
  if (!res.ok && !/already funded|createAccountAlreadyExist/i.test(await res.text())) {
    throw new Error('Friendbot no pudo fondear la cuenta, intenta de nuevo.')
  }
}

export function friendlyError(e: unknown): string {
  const msg = e instanceof Error ? e.message : String(e)
  const m = msg.match(/Error\(Contract, #(\d+)\)/)
  if (m) return ERRORS[Number(m[1])] ?? `Error del contrato #${m[1]}`
  if (/rejected|declined|denied|cancel/i.test(msg)) return 'Firma cancelada en la wallet.'
  if (/txBadSeq/i.test(msg)) return 'Secuencia de cuenta desactualizada, intenta de nuevo.'
  if (/account not found/i.test(msg)) return NO_ACCOUNT
  if (/WRONG_NETWORK|set to main ?net|wrong network|network mismatch|different network/i.test(msg)) return WRONG_NETWORK
  return msg.length > 180 ? msg.slice(0, 180) + '…' : msg
}

// ---------------------------------------------------------------- envío

/**
 * Margen de recursos. El dado usa env.prng(), y la simulación (que calcula
 * CPU y bytes a escribir) obtiene otros números al azar que la ejecución
 * real: si en la real el bot juega más turnos o la sala crece más, la
 * transacción se pasaría del presupuesto simulado. Por eso inflamos el
 * presupuesto antes de firmar. En Testnet el costo extra es mínimo.
 */
const CPU_FACTOR = 1.6
const CPU_EXTRA = 3_000_000
const WRITE_EXTRA = 4_096
const FEE_FACTOR = 2n
const FEE_EXTRA = 300_000n

// La SDK nueva expone los campos XDR como propiedades y la vieja como funciones.
function field<T>(obj: unknown, key: string): T {
  const v = (obj as Record<string, unknown>)[key]
  return (typeof v === 'function' ? (v as () => T).call(obj) : v) as T
}

function padResources<T>(tx: contract.AssembledTransaction<T>) {
  const data = tx.simulationData.transactionData
  const res = field<object>(data, 'resources')
  const builder = new SorobanDataBuilder(data)
  builder.setResources(
    Math.ceil(Number(field(res, 'instructions')) * CPU_FACTOR) + CPU_EXTRA,
    Number(field(res, 'diskReadBytes')),
    Number(field(res, 'writeBytes')) + WRITE_EXTRA,
  )
  builder.setResourceFee(BigInt(String(field(data, 'resourceFee'))) * FEE_FACTOR + FEE_EXTRA)
  // sign() vuelve a armar la transacción con estos datos.
  ;(tx as unknown as { simulationTransactionData: unknown }).simulationTransactionData = builder.build()
}

/** Los métodos que devuelven Result<T> del contrato traen unwrap(). */
type Unwrapped<T> = T extends { unwrap(): infer U } ? U : T

/** Simula, agrega margen, firma con la wallet y envía. Devuelve el resultado. */
async function send<T>(build: Promise<contract.AssembledTransaction<T>>): Promise<Unwrapped<T>> {
  const tx = await build
  padResources(tx)
  const sent = await tx.signAndSend()
  return unwrap<Unwrapped<T>>(sent.result)
}

function unwrap<T>(r: unknown): T {
  if (r && typeof r === 'object' && 'unwrap' in r) return (r as { unwrap: () => T }).unwrap()
  return r as T
}

// ---------------------------------------------------------------- lecturas

export async function getRoom(code: string): Promise<Room | null> {
  const tx = await reader.get_room({ code })
  const r = tx.result as unknown as { isOk: () => boolean; unwrap: () => Room }
  return r.isOk() ? r.unwrap() : null
}

export async function getBoard(): Promise<Board> {
  return (await reader.get_board()).result
}

export async function getStats(player: string): Promise<PlayerStats> {
  return (await reader.get_stats({ player })).result
}

export async function getRanking(): Promise<RankEntry[]> {
  return (await reader.get_ranking()).result
}

// ---------------------------------------------------------------- acciones

/**
 * Acciones del juego "a nombre de" `player`. La transacción la arma y paga
 * `source` y la firma `sign`: puede ser la wallet del jugador (source = player)
 * o su llave de sesión (source = llave), y entonces no se abre la wallet.
 */
export function actions(player: string, sign: Signer, source: string = player) {
  const c = writer(source, sign)
  return {
    createRoom: () => send(c.create_room({ creator: player })),
    createPractice: () => send(c.create_practice({ player })),
    joinRoom: (code: string) => send(c.join_room({ code, player })),
    leaveRoom: (code: string) => send(c.leave_room({ code, player })),
    startGame: (code: string) => send(c.start_game({ code, creator: player })),
    roll: (code: string) => send(c.roll({ code, player })),
    chooseRival: (code: string, rival: number) => send(c.choose_rival({ code, player, rival })),
    autoRoll: (code: string) => send(c.auto_roll({ code, caller: player })),
    commitMove: (code: string, hash: Buffer) => send(c.commit_move({ code, player, hash })),
    revealMove: (code: string, choice: number, salt: Buffer) =>
      send(c.reveal_move({ code, player, choice, salt })),
    duelRoll: (code: string) => send(c.duel_roll({ code, player })),
    recordResult: (code: string) => send(c.record_result({ code })),
    endSession: () => send(c.end_session({ player })),
  }
}

/** Registra la llave de sesión: esto sí lo firma la wallet (una vez). */
export function startSessionTx(player: string, sessionKey: string, walletSign: Signer) {
  return send(writer(player, walletSign).start_session({ player, session: sessionKey }))
}

/** Llave de sesión vigente registrada en el contrato para el jugador (o null). */
export async function getSessionKey(player: string): Promise<string | null> {
  const list = (await reader.get_session({ player })).result
  return list.length ? list[0].key : null
}

/** ¿Existe la cuenta en Testnet? (una cuenta nueva no existe hasta recibir XLM). */
export async function accountExists(address: string): Promise<boolean> {
  try {
    await new rpc.Server(RPC_URL).getAccount(address)
    return true
  } catch {
    return false
  }
}

export type Actions = ReturnType<typeof actions>

// ---------------------------------------------------------------- commit-reveal

/** sha256(jugada como 1 byte || sal de 32 bytes), igual que duel::commitment. */
export async function commitment(choice: number, salt: Uint8Array): Promise<Buffer> {
  const data = new Uint8Array(33)
  data[0] = choice
  data.set(salt, 1)
  const digest = await crypto.subtle.digest('SHA-256', data)
  return Buffer.from(digest)
}

export function newSalt(): Uint8Array {
  return crypto.getRandomValues(new Uint8Array(32))
}

export { unwrap }
