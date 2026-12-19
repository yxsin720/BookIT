import { useCallback, useEffect, useRef, useState } from 'react'
import { pedirEstado, pedirLogs, controlarServico } from '../services/estadoService'
import './EstadoSistema.css'

const INTERVALO_MS = 2000

// O que cada serviço faz
const PAPEL = {
  'frontend-1': 'Páginas do site (React)',
  'frontend-2': 'Páginas do site (React)',
  'api-1': 'API de reservas',
  'api-2': 'API de reservas',
  'ia-1': 'Recomenda as salas',
  'ia-2': 'Recomenda as salas',
  db: 'Base de dados principal',
  'db-replica': 'Réplica (passa a primária se a db cair)',
  redis: 'Limite de tentativas de login',
}

const ROTULO = {
  ok: 'Ativo',
  arrancar: 'A arrancar',
  falha: 'Com falhas',
  parado: 'Parado',
  inexistente: 'Não existe',
}

const ACAO_ROTULO = { parar: 'a parar', arrancar: 'a arrancar', reiniciar: 'a reiniciar' }

// Posição de cada caixa no mapa (largura 190, altura 70), num quadro de 1320 x 560
const LARGURA = 190
const ALTURA = 70
const POSICAO = {
  nginx: { x: 20, y: 245 },
  'frontend-1': { x: 290, y: 40 },
  'frontend-2': { x: 290, y: 130 },
  'nginx-api': { x: 290, y: 330 },
  'api-1': { x: 560, y: 240 },
  redis: { x: 560, y: 360 },
  'api-2': { x: 560, y: 480 },
  'ia-1': { x: 840, y: 120 },
  'ia-2': { x: 840, y: 220 },
  db: { x: 840, y: 340 },
  'db-replica': { x: 840, y: 460 },
  failover: { x: 1110, y: 400 },
}

// [de, para, tipo]: pedido, semUso (Redis), replicacao ou vigia
const LIGACOES = [
  ['nginx', 'frontend-1', 'pedido'],
  ['nginx', 'frontend-2', 'pedido'],
  ['nginx', 'nginx-api', 'pedido'],
  ['nginx-api', 'api-1', 'pedido'],
  ['nginx-api', 'api-2', 'pedido'],
  ['api-1', 'ia-1', 'pedido'],
  ['api-1', 'ia-2', 'pedido'],
  ['api-1', 'db', 'pedido'],
  ['api-2', 'ia-1', 'pedido'],
  ['api-2', 'ia-2', 'pedido'],
  ['api-2', 'db', 'pedido'],
  ['api-1', 'redis', 'semUso'],
  ['api-2', 'redis', 'semUso'],
  ['db', 'db-replica', 'replicacao'],
  ['failover', 'db', 'vigia'],
  ['failover', 'db-replica', 'vigia'],
]

const LEGENDA = [
  ['pedido', 'pedidos'],
  ['semUso', 'estado partilhado (Redis)'],
  ['replicacao', 'replicação'],
  ['vigia', 'vigia'],
]

// Traduz o que o Docker diz para uma das situações de ROTULO
function situacao(s) {
  if (!s) return 'inexistente'
  if (s.estado === 'inexistente') return 'inexistente'
  if (s.estado === 'running') {
    if (s.saude === 'unhealthy') return 'falha'
    if (s.saude === 'starting') return 'arrancar'
    return 'ok'
  }
  if (s.estado === 'restarting' || s.estado === 'created') return 'arrancar'
  return 'parado'
}

function formatarBytes(n) {
  if (n === null || n === undefined) return '—'
  if (n < 1024) return `${n} B`
  return `${(n / 1024).toFixed(1).replace('.', ',')} KB`
}

