import { useEffect, useState } from 'react'
import { Link } from 'react-router-dom'
import { pedirReservas, cancelarReserva } from '../services/reservasService'
import { formatarHora } from '../utils/datas'
import { FOTOS } from '../utils/recursos'

const ABAS = [
  { valor: 'proximas', nome: 'Próximas' },
  { valor: 'passadas', nome: 'Passadas' },
  { valor: 'canceladas', nome: 'Canceladas' },
]

const VAZIO = {
  proximas: 'Não tem reservas próximas.',
  passadas: 'Ainda não tem reservas passadas.',
  canceladas: 'Não tem reservas canceladas.',
}

const ESTADOS = {
  confirmada: 'Confirmada',
  cancelada: 'Cancelada',
  reatribuida: 'Mudou de sala',
}

// "quarta" e "16/12" para a coluna do dia (como nas Opções)
const diaSemana = iso => new Date(iso).toLocaleDateString('pt-PT', { weekday: 'short' }).replace('.', '')
const diaMes = iso => new Date(iso).toLocaleDateString('pt-PT', { day: 'numeric', month: 'short' }).replace('.', '')

// Em que separador fica cada reserva
function separador(r, agora) {
  if (r.estado === 'cancelada') return 'canceladas'
  return new Date(r.fim).getTime() < agora ? 'passadas' : 'proximas'
}

export default function MinhasReservas() {
  const [reservas, setReservas] = useState(null)
  const [aba, setAba] = useState('proximas')
  const [agora] = useState(() => Date.now())
  const [aConfirmar, setAConfirmar] = useState(null) // id da reserva a cancelar
  const [erro, setErro] = useState('')

  useEffect(() => {
    pedirReservas()
      .then(setReservas)
      .catch(err => {
        setErro(err.message)
        setReservas([])
      })
  }, [])

  const cancelar = async id => {
    setErro('')
    try {
      await cancelarReserva(id)
      setReservas(await pedirReservas())
    } catch (err) {
      setErro(err.message)
    } finally {
      setAConfirmar(null)
    }
  }

  const contar = valor => (reservas ? reservas.filter(r => separador(r, agora) === valor).length : 0)

  const visiveis = (reservas ?? [])
    .filter(r => separador(r, agora) === aba)
    .sort((a, b) =>
      aba === 'proximas' ? new Date(a.inicio) - new Date(b.inicio) : new Date(b.inicio) - new Date(a.inicio)
    )

  return (
    <>
      <h1>As minhas reservas</h1>
      <p className="subtitulo">As salas que reservou. Pode cancelar as próximas.</p>

      {erro && <p role="alert">{erro}</p>}

      {reservas === null ? (
        <p>A carregar reservas…</p>
      ) : (
        <>
          <div className="abas">
            {ABAS.map(a => (
              <button
                type="button"
                key={a.valor}
                className={aba === a.valor ? 'aba ativa' : 'aba'}
                aria-pressed={aba === a.valor}
                onClick={() => setAba(a.valor)}
              >
                {a.nome} ({contar(a.valor)})
              </button>
            ))}
          </div>

          {visiveis.length === 0 ? (
            <div className="vazio">
              <p>{VAZIO[aba]}</p>
              {aba === 'proximas' && <Link to="/nova-reserva" className="botao vermelho">Fazer uma reserva</Link>}
            </div>
          ) : (
            <ol className="lista-opcoes lista-reservas com-fotos">
              {visiveis.map(r => (
                <li key={r.id} className={r.estado === 'cancelada' ? 'apagada' : ''}>
                  <div className="op-quando">
                    <span>{diaSemana(r.inicio)}</span>
                    <b>{diaMes(r.inicio)}</b>
                    <span>{formatarHora(r.inicio)}–{formatarHora(r.fim)}</span>
                  </div>

                  {/* Foto pequena da sala (vazia se a sala ainda não tem fotografia) */}
                  {FOTOS[r.nome] ? (
                    <img className="op-foto" src={FOTOS[r.nome]} alt="" loading="lazy" />
                  ) : (
                    <div className="op-foto" aria-hidden="true" />
                  )}

                  <div className="op-sala">
                    <b>{r.nome}</b>
                    <span>{r.n_pessoas} {r.n_pessoas === 1 ? 'pessoa' : 'pessoas'}</span>
                    {r.reatribuida_de && (
                      <p className="op-porque">
                        Mudámos a sua reserva de {r.reatribuida_de}
                        {r.motivo && ` (${r.motivo})`}.
                      </p>
                    )}
                  </div>

                  <span className={`estado ${r.estado}`}>{ESTADOS[r.estado] ?? r.estado}</span>

                  <div className="reserva-acao">
                    {r.estado === 'confirmada' && aba === 'proximas' && (
                      aConfirmar === r.id ? (
                        <>
                          <span>Cancelar?</span>
                          <button type="button" className="vermelho" onClick={() => cancelar(r.id)}>Sim</button>
                          <button type="button" className="secundario" onClick={() => setAConfirmar(null)}>Não</button>
                        </>
                      ) : (
                        <button type="button" className="secundario" onClick={() => setAConfirmar(r.id)}>
                          Cancelar
                        </button>
                      )
                    )}
                  </div>
                </li>
              ))}
            </ol>
          )}
        </>
      )}
    </>
  )
}