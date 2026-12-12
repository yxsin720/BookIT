import { useEffect, useState } from 'react'
import { useNavigate } from 'react-router-dom'
import { pedirRecursos } from '../services/recursosService'
import { maiuscula, NOMES_TIPO, nomeEdificio } from '../utils/recursos'

// O material (cabos, projetor portátil...) ainda não se reserva: fica escondido até haver requisição de material
const TIPOS_OCULTOS = ['equipamento']

const unicos = lista => [...new Set(lista)].filter(Boolean).sort()

// Uma fila de botões de filtro (só um fica escolhido)
function Filtro({ rotulo, opcoes, valor, aoEscolher }) {
  return (
    <div>
      <span className="campo-rotulo">{rotulo}</span>
      <div className="chips">
        {opcoes.map(o => (
          <button
            type="button"
            key={o.valor}
            className={valor === o.valor ? 'chip ativo' : 'chip'}
            aria-pressed={valor === o.valor}
            onClick={() => aoEscolher(o.valor)}
          >
            {o.nome}
          </button>
        ))}
      </div>
    </div>
  )
}

export default function Recursos() {
  const navigate = useNavigate()
  const [recursos, setRecursos] = useState(null)
  const [filtros, setFiltros] = useState({ tipo: '', edificio: '' })
  const [erro, setErro] = useState('')

  useEffect(() => {
    pedirRecursos()
      .then(lista => setRecursos(lista.filter(r => !TIPOS_OCULTOS.includes(r.tipo))))
      .catch(err => {
        setErro(err.message)
        setRecursos([])
      })
  }, [])

  const mudar = (campo, valor) => setFiltros(f => ({ ...f, [campo]: valor }))

  // Os filtros só mostram tipos e edifícios que existem
  const tipos = unicos((recursos ?? []).map(r => r.tipo))
  const FILTRO_TIPO = [
    { valor: '', nome: 'Todos' },
    ...tipos.map(t => ({ valor: t, nome: NOMES_TIPO[t] ?? maiuscula(t) })),
  ]
  const FILTRO_EDIFICIO = [
    { valor: '', nome: 'Todos' },
    ...unicos((recursos ?? []).map(r => r.edificio)).map(e => ({ valor: e, nome: nomeEdificio(e) })),
  ]

  const visiveis = recursos
    ? recursos.filter(
        r =>
          (filtros.tipo === '' || r.tipo === filtros.tipo) &&
          (filtros.edificio === '' || r.edificio === filtros.edificio)
      )
    : null

  return (
    <>
      <h1>Salas</h1>
      <p className="subtitulo">Todas as salas que pode reservar e o que cada uma tem.</p>

      <div className="filtros">
        {/* Só vale a pena filtrar por tipo quando há mais do que um */}
        {tipos.length > 1 && (
          <Filtro rotulo="Tipo" opcoes={FILTRO_TIPO} valor={filtros.tipo} aoEscolher={v => mudar('tipo', v)} />
        )}
        <Filtro
          rotulo="Edifício"
          opcoes={FILTRO_EDIFICIO}
          valor={filtros.edificio}
          aoEscolher={v => mudar('edificio', v)}
        />
      </div>

      {erro && <p role="alert">{erro}</p>}

      {visiveis === null ? (
        <p>A carregar salas…</p>
      ) : visiveis.length === 0 ? (
        <p>Nenhuma sala com estes filtros.</p>
      ) : (
        <div className="recursos-grelha">
          {visiveis.map(r => {
            const disponivel = r.estado === 'disponivel'
            return (
              <article key={r.id} className={`espaco recurso ${disponivel ? '' : 'indisponivel'}`}>
                <div className="espaco-corpo">
                  <b>{r.nome}</b>
                  <span className="recurso-meta">
                    {nomeEdificio(r.edificio)} · até {r.capacidade} pessoas
                  </span>
                  {r.equipamentos.length > 0 && (
                    <div className="etiquetas">
                      {r.equipamentos.map(e => (
                        <i key={e}>{maiuscula(e)}</i>
                      ))}
                    </div>
                  )}
                </div>

                <div className="recurso-rodape">
                  {disponivel ? (
                    <button type="button" onClick={() => navigate('/nova-reserva', { state: { tipo: r.tipo } })}>
                      Reservar
                    </button>
                  ) : (
                    <span className="estado em-baixo">Indisponível</span>
                  )}

                  <button
                    type="button"
                    className="link-pequeno"
                    onClick={() => navigate('/problemas', { state: { recurso_id: r.id } })}
                  >
                    Relatar problema
                  </button>
                </div>
              </article>
            )
          })}
        </div>
      )}
    </>
  )
}