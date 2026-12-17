import { useEffect, useState } from 'react'
import { pedirAuditoria } from '../services/auditoriaService'

// Nome e cor de cada ação (as cores reutilizam as etiquetas .estado do site)
const ACOES = {
  login: { texto: 'Login', classe: 'ativo' },
  login_falhou: { texto: 'Login falhado', classe: 'em-baixo' },
  login_bloqueado: { texto: 'Login bloqueado', classe: 'em-baixo' },
  registo: { texto: 'Conta criada', classe: 'ativo' },
  reserva_criada: { texto: 'Reserva criada', classe: 'confirmada' },
  reserva_cancelada: { texto: 'Reserva cancelada', classe: 'cancelada' },
  contentor_parar: { texto: 'Contentor parado', classe: 'reatribuida' },
  contentor_arrancar: { texto: 'Contentor arrancado', classe: 'reatribuida' },
  contentor_reiniciar: { texto: 'Contentor reiniciado', classe: 'reatribuida' },
}

// "2026-12-17T13:05:22" -> "17/12 13:05:22"
const quando = d => `${d.slice(8, 10)}/${d.slice(5, 7)} ${d.slice(11, 19)}`

// O que mostrar na coluna "Detalhe", conforme a ação
function detalhe(r) {
  if (r.detalhe?.reserva_id) return `Reserva #${r.detalhe.reserva_id}`
  if (r.detalhe?.servico) return r.detalhe.servico
  return '–'
}

export default function Auditoria() {
  const [registos, setRegistos] = useState(null)
  const [acao, setAcao] = useState('')
  const [erro, setErro] = useState('')
  const [aAtualizar, setAAtualizar] = useState(false)
  const [atualizadoAs, setAtualizadoAs] = useState('')

  const carregar = () => {
    setErro('')
    setAAtualizar(true)
    pedirAuditoria(acao)
      .then(dados => {
        setRegistos(dados)
        setAtualizadoAs(new Date().toLocaleTimeString('pt-PT'))
      })
      .catch(e => {
        setErro(e.message)
        setRegistos([])
      })
      .finally(() => setAAtualizar(false))
  }

  // Volta a pedir à API sempre que o filtro muda
  useEffect(() => {
    carregar()
  }, [acao])

  const falhas = (registos ?? []).filter(r => r.acao === 'login_falhou' || r.acao === 'login_bloqueado').length

  return (
    <>
      <h1>Auditoria</h1>
      <p className="subtitulo">
        Quem fez o quê, quando e de onde. Os registos mais recentes aparecem primeiro.
        {atualizadoAs && ` Atualizado às ${atualizadoAs}.`}
      </p>

      {erro && <p role="alert">{erro}</p>}

      <div className="filtros-tabela">
        <select aria-label="Ação" value={acao} onChange={e => setAcao(e.target.value)}>
          <option value="">Ação: todas</option>
          {Object.entries(ACOES).map(([valor, a]) => (
            <option key={valor} value={valor}>{a.texto}</option>
          ))}
        </select>
        <button type="button" className="secundario" onClick={carregar} disabled={aAtualizar}>
          {aAtualizar ? 'A atualizar…' : 'Atualizar'}
        </button>
      </div>

      {registos === null ? (
        <p>A carregar registos…</p>
      ) : registos.length === 0 ? (
        <div className="vazio">
          <p>Ainda não há registos com este filtro.</p>
        </div>
      ) : (
        <>
          {acao === '' && falhas > 0 && (
            <p className="aviso-reatribuida" role="status">
              {falhas} tentativa(s) de login falhada(s) ou bloqueada(s) nos últimos {registos.length} registos.
            </p>
          )}

          <div className="tabela-rolar">
            <table className="tabela-reservas">
              <thead>
                <tr>
                  <th>Quando</th>
                  <th>Ação</th>
                  <th>Quem</th>
                  <th>Detalhe</th>
                  <th>IP</th>
                </tr>
              </thead>
              <tbody>
                {registos.map(r => {
                  const a = ACOES[r.acao] ?? { texto: r.acao, classe: '' }
                  return (
                    <tr key={r.id}>
                      <td className="tabela-id">{quando(r.criado_em)}</td>
                      <td><span className={`estado ${a.classe}`}>{a.texto}</span></td>
                      <td>{r.utilizador_nome ?? r.email ?? '–'}</td>
                      <td>{detalhe(r)}</td>
                      <td className="tabela-id">{r.ip ?? '–'}</td>
                    </tr>
                  )
                })}
              </tbody>
            </table>
          </div>
        </>
      )}
    </>
  )
}