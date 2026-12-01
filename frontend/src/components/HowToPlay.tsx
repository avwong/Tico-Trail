// "Cómo se juega": instrucciones paso a paso, en el orden en que pasan las cosas.
export default function HowToPlay() {
  return (
    <section className="panel rules">
      <h2>Cómo se juega</h2>
      <ol className="steps">
        <li>
          <b>Conecta tu wallet.</b> Usa Freighter/Varial (u otra wallet de Stellar) puesta en la red
          <b> Testnet</b>, no en Mainnet. Tu cuenta necesita XLM de prueba: son gratis y si no tienes, la
          página te ofrece un botón para conseguirlos. En tu primera jugada la wallet te pide{' '}
          <b>una sola firma</b> para activar tu sesión de juego; después juegas sin más ventanas.
        </li>
        <li>
          <b>Escoge cómo jugar.</b>
          <ul>
            <li><b>Crear sala:</b> recibes un código de 4 letras para compartir con tus amigos.</li>
            <li><b>Unirse:</b> escribe el código que te pasaron y entra a esa sala.</li>
            <li><b>Práctica:</b> juegas solo contra el Mono Congo, un rival que mueve el propio contrato.</li>
          </ul>
        </li>
        <li>
          <b>Empieza la partida.</b> Quien creó la sala presiona "Iniciar" cuando hay entre 2 y 4
          jugadores. Todos empiezan en la salida (casilla 0).
        </li>
        <li>
          <b>Tira el dado en tu turno.</b> Tienes <b>15 segundos</b>. Si sacas de 1 a 5, avanzas esa
          cantidad de casillas. Si no tiras a tiempo, cualquier otro jugador puede pedir una tirada
          automática por ti, así nadie se queda esperando para siempre.
        </li>
        <li>
          <b>¿Sacaste 6? ¡Duelo!</b> No avanzas: escoges a qué rival retar.
        </li>
        <li>
          <b>Cuidado con las casillas llenas.</b> En cada casilla caben máximo 2 jugadores. Si caes donde ya
          hay alguien, se pelean en un duelo: quien gana se queda y quien pierde retrocede.
        </li>
        <li>
          <b>Así se gana un duelo.</b> El juego escoge al azar uno de estos dos:
          <ul>
            <li>
              <b>Piedra, papel o tijera:</b> primero cada uno elige su jugada en secreto (se guarda
              escondida); cuando los dos eligieron, cada uno la revela. Así nadie puede hacer trampa
              viendo la jugada del otro. Si empatan, se repite.
            </li>
            <li><b>Dados:</b> cada uno tira un dado y gana el número más alto. Si empatan, se repite.</li>
          </ul>
          Quien pierde retrocede <b>5 casillas</b> si el duelo fue por sacar 6, o <b>3 casillas</b> si fue
          por chocar. Nadie baja de la salida.
        </li>
        <li>
          <b>Aprovecha (o sufre) las casillas especiales.</b> Solo cuenta la casilla donde caes con el dado:
          <ul>
            <li>🐸 Rana de ojos rojos: tiras otra vez.</li>
            <li>🌩️ Tormenta: pierdes tu próximo turno.</li>
            <li>🌊 Ola: retrocedes 2.</li>
            <li>🚇 Túnel Zurquí: atajo, avanzas 2.</li>
            <li>🌋 Volcán: vuelves al inicio de la montaña (casilla 16).</li>
            <li>⬆️ / ⬇️ Flechas: avanzas o retrocedes las casillas que indican.</li>
          </ul>
        </li>
        <li>
          <b>Llega al tesoro.</b> Gana quien llegue primero a la casilla 30 (si el dado te pasa, igual
          cuenta). Al final, presiona "Guardar resultado" para que la partida se sume a tu perfil y al
          ranking.
        </li>
      </ol>
    </section>
  )
}
