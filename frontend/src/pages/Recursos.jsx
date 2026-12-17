import { useEffect, useState } from 'react'
import { useNavigate } from 'react-router-dom'
import { pedirRecursos } from '../services/recursosService'
import { FOTOS, maiuscula, NOMES_TIPO, nomeEdificio } from '../utils/recursos'

const unicos = lista => [...new Set(lista)].filter(Boolean).sort()

// Ícone de ficha, para o material e para salas ainda sem fotografia
function IconeMaterial() {
  return (
    <div className="recurso-foto sem-foto" aria-hidden="true">
      <svg width="56" height="56" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.6"
        strokeLinecap="round" strokeLinejoin="round">
        <path d="M9 2v5M15 2v5" />
        <path d="M6 7h12v4a6 6 0 0 1-12 0z" />
        <path d="M12 17v5" />
      </svg>
    </div>
  )
}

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
      .then(setRecursos)
      .catch(err => {
        setErro(err.message)
        setRecursos([])
      })
  }, [])

  const mudar = (campo, valor) => setFiltros(f => ({ ...f, [campo]: valor }))

  // Os filtros só mostram tipos e edifícios que existem
  const FILTRO_TIPO = [
    { valor: '', nome: 'Todos' },
    ...unicos((recursos ?? []).map(r => r.tipo)).map(t => ({ valor: t, nome: NOMES_TIPO[t] ?? maiuscula(t) })),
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
      <h1>Recursos</h1>
      <p className="subtitulo">Salas e material da universidade.</p>

      <div className="filtros">
        <Filtro rotulo="Tipo" opcoes={FILTRO_TIPO} valor={filtros.tipo} aoEscolher={v => mudar('tipo', v)} />
        <Filtro
          rotulo="Edifício"
          opcoes={FILTRO_EDIFICIO}
          valor={filtros.edificio}
          aoEscolher={v => mudar('edificio', v)}
        />
      </div>

      {erro && <p role="alert">{erro}</p>}

      {visiveis === null ? (
        <p>A carregar recursos…</p>
      ) : visiveis.length === 0 ? (
        <p>Nenhum recurso com estes filtros.</p>
      ) : (
        <div className="recursos-grelha">
          {visiveis.map(r => {
            const disponivel = r.estado === 'disponivel'
            const material = r.tipo === 'equipamento'
            return (
              <article key={r.id} className={`espaco recurso ${disponivel ? '' : 'indisponivel'}`}>
                {FOTOS[r.nome] ? (
                  <img className="recurso-foto" src={FOTOS[r.nome]} alt={`Fotografia da ${r.nome}`} loading="lazy" />
                ) : (
                  <IconeMaterial />
                )}
                <div className="espaco-corpo">
                  <b>{r.nome}</b>
                  <span className="recurso-meta">
                    {NOMES_TIPO[r.tipo] ?? r.tipo} · {nomeEdificio(r.edificio)}
                    {!material && ` · até ${r.capacidade} pessoas`}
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
                  {!disponivel ? (
                    <span className="estado em-baixo">Indisponível</span>
                  ) : material ? (
                    <span className="recurso-meta">Reserva de material em breve</span>
                  ) : (
                    <button type="button" onClick={() => navigate('/nova-reserva', { state: { tipo: r.tipo } })}>
                      Reservar
                    </button>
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