function Mapa({ situacoes, respondeu, replicaPromovida }) {
  // Linha entre duas caixas: na mesma coluna, de cima para baixo;
  // senão, da lateral de uma para a lateral da outra (curva suave).
  const caminho = (de, para) => {
    const a = POSICAO[de]
    const b = POSICAO[para]
    if (a.x === b.x) {
      const [cima, baixo] = a.y < b.y ? [a, b] : [b, a]
      const x = a.x + LARGURA / 2
      return `M${x},${cima.y + ALTURA} L${x},${baixo.y}`
    }
    const [esq, dir] = a.x < b.x ? [a, b] : [b, a]
    const x1 = esq.x + LARGURA
    const y1 = esq.y + ALTURA / 2
    const x2 = dir.x
    const y2 = dir.y + ALTURA / 2
    const meio = (x1 + x2) / 2
    return `M${x1},${y1} C${meio},${y1} ${meio},${y2} ${x2},${y2}`
  }

  // O que aparece por baixo do nome de cada caixa
  const legendaDe = nome => {
    const sit = situacoes[nome]
    if (nome === respondeu) return 'a responder agora'
    if (nome === 'failover') return 'promove a réplica'
    if (sit !== 'ok') return ROTULO[sit]
    if (nome === 'redis') return 'Ativo · limite de logins'
    if (nome === 'nginx') return 'Ativo · camada web'
    if (nome === 'nginx-api') return 'Ativo · balanceia as APIs'
    if (nome === 'db') return replicaPromovida ? 'Ativo · já não é a primária' : 'Ativo · primária'
    if (nome === 'db-replica') return replicaPromovida ? 'Promovida a primária' : 'Ativo · a copiar'
    return ROTULO[sit]
  }

  const primaria = replicaPromovida ? 'db-replica' : 'db'

  return (
    <>
      <div className="es-legenda">
        {LEGENDA.map(([tipo, texto]) => (
          <span key={tipo}>
            <svg width="28" height="8" aria-hidden="true">
              <line x1="0" y1="4" x2="28" y2="4" className={`es-linha ${tipo}`} />
            </svg>
            {texto}
          </span>
        ))}
        <span className="es-legenda-estados">
          <span><i className="es-ponto ok" /> Ativo</span>
          <span><i className="es-ponto arrancar" /> A arrancar</span>
          <span><i className="es-ponto parado" /> Parado</span>
        </span>
      </div>

      <div className="es-mapa-rolar">
        <svg className="es-mapa" viewBox="0 0 1320 560" role="img"
          aria-label="Mapa dos serviços do BookIT e do estado de cada um">
          {LIGACOES.map(([de, para, tipo]) => {
            const fixo = de === 'failover' || para === 'failover'
            const fora = !fixo && (situacoes[de] !== 'ok' || situacoes[para] !== 'ok')
            return (
              <path key={`${de}-${para}`} d={caminho(de, para)}
                className={`es-linha ${tipo}${fora ? ' fora' : ''}`} />
            )
          })}

          {Object.keys(POSICAO).map(nome => {
            const { x, y } = POSICAO[nome]
            const sit = nome === 'failover' ? 'vigia' : situacoes[nome]
            const extra = [
              nome === respondeu ? 'responde' : '',
              nome === primaria && sit === 'ok' ? 'primaria' : '',
              nome === 'redis' ? 'sem-uso' : '',
              nome === 'failover' ? 'vigia' : '',
            ].join(' ')
            return (
              <g key={nome} className={`es-no ${sit} ${extra}`}>
                <rect x={x} y={y} width={LARGURA} height={ALTURA} rx="10" />
                <text x={x + 16} y={y + 29} className="es-no-nome">
                  {nome === 'failover' ? 'vigia (failover)' : nome}
                </text>
                <text x={x + 16} y={y + 51} className="es-no-estado">● {legendaDe(nome)}</text>
              </g>
            )
          })}
        </svg>
      </div>
      <p className="es-mapa-nota">
        O nginx (camada web) reparte as páginas pelos dois frontends e passa os pedidos
        da API ao nginx-api, que os reparte pelas duas APIs.
        As duas APIs não falam uma com a outra: partilham o limite de logins pelo Redis
        e os dados pela base de dados. O vigia pergunta à db de 3 em 3 s; ao fim de 3 falhas
        seguidas promove a réplica.
      </p>
    </>
  )
}

