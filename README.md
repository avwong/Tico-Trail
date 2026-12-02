# 🏝️ Tico Trail

Juego de tablero **online para 2 a 4 jugadores**, ambientado en Costa Rica, con toda la lógica en un
**contrato inteligente Soroban en Stellar Testnet** y un frontend en **pixel art de 16 bits**.
¡Llegá primero al tesoro!

- **Contrato en Testnet:** [`CCUQJRDEFAKK5ZHOSF43RBBA5RRK3BGLB6I7SR57TRK3AVNW3DUBGSL6`](https://stellar.expert/explorer/testnet/contract/CCUQJRDEFAKK5ZHOSF43RBBA5RRK3BGLB6I7SR57TRK3AVNW3DUBGSL6)
- **Frontend (Vercel):** [https://tico-trail-arcade.vercel.app](https://tico-trail-arcade.vercel.app/)
- **Tecnologías:** Rust + `soroban-sdk 28.0.0`, Stellar CLI, React + Vite + TypeScript, `@stellar/stellar-sdk`,
  Stellar Wallets Kit, bindings generados con `stellar contract bindings typescript`.

No hay servidor: el frontend firma transacciones con la wallet del jugador y lee el estado de la sala
cada 2,5 s directamente del RPC de Testnet.

---

## Cómo se juega

1. **Conecta tu wallet.** Usa Freighter/Varial (u otra wallet de Stellar) puesta en la red **Testnet**,
   no en Mainnet. Tu cuenta necesita XLM de prueba, que son gratis: si no tienes, la página te ofrece
   fondearla con Friendbot o con el [faucet de Testnet](https://lab.stellar.org/account/fund?$=network$id=testnet).
   Con tu primera jugada la wallet te pide **una sola firma** para activar tu *sesión de juego*; después
   juegas sin ventanas de la wallet (ver [Sesión de juego](#sesión-de-juego-firmar-una-sola-vez)).
2. **Escoge cómo jugar.**
   - **Crear sala:** recibes un código de 4 letras para compartir con tus amigos.
   - **Unirse:** escribe el código que te pasaron y entra a esa sala.
   - **Práctica:** juegas solo contra el **Mono Congo**, un rival automático que el contrato mueve
     **en la misma transacción** que tu tirada (todo on-chain, sin servidor).
3. **Empieza la partida.** Quien creó la sala presiona "Iniciar" cuando hay entre 2 y 4 jugadores.
   Todos empiezan en la salida (casilla 0).
4. **Tira el dado en tu turno.** Tienes **15 segundos**. Si sacas de 1 a 5, avanzas esa cantidad. Si no
   tiras a tiempo, cualquier otro jugador puede pedir una tirada automática por ti.
5. **¿Sacaste 6? ¡Duelo!** No avanzas: escoges a qué rival retar.
6. **Cuidado con las casillas llenas.** En cada casilla caben máximo 2 jugadores. Si caes donde ya hay
   alguien, hay duelo: quien gana se queda y quien pierde retrocede.
7. **Así se gana un duelo.** El juego escoge al azar entre piedra, papel o tijera (cada uno elige en
   secreto y luego revela) o un duelo de dados (gana el número más alto). Si empatan, se repite. Quien
   pierde retrocede **5** si el duelo fue por sacar 6, o **3** si fue por chocar.
8. **Aprovecha (o sufre) las casillas especiales:** 🐸 tiras otra vez · 🌩️ pierdes tu próximo turno ·
   🌊 retrocedes 2 · 🚇 Túnel Zurquí: avanzas 2 · 🌋 vuelves al inicio de la montaña · ⬆️/⬇️ avanzas o
   retrocedes lo que indica. Solo cuenta la casilla donde caes con el dado.
9. **Llega al tesoro.** Gana quien llegue primero a la casilla 30 (si el dado te pasa, igual cuenta).
   Al final presiona "Guardar resultado" para sumar la partida a tu perfil y al ranking.

### Reglas

| Regla | Detalle |
|---|---|
| Tablero | 31 casillas en un solo camino: 0 = salida, **30 = tesoro**. Si el dado te pasa de 30, quedás en 30 y ganás. |
| Dado 1-5 | Avanzás esa cantidad. |
| Dado 6 | **DUELO**: escogés a qué rival retar y no avanzás. En tirada automática el rival se escoge al azar. El perdedor **retrocede 5**. |
| Plazo | **15 s** para tirar (`TURN_TIMEOUT_SECS`). Vencido el plazo, **cualquier jugador** puede llamar a `auto_roll`, que el contrato valida contra el timestamp del ledger. Si alguien no responde, se le sigue jugando automático (contador `missed`). |
| Choques | Máximo **2 jugadores por casilla**. Si caés donde hay otro, hay duelo: el ganador se queda y el perdedor **retrocede 3**. Si al retroceder cae sobre otro jugador **no** hay duelo extra (si la casilla ya tiene 2, retrocede una más). Nunca se baja de 0. La salida no tiene límite. |
| Duelos | El contrato escoge al azar: **piedra, papel o tijera** con commit-reveal, o **duelo de dados** (gana el mayor, empate se repite). Cada fase tiene plazo de 30 s; quien no manda/revela su jugada **pierde**, y en el duelo de dados se le tira automático. |
| Casillas especiales | ⬆️ avanza N · ⬇️ retrocede N · 🌊 ola: retrocede 2 · 🚇 **Túnel Zurquí**: atajo, avanza 2 · 🌋 volcán: volvés al inicio de la montaña (16) · 🌩️ tormenta: perdés un turno · 🐸 rana de ojos rojos: tirás otra vez. **No se encadenan**: solo se aplica la casilla donde caés con el dado. |

Zonas (solo ambientación): playa 1-7, palmeras 8-15, montaña 16-23, volcán 24-29, tesoro 30.

### Piedra, papel o tijera con commit-reveal

1. **Commit:** cada jugador manda `sha256(jugada || sal)` (jugada = 1 byte: 1 piedra, 2 papel,
   3 tijera; sal = 32 bytes aleatorios). El contrato solo ve el hash, así que nadie puede esperar a ver
   la jugada del otro.
2. **Reveal:** cuando los dos se comprometieron, cada uno manda `jugada` y `sal`; el contrato recalcula
   el hash y lo compara (`BadReveal` si no coincide).
3. Empate → nueva ronda. El frontend guarda la jugada y la sal en `localStorage` hasta revelar.

Contra el Mono Congo, el bot escoge su jugada recién en la fase reveal, cuando la tuya ya está
comprometida.

---

## Sesión de juego: firmar una sola vez

Firmar con la wallet cada tirada rompía el ritmo del juego, así que el contrato acepta **llaves de sesión**:

1. El navegador crea una cuenta temporal (la *llave de sesión*), la guarda en `localStorage` y la fondea
   con Friendbot, porque es la que paga las comisiones de sus transacciones.
2. La **wallet firma una sola vez** `start_session(jugador, llave)`.
3. Desde ahí, cada acción del juego (`create_room`, `join_room`, `start_game`, `roll`, `choose_rival`,
   `auto_roll`, `commit_move`, `reveal_move`, `duel_roll`…) la firma la llave. En el contrato todas pasan
   por `authorize(jugador)`: si el jugador tiene una sesión vigente, se exige la firma de **esa** llave;
   si no, la del jugador mismo (jugar firmando con la wallet sigue funcionando).
4. La llave **solo** sirve para las acciones del juego de ese jugador. `start_session` siempre exige la
   firma de la wallet, así que la llave no puede registrar otra sesión.
5. La sesión se guarda en **temporary storage** (`Session(jugador)`) y dura ~1 día (`SESSION_LEDGERS`).
   Si se juega cuando le quedan menos de 12 h, se renueva por otro día. Cuando vence, la entrada
   desaparece sola y la app vuelve a pedir la firma de la wallet. En la parte de arriba se ve
   "🔑 Sesión activa" y un botón para terminarla (`end_session`).

Limitación: la llave vive en el navegador sin cifrar. Es aceptable en Testnet porque solo puede jugar por
ti, no mover fondos de tu wallet; en Mainnet convendría cifrarla o usar *smart wallets*.

## Anuncios y ritmo del Mono Congo

El contrato juega al Mono Congo **en la misma transacción** que tu tirada, así que el resultado llega de
golpe. El frontend arma **escenas** con la bitácora de la sala (`src/lib/announce.ts`,
`src/hooks/useReplay.ts`) y las muestra de a una, **3 segundos cada una**: lo que hiciste, "Turno de
Mono Congo…" y lo que hizo el Mono. El tablero muestra las posiciones de cada momento y no puedes actuar
hasta que termine la cola. Funciona igual con los demás jugadores en multijugador.

- Cada evento tiene un `seq` consecutivo: con el polling de 2,5 s solo se encolan los eventos con `seq`
  mayor al último visto, así que no se repiten ni se saltan anuncios. Si se perdieron eventos, salta al
  estado actual.
- La bitácora incluye las casillas de cada paso y las jugadas del duelo (`DuelMoves`), para reconstruir
  el tablero en cada escena.
- Para que los anuncios no te coman el tiempo, el contrato suma `ANNOUNCE_GRACE_SECS = 9` (3 escenas de
  3 s) al plazo de cada turno: tus 15 s empiezan a correr, en la práctica, cuando terminan los anuncios.

---

## TTL: cómo y por qué

En Soroban cada entrada de storage tiene un **TTL** medido en ledgers (1 ledger ≈ 5 s, así que
**1 día ≈ 17 280 ledgers**). Cuando el TTL llega a 0, una entrada `temporary` **se borra para siempre**,
y una `persistent`/`instance` **se archiva** (hay que restaurarla pagando antes de usarla).

`extend_ttl(umbral, extender_a)` solo escribe si el TTL actual es **menor que el umbral**, y entonces
lo sube a `extender_a`. Usamos un umbral menor que el objetivo para **no pagar una extensión en cada
llamada**, solo cuando la entrada se está quedando sin vida. Todas las cifras son constantes en
[`storage.rs`](contracts/tico-trail/src/storage.rs):

| Dato | Clave | Storage | Umbral → extender a | Por qué |
|---|---|---|---|---|
| Sala / partida | `Room(código)` | **temporary** | 12 h → **1 día** (`ROOM_TTL_*`) | Una partida dura minutos. Se extiende en **cada acción** (`save_room`), así que una partida activa nunca expira; si la abandonan, **desaparece sola en 12-24 h** sin que nadie pague por guardarla para siempre y el código queda libre. |
| Perfil y estadísticas (partidas, victorias, tesoros, duelos ganados) | `Stats(dirección)` | **persistent** | 7 días → **30 días** (`STATS_TTL_*`) | Es el historial del jugador y no debe perderse. Se extiende al crear/unirse a una sala, al iniciar la partida y al registrar el resultado. Si alguien deja de jugar >30 días se archiva (no se pierde: se puede restaurar). |
| Llave de sesión | `Session(dirección)` | **temporary** | 12 h → **1 día** (`SESSION_LEDGERS`, `SESSION_TTL_THRESHOLD`) | Una sesión es un permiso temporal: debe morir sola. Su TTL es igual a su duración; si se sigue jugando se renueva, y si no, la entrada desaparece y hay que volver a firmar con la wallet. |
| Ranking (top 10 por victorias) | `Ranking` | **persistent** | 7 días → **30 días** | Igual que el perfil; se extiende cada vez que cambia. |
| Admin, tablero, contador de salas | `Admin`, `Board`, `RoomCounter` | **instance** | 7 días → **30 días** (`INSTANCE_TTL_*`) | Configuración compartida que vive con el contrato. `bump_instance` se llama en toda función que escribe, así que mientras el juego se use, el contrato y su configuración siguen vivos. También hay `extend_ttl()` pública para extenderla sin jugar. |

Las pruebas `la_sala_es_temporary_y_se_extiende_en_cada_accion`, `sala_abandonada_expira_sola`,
`perfil_y_ranking_son_persistent_por_30_dias` e `instancia_con_tablero_se_extiende` verifican estos
valores moviendo el número de ledger.

---

## Aleatoriedad y sus limitaciones

El dado, el tipo de duelo, el rival automático y las jugadas del bot usan `env.prng()`.

- **Limitación conocida:** el PRNG de Soroban **no es seguro contra quien envía la transacción**. Un
  jugador puede **simular** la transacción antes de enviarla y ver el resultado; aunque el valor real se
  decide al ejecutar (con otra semilla), alguien podría reintentar o elegir cuándo enviar. Para un juego
  de práctica en Testnet es aceptable; para apuestas reales haría falta commit-reveal de ambos lados o un
  oráculo de aleatoriedad (VRF).
- **Consecuencia técnica (descubierta al probar en Testnet):** como la simulación y la ejecución obtienen
  números distintos, **las claves de storage que se tocan no pueden depender del azar**, porque el
  *footprint* se calcula en la simulación y la transacción falla si toca otra clave. Por eso:
  - el **código de sala** sale de un contador en instance storage pasado por una biyección
    (`code_from_number`), no del PRNG;
  - las **estadísticas y el ranking** no se escriben en la tirada que termina la partida, sino en
    `record_result(código)`, una llamada aparte, determinista, que cualquiera puede hacer **una vez**
    (el frontend muestra el botón *Guardar resultado*). Los duelos ganados se cuentan en la sala y se
    pasan al perfil ahí.
- Por la misma razón la CPU y los bytes escritos pueden variar entre simulación y ejecución (p. ej., el
  bot juega más turnos). El frontend **agrega margen de recursos** antes de firmar
  (`padResources` en [`stellar.ts`](frontend/src/lib/stellar.ts)); desde la CLI hay que usar
  `--instruction-leeway`.

---

## Estructura

```
contracts/tico-trail/src/
  lib.rs      funciones públicas del contrato
  types.rs    Room, Player, Duel, Board, Tile, PlayerStats, RankEntry, DataKey…
  errors.rs   errores numerados (#1…#27)
  storage.rs  acceso a storage y constantes de TTL
  board.rs    tablero por defecto (31 casillas)
  game.rs     dado, movimiento, casillas especiales, turnos, fin y ranking
  duel.rs     duelos (commit-reveal y dados) y plazos
  test.rs     54 pruebas
frontend/
  packages/tico_trail/  bindings TypeScript generados
  src/lib/stellar.ts    lecturas, envío con margen de recursos, commit-reveal
  src/lib/wallet.ts     Stellar Wallets Kit
  src/components/       tablero en canvas, lobby, partida, duelo
  scripts/smoke.ts      partida de práctica completa contra Testnet
```

### Funciones del contrato

| Función | Quién | Qué hace |
|---|---|---|
| `create_room(creator) -> código` | cualquiera | Crea sala en espera. |
| `join_room(código, player)` / `leave_room` | jugador | Entrar / salir antes de empezar (máx. 4). |
| `start_game(código, creator)` | creador | Inicia con 2-4 jugadores. |
| `create_practice(player) -> código` | cualquiera | Sala contra el bot, ya iniciada. |
| `roll(código, player) -> dado` | jugador de turno | Tira el dado. |
| `choose_rival(código, player, índice)` | jugador de turno | Tras sacar 6. |
| `auto_roll(código, caller)` | **cualquier jugador** | Tras vencer el plazo: tira por el ausente, escoge rival al azar o resuelve el duelo. |
| `commit_move` / `reveal_move` / `duel_roll` | duelistas | Fases del duelo. |
| `record_result(código)` | cualquiera, 1 vez | Pasa el resultado a perfiles y ranking. |
| `start_session(player, session)` | wallet del jugador | Registra la llave de sesión (~1 día). |
| `end_session(player)` / `get_session(player)` | jugador o llave / lectura | Termina / consulta la sesión. |
| `get_room`, `get_board`, `get_stats`, `get_ranking`, `get_config`, `hash_move` | lectura | |
| `set_board(admin, board)` / `extend_ttl()` | admin / cualquiera | Configuración. |

---

## Cómo correrlo

Requisitos: Rust (target `wasm32v1-none`), Stellar CLI, Node 20+.

### Contrato

```bash
cargo test                      # 54 pruebas
stellar contract build          # genera target/wasm32v1-none/release/tico_trail.wasm
```

Desplegar en Testnet (la llave queda solo en tu máquina, no se sube al repo):

```bash
stellar keys generate tico-admin --network testnet --fund
stellar contract deploy --wasm target/wasm32v1-none/release/tico_trail.wasm \
  --source-account tico-admin --network testnet --alias tico-trail -- --admin tico-admin
stellar contract bindings typescript --network testnet --contract-id <ID> \
  --output-dir frontend/packages/tico_trail --overwrite
```

Jugar desde la CLI:

```bash
stellar contract invoke --id tico-trail --source tico-admin --network testnet \
  --instruction-leeway 8000000 -- create_practice --player tico-admin
stellar contract invoke --id tico-trail --source tico-admin --network testnet \
  --instruction-leeway 8000000 -- roll --code ABCD --player tico-admin
stellar contract invoke --id tico-trail --network testnet --send=no -- get_room --code ABCD
```

### Frontend

```bash
cd frontend
npm install
npm run dev        # http://localhost:5173
npm run build
```

Prueba de humo contra Testnet con la misma capa que usa la interfaz: registra una llave de sesión con
**una** firma de la "wallet" y juega una práctica completa firmando solo con la llave:

```bash
cd frontend
SECRET=$(stellar keys show tico-admin) npx tsx --tsconfig tsconfig.app.json scripts/smoke.ts
```

Sin wallet también se puede **observar** una sala: `http://localhost:5173/#/sala/ABCD`.

### Despliegue del frontend en Vercel

Publicado en **[tico-trail-arcade.vercel.app](https://tico-trail-arcade.vercel.app/)**. Para desplegar otra copia:

1. En Vercel: *Add New → Project* e importar el repo `avwong/Tico-Trail`.
2. **Root Directory:** `frontend` (el `vercel.json` ya define Vite, `npm run build` y `dist`).
3. Variables de entorno opcionales: ver `frontend/.env.example`.

---

## Pruebas

`cargo test` corre 54 pruebas en [`test.rs`](contracts/tico-trail/src/test.rs): creación y unión de
salas (código de 4 letras, máximo 4, sin repetir, inicio solo por el creador), firma requerida, turnos,
`auto_roll` solo después del plazo y por cualquier jugador, cada casilla especial y que no se encadenen,
llegar o pasarse del tesoro, choques y retrocesos (nunca < 0, máximo 2 por casilla, sin duelo extra),
duelo por 6 con y sin elección de rival, piedra-papel-tijera (commit-reveal, empate, hash incorrecto,
no comprometerse / no revelar a tiempo), duelo de dados (empates, plazo), partidas completas de 4
jugadores y de práctica, ranking, `record_result` una sola vez, TTL de los tres tipos de storage y llaves
de sesión (firma la llave y no la wallet, sesión vencida vuelve a pedir la wallet, una llave ajena es
rechazada, la llave no puede registrar otra sesión, renovación con actividad).

## Limitaciones conocidas

- Aleatoriedad predecible por simulación (ver arriba).
- Las estadísticas se guardan con `record_result` después de la partida; si nadie lo llama antes de que
  la sala expire (12-24 h), esa partida no cuenta en el perfil.
- El plazo de 15 s se compara con el timestamp del ledger (~5 s por ledger), así que el momento exacto
  en que se puede forzar una tirada tiene unos segundos de margen.
- Cada acción requiere firmar en la wallet; con 4 jugadores el ritmo depende de cada uno.
- El polling cada 2,5 s consume llamadas al RPC público; para muchas salas convendría un indexador o
  eventos.
- Dos `create_room` en el mismo ledger leen el mismo contador: una de las dos falla y hay que reintentar.
