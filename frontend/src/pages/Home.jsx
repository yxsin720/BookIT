import { Link } from 'react-router-dom'
import { useAuth } from '../context/AuthContext.jsx'

const PASSOS = [
  { titulo: 'Diga o que precisa', texto: 'Número de pessoas, duração, datas, período do dia e equipamento.' },
  { titulo: 'Veja as melhores opções', texto: 'O BookIT procura as salas livres e mostra as cinco que melhor servem, com o porquê de cada uma.' },
  { titulo: 'Reserve num clique', texto: 'Escolha uma opção. Pode ver e cancelar as suas reservas em As minhas reservas.' },
]

const REGRAS = [
  'Cabem todas as pessoas',
  'Tem o equipamento pedido',
  'Está aberta a essa hora (8h às 22h)',
  'Não choca com outra reserva',
  'Não está indisponível por avaria',
]

const PERFIS = [
  {
    nome: 'Estudantes e docentes',
    itens: ['Pedir sugestões e reservar', 'Ver e cancelar as suas reservas', 'Relatar um problema numa sala'],
  },
  {
    nome: 'Gestores de espaços',
    itens: ['Marcar uma sala como indisponível', 'Mudar as reservas afetadas para outra sala', 'Acompanhar os problemas relatados'],
  },
  {
    nome: 'Administradores',
    itens: ['Gerir utilizadores e perfis', 'Ver o estado do sistema', 'Tudo o que o gestor pode fazer'],
  },
]

const PERGUNTAS = [
  {
    pergunta: 'Porque é que uma sala aparece primeiro do que outra?',
    resposta: 'Todas as opções cumprem as regras. A primeira é a que melhor respeita o que pediu: o período do dia, o edifício e o tamanho da sala. Cada opção mostra os motivos.',
  },
  {
    pergunta: 'E se duas pessoas pedirem a mesma sala à mesma hora?',
    resposta: 'Só uma fica com a reserva. A outra recebe um aviso e pode pedir novas opções.',
  },
  {
    pergunta: 'O que acontece se a minha sala avariar?',
    resposta: 'O gestor marca a sala como indisponível e o BookIT procura outra sala à mesma hora. A reserva aparece como mudada de sala em As minhas reservas.',
  },
  {
    pergunta: 'Posso reservar material, como projetores ou colunas?',
    resposta: 'Para já só salas. A requisição de material está a ser preparada.',
  },
]

export default function Home() {
  const { utilizador } = useAuth()
  const destino = utilizador ? '/nova-reserva' : '/login'

  return (
    <div className="home">
      <header className="home-topo">
        <Link className="logo" to="/">
          Book<span>IT</span>
        </Link>

        <nav className="home-menu">
          <a href="#como-funciona">Como funciona</a>
          <a href="#para-quem">Para quem</a>
          <a href="#perguntas">Perguntas</a>
        </nav>

        <div className="acoes">
          {utilizador ? (
            <Link className="botao" to="/nova-reserva">Ir para a aplicação</Link>
          ) : (
            <>
              <Link className="botao secundario" to="/login">Entrar</Link>
              <Link className="botao" to="/registo">Criar conta</Link>
            </>
          )}
        </div>
      </header>

      <main>
        {/* 1. Abertura: o que é e o que se ganha */}
        <section className="hero">
          <div className="hero-texto">
            <p className="sobretitulo">Reservas de salas da universidade</p>
            <h1>
              Diga o que precisa.
              <br />
              <span>Nós encontramos a sala.</span>
            </h1>
            <p className="hero-sub">
              Em vez de procurar numa grelha, indique quantas pessoas são, quando e com que
              equipamento. O BookIT mostra-lhe as salas livres que melhor servem.
            </p>
            <div className="acoes">
              <Link className="botao vermelho" to={destino}>Fazer uma reserva</Link>
              <a className="botao secundario" href="#como-funciona">Ver como funciona</a>
            </div>
          </div>

          {/* Exemplo do resultado, para se perceber logo o que o BookIT faz */}
          <aside className="exemplo" aria-label="Exemplo de resultado">
            <p className="exemplo-titulo">Exemplo de resultado</p>
            <p className="exemplo-pedido">6 pessoas · 2 horas · à tarde · projetor</p>
            <div className="exemplo-opcao">
              <div>
                <b>Sala 220</b>
                <small>Quarta, 14:00–16:00</small>
              </div>
              <strong>80</strong>
            </div>
            <ul className="exemplo-motivos">
              <li>Dentro do período pedido</li>
              <li>Tem projetor</li>
              <li>Poucos lugares vazios</li>
            </ul>
            <div className="exemplo-opcao fraca">
              <div>
                <b>Sala 250</b>
                <small>Quinta, 14:00–16:00</small>
              </div>
              <strong>56</strong>
            </div>
          </aside>
        </section>

        {/* 2. Como funciona */}
        <section className="home-secao" id="como-funciona">
          <h2>Como funciona</h2>
          <ol className="passos">
            {PASSOS.map(p => (
              <li key={p.titulo}>
                <b>{p.titulo}</b>
                <span>{p.texto}</span>
              </li>
            ))}
          </ol>
        </section>

        {/* 3. O que o sistema verifica sozinho */}
        <section className="home-secao duas-colunas">
          <div>
            <h2>As regras ficam por nossa conta</h2>
            <p className="home-texto">
              Antes de lhe mostrar uma sala, o BookIT confirma tudo isto. Se duas pessoas
              tentarem a mesma sala à mesma hora, só uma fica com a reserva.
            </p>
          </div>
          <ul className="regras">
            {REGRAS.map(r => (
              <li key={r}>{r}</li>
            ))}
          </ul>
        </section>

        {/* 4. Para quem */}
        <section className="home-secao" id="para-quem">
          <h2>Para quem é</h2>
          <div className="perfis">
            {PERFIS.map(p => (
              <article key={p.nome} className="perfil">
                <h3>{p.nome}</h3>
                <ul>
                  {p.itens.map(i => (
                    <li key={i}>{i}</li>
                  ))}
                </ul>
              </article>
            ))}
          </div>
        </section>

        {/* 5. Perguntas frequentes */}
        <section className="home-secao" id="perguntas">
          <h2>Perguntas frequentes</h2>
          <div className="perguntas">
            {PERGUNTAS.map(p => (
              <details key={p.pergunta}>
                <summary>{p.pergunta}</summary>
                <p>{p.resposta}</p>
              </details>
            ))}
          </div>
        </section>

        {/* 6. Chamada final */}
        <section className="home-final">
          <h2>Precisa de uma sala esta semana?</h2>
          <Link className="botao vermelho" to={destino}>Fazer uma reserva</Link>
        </section>
      </main>
    </div>
  )
}