export default function EstadoSistema() {
  const [dados, setDados] = useState(null)
  const [erro, setErro] = useState('')
  const [hora, setHora] = useState(null)
  const [latencia, setLatencia] = useState(null)
  const [ocupado, setOcupado] = useState({}) // { 'api-1': 'parar' } enquanto a ação decorre
  const [confirmar, setConfirmar] = useState(null) // { servico, acao }
  const [aviso, setAviso] = useState('')
  const [logsDe, setLogsDe] = useState(null) // serviço cujo registo está aberto
  const [logs, setLogs] = useState([])

  const emCurso = useRef(false)
  const logsRef = useRef(null)

  const carregarLogs = useCallback(async servico => {
    try {
      const r = await pedirLogs(servico)
      setLogs(r.linhas)
    } catch (e) {
      setLogs([`Não foi possível ler o registo: ${e.message}`])
    }
  }, [])

  const atualizar = useCallback(async () => {
    if (emCurso.current) return
    emCurso.current = true
    const inicio = performance.now()
    try {
      const d = await pedirEstado()
      setLatencia(Math.round(performance.now() - inicio))
      setDados(d)
      setHora(new Date())
      setErro('')
      if (logsRef.current) await carregarLogs(logsRef.current)
    } catch (e) {
      setErro(e.message)
    } finally {
      emCurso.current = false
    }
  }, [carregarLogs])

  useEffect(() => {
    atualizar()
    const id = setInterval(atualizar, INTERVALO_MS)
    return () => clearInterval(id)
  }, [atualizar])

  async function agir(servico, acao) {
    setConfirmar(null)
    setAviso('')
    setOcupado(o => ({ ...o, [servico]: acao }))
    try {
      await controlarServico(servico, acao)
    } catch (e) {
      setAviso(`${servico}: ${e.message}`)
    } finally {
      setOcupado(o => {
        const { [servico]: _, ...resto } = o
        return resto
      })
      await atualizar()
    }
  }

  function alternarLogs(servico) {
    if (logsDe === servico) {
      logsRef.current = null
      setLogsDe(null)
      return
    }
    logsRef.current = servico
    setLogsDe(servico)
    setLogs([])
    carregarLogs(servico)
  }

  const porNome = Object.fromEntries((dados?.servicos ?? []).map(s => [s.servico, s]))
  // Os dois Nginx não têm botões: se esta página recebeu resposta, os dois estão a funcionar
  const situacoes = { nginx: dados ? 'ok' : 'inexistente', 'nginx-api': dados ? 'ok' : 'inexistente' }
  for (const nome of Object.keys(PAPEL)) situacoes[nome] = situacao(porNome[nome])

  // Se a outra API já está parada, parar esta desliga a própria página
  const outraApi = nome => (nome === 'api-1' ? 'api-2' : 'api-1')
  const desligariaPagina = nome =>
    nome.startsWith('api-') && situacoes[outraApi(nome)] !== 'ok'

  const bd = dados?.base_de_dados

  return (
    <>
      <h1>Estado do sistema</h1>
      <p className="subtitulo">
        {hora
          ? `Atualizado às ${hora.toLocaleTimeString('pt-PT')} · a cada ${INTERVALO_MS / 1000} s · `
          : 'A verificar o sistema… '}
        {dados && <>este pedido foi tratado pela <strong>{dados.instancia}</strong> ({latencia} ms)</>}
      </p>

      {erro && <p className="es-banner erro">Sem resposta da API: {erro}. A tentar de novo…</p>}
      {dados && !dados.controlo_ok && (
        <p className="es-banner erro">
          O contentor controlo não responde. Não é possível ver nem controlar os contentores.
        </p>
      )}
      {aviso && <p className="es-banner erro">{aviso}</p>}

      {dados && (
        <>
          <div className="card es-mapa-card">
            <Mapa situacoes={situacoes} respondeu={dados.instancia}
              replicaPromovida={!!bd?.replica_promovida} />
          </div>

          <h2 className="es-titulo">Contentores</h2>
          <div className="es-grelha">
            {Object.keys(PAPEL).map(nome => {
              const sit = situacoes[nome]
              const a_correr = porNome[nome]?.estado === 'running'
              const em_acao = ocupado[nome]
              const a_confirmar = confirmar?.servico === nome ? confirmar.acao : null
              return (
                <article key={nome} className="card es-servico">
                  <div className="es-servico-topo">
                    <div>
                      <h3>{nome}</h3>
                      <p className="es-papel">{PAPEL[nome]}</p>
                    </div>
                    <span className={`es-pilula ${sit}`}>
                      {em_acao ? ACAO_ROTULO[em_acao] : ROTULO[sit]}
                    </span>
                  </div>
                  <p className="es-detalhe">{porNome[nome]?.detalhe || '—'}</p>

                  {a_confirmar ? (
                    <div className="es-confirmar">
                      <p>
                        {desligariaPagina(nome) && a_confirmar === 'parar'
                          ? 'Atenção: com as duas APIs paradas esta página deixa de funcionar. '
                          : ''}
                        {a_confirmar === 'parar' ? 'Parar' : 'Reiniciar'} {nome}?
                      </p>
                      <div className="acoes">
                        <button type="button" onClick={() => agir(nome, a_confirmar)}>Confirmar</button>
                        <button type="button" className="secundario" onClick={() => setConfirmar(null)}>
                          Cancelar
                        </button>
                      </div>
                    </div>
                  ) : (
                    <div className="acoes">
                      {a_correr
                        ? <button type="button" className="secundario" disabled={!!em_acao || !dados.controlo_ok}
                            onClick={() => setConfirmar({ servico: nome, acao: 'parar' })}>Parar</button>
                        : <button type="button" disabled={!!em_acao || !dados.controlo_ok}
                            onClick={() => agir(nome, 'arrancar')}>Arrancar</button>}
                      <button type="button" className="secundario" disabled={!!em_acao || !dados.controlo_ok}
                        onClick={() => setConfirmar({ servico: nome, acao: 'reiniciar' })}>Reiniciar</button>
                      <button type="button" className="secundario" disabled={!dados.controlo_ok}
                        onClick={() => alternarLogs(nome)}>
                        {logsDe === nome ? 'Fechar registo' : 'Ver registo'}
                      </button>
                    </div>
                  )}

                  {logsDe === nome && (
                    <pre className="es-logs">{logs.length ? logs.join('\n') : 'Sem linhas de registo.'}</pre>
                  )}
                </article>
              )
            })}
          </div>

          <h2 className="es-titulo">Base de dados e réplica</h2>
          <div className="card es-bd">
            <div>
              <span className={`es-pilula ${bd.principal ? 'ok' : 'parado'}`}>
                {bd.principal ? 'Responde' : 'Sem resposta'}
              </span>
              <p>Base de dados primária</p>
            </div>
            <div>
              <span className={`es-pilula ${bd.replica_ligada ? 'ok' : 'parado'}`}>
                {bd.replica_ligada ? 'A copiar' : 'Sem cópia'}
              </span>
              <p>Réplica a seguir o principal</p>
            </div>
            <div>
              <span className={`es-pilula ${bd.replica_responde ? 'ok' : 'parado'}`}>
                {!bd.replica_responde ? 'Sem resposta' : bd.replica_promovida ? 'Promovida a primária' : 'Réplica'}
              </span>
              <p>Papel da db-replica</p>
            </div>
            <div>
              <span className="es-numero">{formatarBytes(bd.atraso_bytes)}</span>
              <p>Atraso da réplica</p>
            </div>
          </div>

          <div className="card es-experimentar">
            <h2>Experimentar</h2>
            <ul>
              <li>Pára o <strong>frontend-1</strong> e atualiza a página (Ctrl+R). O site vem do frontend-2. Mesmo com os dois parados, esta página continua a funcionar, porque já está carregada no browser.</li>
              <li>Pára a <strong>api-1</strong> e carrega noutra página do site. Continua a funcionar pela api-2.</li>
              <li>Pára a <strong>ia-1</strong>: a API usa a ia-2. Pára as duas e as sugestões passam a ser a primeira sala livre.</li>
              <li>Pára a <strong>db</strong>: ao fim de cerca de 10 s o vigia promove a réplica e as reservas continuam. Quando arrancas a db, ela copia as reservas feitas durante a falha e volta a ser a primária.</li>
              <li>Não pares as duas APIs ao mesmo tempo, senão esta página deixa de funcionar.</li>
            </ul>
          </div>
        </>
      )}
    </>
  )
}