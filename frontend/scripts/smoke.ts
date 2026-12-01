// Prueba de humo contra Testnet: juega una partida de práctica completa con
// una cuenta local, usando la misma capa (src/lib/stellar.ts) que el frontend.
// Uso: SECRET=S... npx tsx --tsconfig tsconfig.app.json scripts/smoke.ts
import { Keypair, contract } from 'tico_trail'
import { actions, getRoom, commitment, newSalt, NETWORK_PASSPHRASE } from '../src/lib/stellar.ts'

const kp = Keypair.fromSecret(process.env.SECRET!)
const { signTransaction } = contract.basicNodeSigner(kp, NETWORK_PASSPHRASE)
const me = kp.publicKey()
const a = actions(me, signTransaction as never)
const salt = newSalt()

const code = await a.createPractice()
console.log('sala', code)
for (let i = 0; i < 120; i++) {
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
    const mine = d.a === 0 ? 'a' : 'b'
    const phase = d.phase.tag
    if (phase === 'Roll') await a.duelRoll(code)
    else if (phase === 'Commit') await a.commitMove(code, await commitment(1, salt))
    else await a.revealMove(code, 1, Buffer.from(salt))
    console.log('  duelo', d.kind.tag, phase, mine)
  }
}
