import { useCallback, useEffect, useRef, useState } from 'react'
import { pedirEstado, pedirLogs, controlarServico } from '../services/estadoService'
import './EstadoSistema.css'

const INTERVALO_MS = 2000

// O que cada serviço faz
const PAPEL = {
  'api-1': 'API de reservas',
  'api-2': 'API de reservas',
  'ia-1': 'Recomenda as salas',
  'ia-2': 'Recomenda as salas',
  db: 'Base de dados principal',
  'db-replica': 'Réplica (só leitura)',
  redis: 'Cache (ainda sem uso)',
}

const ROTULO = {
  ok: 'Ativo',
  arrancar: 'A arrancar',
  falha: 'Com falhas',
  parado: 'Parado',
  inexistente: 'Não existe',
}

const ACAO_ROTULO = { parar: 'a parar', arrancar: 'a arrancar', reiniciar: 'a reiniciar' }

// Posição de cada caixa no mapa (largura 150, altura 56)
const LARGURA = 150
const ALTURA = 56
const POSICAO = {
  nginx: { x: 20, y: 152 },
  'api-1': { x: 230, y: 60 },
  'api-2': { x: 230, y: 190 },
  redis: { x: 230, y: 310 },
  'ia-1': { x: 480, y: 10 },
  'ia-2': { x: 480, y: 90 },
  db: { x: 480, y: 200 },
  'db-replica': { x: 480, y: 310 },
}

const LIGACOES = [
  ['nginx', 'api-1'],
  ['nginx', 'api-2'],
  ['api-1', 'ia-1'],
  ['api-1', 'ia-2'],
  ['api-2', 'ia-1'],
  ['api-2', 'ia-2'],
  ['api-1', 'db'],
  ['api-2', 'db'],
  ['db', 'db-replica'],
  ['api-2', 'redis'],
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

function Mapa({ situacoes, respondeu }) {
  const ponto = (nome, lado) => {
    const p = POSICAO[nome]
    return lado === 'dir' ? [p.x + LARGURA, p.y + ALTURA / 2] : [p.x, p.y + ALTURA / 2]
  }

  const caminho = (de, para) => {
    const a = POSICAO[de]
    const b = POSICAO[para]
    // na mesma coluna: linha reta de cima para baixo
    if (a.x === b.x) {
      const x = a.x + LARGURA / 2
      return `M${x},${a.y + ALTURA} L${x},${b.y}`
    }
    const [x1, y1] = ponto(de, 'dir')
    const [x2, y2] = ponto(para, 'esq')
    const meio = (x1 + x2) / 2
    return `M${x1},${y1} C${meio},${y1} ${meio},${y2} ${x2},${y2}`
  }

  return (
    <svg className="es-mapa" viewBox="0 0 650 376" role="img"
      aria-label="Mapa dos serviços do BookIT e do estado de cada um">
      {LIGACOES.map(([de, para]) => {
        const fora = situacoes[de] !== 'ok' || situacoes[para] !== 'ok'
        const tracejada = para === 'redis'
        return (
          <path key={`${de}-${para}`} d={caminho(de, para)}
            className={`es-linha${fora ? ' fora' : ''}${tracejada ? ' tracejada' : ''}`} />
        )
      })}

      {Object.keys(POSICAO).map(nome => {
        const { x, y } = POSICAO[nome]
        const sit = situacoes[nome]
        return (
          <g key={nome} className={`es-no ${sit}`}>
            <rect x={x} y={y} width={LARGURA} height={ALTURA} rx="10" />
            <text x={x + LARGURA / 2} y={y + 24} className="es-no-nome">{nome}</text>
            <text x={x + LARGURA / 2} y={y + 42} className="es-no-estado">
              {nome === respondeu ? 'a responder a este pedido' : ROTULO[sit]}
            </text>
          </g>
        )
      })}
    </svg>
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
  const situacoes = { nginx: dados ? 'ok' : 'inexistente' }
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
            <Mapa situacoes={situacoes} respondeu={dados.instancia} />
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
              <p>Base de dados principal</p>
            </div>
            <div>
              <span className={`es-pilula ${bd.replica_ligada ? 'ok' : 'parado'}`}>
                {bd.replica_ligada ? 'A copiar' : 'Sem cópia'}
              </span>
              <p>Réplica a seguir o principal</p>
            </div>
            <div>
              <span className={`es-pilula ${bd.replica_responde ? 'ok' : 'parado'}`}>
                {bd.replica_responde ? 'Responde' : 'Sem resposta'}
              </span>
              <p>Réplica a responder a leituras</p>
            </div>
            <div>
              <span className="es-numero">{formatarBytes(bd.atraso_bytes)}</span>
              <p>Atraso da réplica</p>
            </div>
          </div>

          <div className="card es-experimentar">
            <h2>Experimentar</h2>
            <ul>
              <li>Pára a <strong>api-1</strong> e carrega noutra página do site. Continua a funcionar pela api-2.</li>
              <li>Pára a <strong>ia-1</strong>: a API usa a ia-2. Pára as duas e as sugestões passam a ser a primeira sala livre.</li>
              <li>Pára a <strong>db</strong>: o site responde «Base de dados indisponível». Arranca-a e volta ao normal.</li>
              <li>Não pares as duas APIs ao mesmo tempo, senão esta página deixa de funcionar.</li>
            </ul>
          </div>
        </>
      )}
    </>
  )
}