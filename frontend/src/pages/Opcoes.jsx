import { useEffect, useState } from 'react'
import { Link, Navigate, useLocation, useNavigate } from 'react-router-dom'
import { pedirOpcoes } from '../services/opcoesService'
import { criarReserva } from '../services/reservasService'
import { formatarHora } from '../utils/datas'
import { FOTOS, maiuscula } from '../utils/recursos'

function resumirPedido(p) {
  const partes = [
    `${p.n_pessoas} ${p.n_pessoas === 1 ? 'pessoa' : 'pessoas'}`,
    `${p.duracao_min / 60} ${p.duracao_min === 60 ? 'hora' : 'horas'}`,
  ]
  if (p.equipamentos.length > 0) partes.push(p.equipamentos.join(', ').toLowerCase())
  return partes.join(' · ')
}

// "quarta" e "16/12" para a coluna do dia
const diaSemana = iso => new Date(iso).toLocaleDateString('pt-PT', { weekday: 'short' }).replace('.', '')
const diaMes = iso => new Date(iso).toLocaleDateString('pt-PT', { day: 'numeric', month: 'short' }).replace('.', '')

export default function Opcoes() {
  const { state } = useLocation()
  const navigate = useNavigate()
  const pedido = state?.pedido

  const [resultado, setResultado] = useState(null)
  const [aReservar, setAReservar] = useState(false)
  const [erro, setErro] = useState('')
  const [aviso, setAviso] = useState('') // a sala escolhida foi reservada por outra pessoa

  const procurar = () =>
    pedirOpcoes(pedido)
      .then(setResultado)
      .catch(err => {
        setErro(err.message)
        setResultado({ opcoes: [], tempo_ms: 0, origem: null })
      })

  useEffect(() => {
    if (pedido) procurar()
  }, [pedido])

  // quem abre /opcoes sem passar pelo formulário volta à Nova reserva
  if (!pedido) return <Navigate to="/nova-reserva" replace />

  const reservar = async opcao => {
    setAReservar(true)
    setErro('')
    setAviso('')
    try {
      await criarReserva(opcao, pedido, resultado.origem ?? 'ia')
      navigate('/minhas-reservas')
    } catch (err) {
      if (err.estado === 409) {
        // Outra pessoa reservou esta sala entretanto: pede de novo as salas que continuam livres
        setAviso(`${opcao.nome} acabou de ser reservada por outra pessoa. Atualizámos a lista.`)
        setResultado(null)
        await procurar()
      } else {
        setErro(err.message)
      }
    } finally {
      setAReservar(false)
    }
  }

  return (
    <>
      <Link to="/nova-reserva" className="voltar">← Alterar pedido</Link>
      <h1>Salas disponíveis</h1>

      {resultado === null ? (
        <p className="subtitulo">A procurar salas…</p>
      ) : (
        <>
          <p className="subtitulo">
            {resumirPedido(pedido)} · ordenadas da mais adequada para a menos adequada
          </p>

          {/* A IA não respondeu: a API mostrou as primeiras salas livres */}
          {resultado.origem === 'primeiro_livre' && (
            <p className="aviso-reatribuida" role="status">
              Não foi possível ordenar pelas suas preferências. Estas são as primeiras salas livres.
            </p>
          )}

          {aviso && (
            <p className="aviso-reatribuida" role="status">
              {aviso}
            </p>
          )}

          {erro && <p role="alert">{erro}</p>}

          {!erro && resultado.opcoes.length === 0 && (
            <p>Não há salas livres para este pedido. Experimente outras datas ou menos requisitos.</p>
          )}

          {resultado.opcoes.length > 0 && (
            <ol className="lista-opcoes com-fotos">
              {resultado.opcoes.map((o, i) => (
                <li key={`${o.recurso_id}-${o.inicio}`} className={i === 0 ? 'primeira' : ''}>
                  <div className="op-quando">
                    <span>{diaSemana(o.inicio)}</span>
                    <b>{diaMes(o.inicio)}</b>
                    <span>{formatarHora(o.inicio)}–{formatarHora(o.fim)}</span>
                  </div>

                  {/* Foto pequena da sala (vazia se a sala ainda não tem fotografia) */}
                  {FOTOS[o.nome] ? (
                    <img className="op-foto" src={FOTOS[o.nome]} alt="" loading="lazy" />
                  ) : (
                    <div className="op-foto" aria-hidden="true" />
                  )}

                  <div className="op-sala">
                    {i === 0 && <small className="op-recomendada">Recomendada</small>}
                    <b>{o.nome}</b>
                    <span>
                      {o.capacidade != null && `${o.capacidade} lugares`}
                      {o.equipamentos.length > 0 && ` · ${o.equipamentos.map(maiuscula).join(', ')}`}
                    </span>
                    {o.motivos.length > 0 && <p className="op-porque">{o.motivos.join(' · ')}</p>}
                  </div>

                  <div className="op-pontos" title="Quanto respeita o que pediu (0 a 100)">
                    <b>{o.score ?? '–'}</b>
                    <span>/100</span>
                  </div>

                  <button
                    type="button"
                    className={i === 0 ? 'vermelho' : 'secundario'}
                    disabled={aReservar}
                    onClick={() => reservar(o)}
                  >
                    Reservar
                  </button>
                </li>
              ))}
            </ol>
          )}
        </>
      )}
    </>
  )
}