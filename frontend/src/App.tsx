import { useCallback, useEffect, useMemo, useRef, useState } from 'react'
import type { Keypair } from 'tico_trail'
import { actions, friendlyError, type Actions, fundWithFriendbot, getBoard, CONTRACT_ID, NO_ACCOUNT, WRONG_NETWORK, type Tile } from './lib/stellar'
import { connectWallet, disconnectWallet, restoreWallet, signTransaction } from './lib/wallet'
import { shortAddr } from './lib/game'
import { activeSession, createSession, forgetSession, sessionActions } from './lib/session'
import { useRoom } from './hooks/useRoom'
import Home from './components/Home'
import Lobby from './components/Lobby'
import Game from './components/Game'
import HowToPlay from './components/HowToPlay'

function codeFromHash() {
  const m = location.hash.match(/^#\/sala\/([A-Z]{4})$/i)
  return m ? m[1].toUpperCase() : null
}

export default function App() {
  const [address, setAddress] = useState<string | null>(null)
  const [code, setCode] = useState<string | null>(codeFromHash)
  const [tiles, setTiles] = useState<Tile[]>([])
  const [busy, setBusy] = useState<string | null>(null)
  const [error, setError] = useState<string | null>(null)
  const { room, missing, refresh } = useRoom(code)

  useEffect(() => {
    restoreWallet().then(setAddress)
    getBoard().then((b) => setTiles(b.tiles)).catch((e) => setError(friendlyError(e)))
    const onHash = () => setCode(codeFromHash())
    window.addEventListener('hashchange', onHash)
    return () => window.removeEventListener('hashchange', onHash)
  }, [])

  // ---------------- llave de sesión: la wallet firma una sola vez
  const session = useRef<Keypair | null>(null)
  const [sessionOn, setSessionOn] = useState(false)

  useEffect(() => {
    session.current = null
    setSessionOn(false)
    if (!address) return
    activeSession(address).then((kp) => {
      session.current = kp
      setSessionOn(!!kp)
    })
  }, [address])

  const ensureSession = useCallback(async (): Promise<Keypair> => {
    if (session.current) return session.current
    const kp = await createSession(address!, signTransaction, setBusy)
    session.current = kp
    setSessionOn(true)
    return kp
  }, [address])

  /**
   * Todas las acciones pasan por la llave de sesión. Si todavía no hay
   * sesión, se crea (una firma de wallet); si el contrato ya no la reconoce
   * (venció), se crea otra y se reintenta una vez.
   */
  const act = useMemo<Actions | null>(() => {
    if (!address) return null
    const names = Object.keys(actions(address, signTransaction)) as (keyof Actions)[]
    const wrapped = {} as Record<string, (...args: unknown[]) => Promise<unknown>>
    for (const name of names) {
      wrapped[name] = async (...args: unknown[]) => {
        const call = async () => {
          const kp = await ensureSession()
          const fn = sessionActions(address, kp)[name] as (...a: unknown[]) => Promise<unknown>
          return fn(...args)
        }
        try {
          return await call()
        } catch (e) {
          const msg = e instanceof Error ? e.message : String(e)
          if (!/NeedsMoreSignatures|requires signatures|Error\(Auth/i.test(msg)) throw e
          session.current = null
          forgetSession(address)
          setSessionOn(false)
          return call()
        }
      }
    }
    return wrapped as unknown as Actions
  }, [address, ensureSession])

  async function endSession() {
    if (!address || !act) return
    await run('Cerrando sesión de juego…', () => act.endSession())
    forgetSession(address)
    session.current = null
    setSessionOn(false)
  }
  // Sin wallet se puede observar una sala (solo lectura): los botones no aparecen.
  const viewer = useMemo(() => actions('', signTransaction), [])

  /** Corre una transacción mostrando estado y errores amigables. */
  const run = useCallback(
    async <T,>(label: string, fn: () => Promise<T>): Promise<T | undefined> => {
      setBusy(label)
      setError(null)
      try {
        const r = await fn()
        await refresh()
        return r
      } catch (e) {
        console.error(e)
        setError(friendlyError(e))
        return undefined
      } finally {
        setBusy(null)
      }
    },
    [refresh],
  )

  function enter(c: string) {
    if (!c) return
    location.hash = `#/sala/${c}`
  }
  function exit() {
    setConfirmExit(false)
    location.hash = ''
  }

  // "Volver al inicio" solo sale de la vista de la sala: la partida y la
  // sesión siguen vivas en el contrato y se puede volver con el código.
  const [confirmExit, setConfirmExit] = useState(false)
  const inProgress = !!room && ['Playing', 'ChoosingRival', 'Dueling'].includes(room.status.tag)
  function askExit() {
    if (inProgress) setConfirmExit(true)
    else exit()
  }

  async function connect() {
    try {
      setAddress(await connectWallet())
    } catch (e) {
      setError(friendlyError(e))
    }
  }

  return (
    <div className="app">
      <header className="top">
        <h1 onClick={exit}>
          <span className="logo">🏝️</span> Tico Trail
        </h1>
        <div className="wallet">
          {address ? (
            <>
              {sessionOn ? (
                <span className="session on" title="Las jugadas se firman solas con tu llave de sesión">
                  🔑 Sesión activa
                  <button className="btn btn-small btn-ghost" onClick={endSession}>Terminar</button>
                </span>
              ) : (
                <span className="session" title="Firmas una vez con tu wallet y luego juegas sin ventanas">
                  🔒 La sesión se activa con tu primera jugada
                </span>
              )}
              <span className="addr">{shortAddr(address)}</span>
              <button className="btn btn-small btn-ghost" onClick={async () => { await disconnectWallet(); setAddress(null) }}>
                Salir
              </button>
            </>
          ) : (
            <button className="btn btn-small" onClick={connect}>Conectar wallet</button>
          )}
        </div>
      </header>

      {busy && <div className="toast busy">⏳ {busy}</div>}
      {error && (
        <div className="toast error" onClick={() => setError(null)}>
          ⚠️ {error}
          {error === NO_ACCOUNT && address && (
            <div className="toast-help" onClick={(e) => e.stopPropagation()}>
              <p>
                Es posible que tu cuenta no tenga fondos. En Testnet una cuenta solo existe después de
                recibir XLM de prueba (son gratis). Puedes fondearla en el{' '}
                <a
                  href={`https://lab.stellar.org/account/fund?$=network$id=testnet`}
                  target="_blank"
                  rel="noreferrer"
                >
                  faucet de Stellar Laboratory
                </a>{' '}
                o con este botón:
              </p>
              <button
                className="btn btn-small btn-green"
                onClick={() => run('Pidiendo XLM de prueba a Friendbot…', () => fundWithFriendbot(address))}
              >
                Fondear con Friendbot
              </button>
            </div>
          )}
          {error === WRONG_NETWORK && (
            <p className="toast-help small">
              Abre tu wallet (Freighter/Varial), ve a la configuración de red y escoge <b>Testnet</b>.
              Luego vuelve a intentarlo.
            </p>
          )}
        </div>
      )}

      <main>
        {code && (
          <div className="backbar">
            <button className="btn btn-small btn-ghost" onClick={askExit}>🏠 Volver al inicio</button>
            <span className="muted small">Sala {code}</span>
          </div>
        )}
        {confirmExit && (
          <div className="modal-bg" onClick={() => setConfirmExit(false)}>
            <div className="panel modal" onClick={(e) => e.stopPropagation()}>
              <h2>¿Volver al inicio?</h2>
              <p>
                La partida sigue abierta; puedes retomarla con el código <b className="inline-code">{code}</b>{' '}
                desde "Retomar / ver sala".
              </p>
              <p className="muted small">Ojo: si no tiras a tiempo, otro jugador puede forzar tu tirada.</p>
              <div className="row">
                <button className="btn" onClick={exit}>Sí, volver al inicio</button>
                <button className="btn btn-ghost" onClick={() => setConfirmExit(false)}>Seguir jugando</button>
              </div>
            </div>
          </div>
        )}
        {!address && !code && (
          <section className="panel hero">
            <h2>¡Pura vida, aventurero!</h2>
            <p>
              Un juego de tablero on-chain para 2 a 4 jugadores en Stellar Testnet. Conecta una wallet
              (Freighter, xBull, Albedo…) con fondos de Testnet para jugar.
            </p>
            <p className="note">
              ⚠️ Importante: tu wallet debe estar en la red <b>Testnet</b>, no en Mainnet. Recomendamos
              Freighter (ahora llamada Varial): ábrela, ve a la configuración de red y escoge Testnet.
            </p>
            <button className="btn btn-big" onClick={connect}>Conectar wallet</button>
            <p className="muted small">
              ¿Sin XLM de prueba? Usa el{' '}
              <a href="https://lab.stellar.org/account/fund?$=network$id=testnet" target="_blank" rel="noreferrer">
                faucet de Testnet
              </a>
              .
            </p>
          </section>
        )}
        {!address && !code && <HowToPlay />}

        {address && act && !code && <Home address={address} act={act} run={run} onEnter={enter} />}

        {code && !room && (
          <section className="panel">
            {missing ? (
              <>
                <h2>Sala {code} no encontrada</h2>
                <p className="muted">No existe o ya expiró (las salas abandonadas se borran solas por TTL).</p>
                <button className="btn" onClick={exit}>Volver</button>
              </>
            ) : (
              <p>Cargando sala {code}…</p>
            )}
          </section>
        )}

        {address && act && room && room.status.tag === 'Lobby' && (
          <Lobby room={room} me={address} act={act} run={run} onExit={askExit} />
        )}
        {room && room.status.tag !== 'Lobby' && (
          <Game room={room} tiles={tiles} me={address ?? ''} act={act ?? viewer} run={run} busy={!!busy} onExit={askExit} />
        )}
      </main>

      <footer>
        Contrato en Testnet:{' '}
        <a href={`https://stellar.expert/explorer/testnet/contract/${CONTRACT_ID}`} target="_blank" rel="noreferrer">
          {shortAddr(CONTRACT_ID)}
        </a>{' '}
        · hecho con Soroban 🇨🇷
      </footer>
    </div>
  )
}
