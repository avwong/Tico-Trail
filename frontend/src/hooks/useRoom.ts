// Polling del estado de la sala al RPC de Testnet (sin servidor propio).
import { useCallback, useEffect, useRef, useState } from 'react'
import { getRoom, type Room } from '../lib/stellar'

export const POLL_MS = 2500

export function useRoom(code: string | null) {
  const [room, setRoom] = useState<Room | null>(null)
  const [missing, setMissing] = useState(false)
  const [error, setError] = useState<string | null>(null)
  const busy = useRef(false)

  const refresh = useCallback(async () => {
    if (!code || busy.current) return
    busy.current = true
    try {
      const r = await getRoom(code)
      if (r) {
        // Solo re-renderiza si algo cambió (seq sube con cada evento).
        setRoom((old) =>
          old && old.seq === r.seq && old.status.tag === r.status.tag && old.deadline === r.deadline ? old : r,
        )
        setMissing(false)
      } else {
        setMissing(true)
      }
      setError(null)
    } catch (e) {
      setError(e instanceof Error ? e.message : String(e))
    } finally {
      busy.current = false
    }
  }, [code])

  useEffect(() => {
    setRoom(null)
    setMissing(false)
    if (!code) return
    refresh()
    const id = setInterval(refresh, POLL_MS)
    return () => clearInterval(id)
  }, [code, refresh])

  return { room, missing, error, refresh }
}

/** Segundos que faltan para un timestamp del ledger (negativo = vencido). */
export function useCountdown(deadline: bigint | number | undefined) {
  const [now, setNow] = useState(() => Date.now() / 1000)
  useEffect(() => {
    const id = setInterval(() => setNow(Date.now() / 1000), 500)
    return () => clearInterval(id)
  }, [])
  if (deadline === undefined) return 0
  return Math.ceil(Number(deadline) - now)
}
