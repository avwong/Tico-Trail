// Llave de sesión: una cuenta temporal creada en el navegador que firma las
// acciones del juego en nombre del jugador. La wallet firma UNA sola vez
// (start_session) y después no vuelve a abrirse en cada tirada.
//
// - La llave vive en localStorage de este navegador (solo sirve en Testnet y
//   solo para acciones del juego de ESTE jugador; el contrato la valida).
// - Se fondea con Friendbot porque paga las comisiones de sus transacciones.
// - En el contrato la sesión dura ~1 día (temporary storage) y se renueva sola
//   mientras se juega. Si vence, se pide de nuevo la firma de la wallet.
import { Keypair, contract } from 'tico_trail'
import {
  NETWORK_PASSPHRASE, accountExists, actions, fundWithFriendbot, getSessionKey, startSessionTx,
  type Actions, type Signer,
} from './stellar'

const storageKey = (player: string) => `tico:session:${player}`

function load(player: string): Keypair | null {
  try {
    const secret = localStorage.getItem(storageKey(player))
    return secret ? Keypair.fromSecret(secret) : null
  } catch {
    return null
  }
}

function save(player: string, kp: Keypair) {
  try {
    localStorage.setItem(storageKey(player), kp.secret())
  } catch {
    /* sin localStorage la sesión dura solo mientras la página esté abierta */
  }
}

export function forgetSession(player: string) {
  try {
    localStorage.removeItem(storageKey(player))
  } catch {
    /* nada */
  }
}

export function sessionSigner(kp: Keypair): Signer {
  return contract.basicNodeSigner(kp, NETWORK_PASSPHRASE).signTransaction as Signer
}

export function sessionActions(player: string, kp: Keypair): Actions {
  return actions(player, sessionSigner(kp), kp.publicKey())
}

/** Devuelve la llave local si el contrato la reconoce como sesión vigente. */
export async function activeSession(player: string): Promise<Keypair | null> {
  const kp = load(player)
  if (!kp) return null
  try {
    const onChain = await getSessionKey(player)
    return onChain === kp.publicKey() ? kp : null
  } catch {
    return null
  }
}

/**
 * Crea una llave nueva, la fondea con Friendbot y la registra en el contrato
 * con la firma de la wallet. `onStep` informa el progreso a la interfaz.
 */
export async function createSession(
  player: string,
  walletSign: Signer,
  onStep: (msg: string) => void,
): Promise<Keypair> {
  const kp = Keypair.random()
  onStep('Creando tu llave de sesión…')
  if (!(await accountExists(kp.publicKey()))) await fundWithFriendbot(kp.publicKey())
  onStep('Firma UNA vez en tu wallet para activar la sesión de juego…')
  await startSessionTx(player, kp.publicKey(), walletSign)
  save(player, kp)
  return kp
}
