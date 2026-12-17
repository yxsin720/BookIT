import { useEffect, useState } from 'react'
import { Link, useLocation } from 'react-router-dom'
import { pedirPainel } from '../services/painelService'
import { pedirRecursos, marcarIndisponivel, reatribuir } from '../services/recursosService'
import { pedirTodosProblemas } from '../services/problemasService'
import { formatarData, formatarHora, formatarIntervalo } from '../utils/datas'
import { nomeEdificio } from '../utils/recursos'
import TabelaReservas from '../components/TabelaReservas.jsx'

const hoje = () => new Date().toLocaleDateString('sv-SE') // AAAA-MM-DD na hora local

const FORMULARIO_INICIAL = { data: hoje(), inicio: '08:00', fim: '22:00', motivo: '' }

export default function PainelGestor() {
  const location = useLocation()
  const [painel, setPainel] = useState(null)
  const [recursos, setRecursos] = useState(null)
  const [problemasAbertos, setProblemasAbertos] = useState(null)
  const [erro, setErro] = useState('')
  // Separador aberto: "recursos" (o painel de sempre) ou "reservas" (a tabela de todas as reservas)
  const [separador, setSeparador] = useState('recursos')

  // Formulário "Marcar indisponível": aberto para uma sala de cada vez
  const [aMarcar, setAMarcar] = useState(location.state?.recurso_id ?? null)
  const [formulario, setFormulario] = useState(FORMULARIO_INICIAL)
  const [ocupado, setOcupado] = useState(false)
  const [resultado, setResultado] = useState(null)

  const carregar = () =>
    Promise.all([
      pedirPainel(),
      pedirRecursos(),
      // se a lista de problemas falhar, o resto do painel continua a aparecer
      pedirTodosProblemas('aberto').catch(() => null),
    ])
      .then(([p, r, problemas]) => {
        setPainel(p)
        setRecursos(r)
        setProblemasAbertos(problemas ? problemas.length : null)
      })
      .catch(e => setErro(e.message))

  useEffect(() => {
    carregar()
  }, [])

  const mudar = (campo, valor) => setFormulario(f => ({ ...f, [campo]: valor }))

  const abrir = id => {
    setAMarcar(id)
    setFormulario(FORMULARIO_INICIAL)
    setErro('')
  }

  // 1. A API grava a indisponibilidade. 2. A API pede à IA salas novas para as reservas afetadas.
  const confirmar = async recurso => {
    setOcupado(true)
    setErro('')
    try {
      const indisponibilidade = await marcarIndisponivel(recurso.id, {
        inicio: `${formulario.data}T${formulario.inicio}:00`,
        fim: `${formulario.data}T${formulario.fim}:00`,
        motivo: formulario.motivo,
      })
      const mudancas = await reatribuir(indisponibilidade.id)
      setResultado({ sala: recurso.nome, afetadas: indisponibilidade.afetadas.length, ...mudancas })
      setAMarcar(null)
      await carregar()
    } catch (e) {
      setErro(e.message)
    } finally {
      setOcupado(false)
    }
  }

  // Indisponibilidade que ainda não acabou para esta sala (a decorrer ou marcada)
  const indisponivelDe = id => painel?.indisponiveis.find(i => i.recurso_id === id)

  return (
    <>
      <h1>Painel do gestor</h1>
      <p className="subtitulo">Estado dos recursos e das reservas, num só sítio.</p>

      <div className="abas">
        <button
          type="button"
          className={separador === 'recursos' ? 'aba ativa' : 'aba'}
          aria-pressed={separador === 'recursos'}
          onClick={() => setSeparador('recursos')}
        >
          Recursos
        </button>
        <button
          type="button"
          className={separador === 'reservas' ? 'aba ativa' : 'aba'}
          aria-pressed={separador === 'reservas'}
          onClick={() => setSeparador('reservas')}
        >
          Todas as reservas
        </button>
      </div>

      {separador === 'reservas' && <TabelaReservas />}

      {separador === 'recursos' && erro && <p role="alert">{erro}</p>}

      {separador !== 'recursos' ? null : painel === null || recursos === null ? (
        !erro && <p>A carregar painel…</p>
      ) : (
        <>
          {/* Números principais */}
          <div className="indicadores">
            <div className="card">
              <span>Reservas ativas</span>
              <strong>{painel.indicadores.reservas_ativas}</strong>
            </div>
            <div className={`card ${painel.indicadores.recursos_indisponiveis > 0 ? 'alerta' : ''}`}>
              <span>Indisponíveis agora</span>
              <strong>{painel.indicadores.recursos_indisponiveis}</strong>
            </div>
            <div className="card">
              <span>Reservas mudadas pela IA</span>
              <strong>{painel.indicadores.reatribuicoes}</strong>
            </div>
            <div className={`card ${problemasAbertos > 0 ? 'alerta' : ''}`}>
              <span>Problemas abertos</span>
              <strong>{problemasAbertos ?? '–'}</strong>
              <Link to="/problemas" className="indicador-link">Ver problemas →</Link>
            </div>
          </div>

          {/* Resultado da última marcação */}
          {resultado && (
            <div className="card aviso-reatribuida" role="status">
              <b>{resultado.sala} marcada como indisponível.</b>{' '}
              {resultado.afetadas === 0
                ? 'Não havia reservas nesse período.'
                : `${resultado.reatribuidas.length} reserva(s) mudada(s) de sala pela IA` +
                  (resultado.sem_alternativa.length > 0
                    ? `, ${resultado.sem_alternativa.length} sem alternativa (canceladas).`
                    : '.')}
              {resultado.reatribuidas.map(r => (
                <small key={r.reserva_id} style={{ display: 'block' }}>
                  {formatarIntervalo(r.inicio, r.fim)}: {resultado.sala} → {r.recurso_nome}
                </small>
              ))}
            </div>
          )}

          {/* Recursos */}
          <h2>Recursos</h2>

          <div className="lista-painel">
            {recursos.map(r => {
              const indisponivel = indisponivelDe(r.id)
              const estado = !r.ativo
                ? { classe: 'em-baixo', texto: 'Desativado' }
                : indisponivel?.agora
                  ? { classe: 'em-baixo', texto: 'Indisponível agora' }
                  : indisponivel
                    ? { classe: 'reatribuida', texto: `Indisponível ${formatarIntervalo(indisponivel.inicio, indisponivel.fim)}` }
                    : { classe: 'ativo', texto: 'Disponível' }

              return (
                <div key={r.id} className="painel-linha">
                  <div className="painel-nome">
                    <b>{r.nome}</b>
                    <small>{nomeEdificio(r.edificio)}</small>
                  </div>

                  <span className={`estado ${estado.classe}`}>{estado.texto}</span>

                  {r.ativo && aMarcar !== r.id && (
                    <button type="button" className="secundario" onClick={() => abrir(r.id)}>
                      Marcar indisponível
                    </button>
                  )}

                  {aMarcar === r.id && (
                    <form
                      className="painel-formulario"
                      onSubmit={e => {
                        e.preventDefault()
                        confirmar(r)
                      }}
                    >
                      <label>
                        Dia
                        <input type="date" required value={formulario.data} onChange={e => mudar('data', e.target.value)} />
                      </label>
                      <label>
                        Das
                        <input type="time" required value={formulario.inicio} onChange={e => mudar('inicio', e.target.value)} />
                      </label>
                      <label>
                        Às
                        <input type="time" required value={formulario.fim} onChange={e => mudar('fim', e.target.value)} />
                      </label>
                      <label>
                        Motivo
                        <input
                          type="text"
                          placeholder="Ex.: projetor avariado"
                          value={formulario.motivo}
                          onChange={e => mudar('motivo', e.target.value)}
                        />
                      </label>
                      <button type="submit" disabled={ocupado}>
                        {ocupado ? 'A pedir salas à IA…' : 'Confirmar e reatribuir'}
                      </button>
                      <button type="button" className="secundario" onClick={() => setAMarcar(null)}>
                        Cancelar
                      </button>
                    </form>
                  )}
                </div>
              )
            })}
          </div>

          {/* Reservas que mudaram de sala */}
          <h2>Reatribuídas recentemente</h2>

          {painel.reatribuicoes.length === 0 ? (
            <p>Ainda não houve reatribuições.</p>
          ) : (
            painel.reatribuicoes.map(r => (
              <div key={r.id} className="card hist-item">
                <div>
                  <b>{r.utilizador}</b> · {r.de} → {r.para ?? 'sem sala livre (cancelada)'}
                  <small>
                    {formatarData(r.inicio)}, das {formatarHora(r.inicio)} às {formatarHora(r.fim)}
                  </small>
                </div>
                <span className="estado reatribuida">{r.motivo || 'Recurso indisponível'}</span>
              </div>
            ))
          )}
        </>
      )}
    </>
  )
}