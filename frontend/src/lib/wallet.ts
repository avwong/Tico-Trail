// Conexión con la wallet del jugador mediante Stellar Wallets Kit
// (Freighter/Varial, xBull, Albedo, Lobstr, ...).
import { StellarWalletsKit } from '@creit.tech/stellar-wallets-kit/sdk'
import { defaultModules } from '@creit.tech/stellar-wallets-kit/modules/utils'
import { Networks } from '@creit.tech/stellar-wallets-kit/types'
import type { Signer } from './stellar'

let ready = false

function init() {
  if (ready) return
  StellarWalletsKit.init({
    modules: defaultModules(),
    network: Networks.TESTNET,
  })
  ready = true
}

/** Abre el modal para escoger wallet y devuelve la dirección pública. */
export async function connectWallet(): Promise<string> {
  init()
  const { address } = await StellarWalletsKit.authModal()
  accessGranted = true
  localStorage.setItem('tico:wallet', address)
  return address
}

/** Intenta recuperar la sesión anterior sin abrir el modal. */
export async function restoreWallet(): Promise<string | null> {
  if (!localStorage.getItem('tico:wallet')) return null
  init()
  try {
    const { address } = await StellarWalletsKit.getAddress()
    return address || null
  } catch {
    return null
  }
}

export async function disconnectWallet() {
  localStorage.removeItem('tico:wallet')
  try {
    await StellarWalletsKit.disconnect()
  } catch {
    /* nada que hacer */
  }
}

let accessGranted = false

/**
 * Al recargar la página la sesión se recupera de la memoria del kit, pero la
 * wallet (p. ej. Varial/Freighter) puede no tener este sitio autorizado y
 * deja el botón "Confirm" deshabilitado ("not currently connected").
 * Antes de la primera firma pedimos acceso; si ya estaba autorizado no
 * aparece nada.
 */
async function ensureAccess() {
  if (accessGranted) return
  await StellarWalletsKit.fetchAddress()
  accessGranted = true
}

/** Firma con la wallet seleccionada (se la pasamos a los bindings). */
export const signTransaction: Signer = async (xdr, opts) => {
  init()
  await ensureAccess()
  // Si la wallet está en Mainnet no puede firmar: avisamos antes de abrirla.
  try {
    const { networkPassphrase } = await StellarWalletsKit.getNetwork()
    if (networkPassphrase && networkPassphrase !== Networks.TESTNET) throw new Error('WRONG_NETWORK')
  } catch (e) {
    if (e instanceof Error && e.message === 'WRONG_NETWORK') throw e
    // Algunas wallets no informan la red: seguimos y que la wallet decida.
  }
  return StellarWalletsKit.signTransaction(xdr, {
    networkPassphrase: opts?.networkPassphrase ?? Networks.TESTNET,
    address: opts?.address,
  })
}
