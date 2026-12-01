// Prueba de humo contra Testnet: juega una partida de práctica completa con
// la misma capa que usa el frontend. La "wallet" (SECRET) firma UNA sola vez
// para registrar la llave de sesión; todo lo demás lo firma la llave.
// Uso: SECRET=S... npx tsx --tsconfig tsconfig.app.json scripts/smoke.ts
import { Keypair, contract } from 'tico_trail'
import { getRoom, commitment, newSalt, NETWORK_PASSPHRASE, accountExists, fundWithFriendbot, startSessionTx, getSessionKey } from '../src/lib/stellar.ts'
import { sessionActions } from '../src/lib/session.ts'

const wallet = Keypair.fromSecret(process.env.SECRET!)
let walletSignatures = 0
const walletSign = (async (xdr: string, opts?: { networkPassphrase?: string }) => {
  walletSignatures++
  return contract.basicNodeSigner(wallet, NETWORK_PASSPHRASE).signTransaction(xdr, opts)
}) as never
const me = wallet.publicKey()

const key = Keypair.random()
if (!(await accountExists(key.publicKey()))) await fundWithFriendbot(key.publicKey())
await startSessionTx(me, key.publicKey(), walletSign)
console.log('sesión registrada:', (await getSessionKey(me)) === key.publicKey())

const a = sessionActions(me, key)
const salt = newSalt()
// Nunca llamamos auto_roll: si un duelo dependiera del plazo, la partida se trabaría.
let rpsDuels = 0
const code = await a.createPractice()
console.log('sala', code)
for (let i = 0; i < 150; i++) {
  const r = (await getRoom(code))!
  const st = r.status.tag
  console.log(i, st, r.players.map((p) => p.pos).join(','))
  if (st === 'Finished') {
    if (!r.recorded) await a.recordResult(code)
    console.log('ganó', r.winner === me ? 'yo' : 'bot')
    break
  }
  if (st === 'Playing') console.log('  dado', await a.roll(code))
  else if (st === 'Dueling') {
    const d = r.duel[0]
    const phase = d.phase.tag
    if (phase === 'Roll') await a.duelRoll(code)
    else if (phase === 'Commit') {
      rpsDuels++
      await a.commitMove(code, await commitment(1, salt))
      // Como en el frontend: revelar en cuanto el rival se comprometió.
      const after = (await getRoom(code))!.duel[0]
      if (after?.phase.tag === 'Reveal') await a.revealMove(code, 1, Buffer.from(salt))
    }
    else await a.revealMove(code, 1, Buffer.from(salt))
    console.log('  duelo', d.kind.tag, phase)
  }
}
console.log('firmas de la wallet en toda la partida:', walletSignatures)
console.log('rondas de piedra-papel-tijera resueltas sin esperar plazo:', rpsDuels)
