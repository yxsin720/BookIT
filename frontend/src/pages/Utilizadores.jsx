import { useEffect, useState } from 'react'
import { useAuth } from '../context/AuthContext.jsx'
import { pedirUtilizadores, alterarUtilizador } from '../services/utilizadoresService'

const PERFIS = [
  { valor: 'utilizador', nome: 'Utilizador' },
  { valor: 'gestor', nome: 'Gestor' },
  { valor: 'administrador', nome: 'Administrador' },
]

export default function Utilizadores() {
  const { utilizador: eu } = useAuth()
  const [utilizadores, setUtilizadores] = useState(null)
  const [filtros, setFiltros] = useState({ nome: '', email: '', perfil: '' })
  const [erro, setErro] = useState('')

  const carregar = () =>
    pedirUtilizadores()
      .then(setUtilizadores)
      .catch(e => {
        setErro(e.message)
        setUtilizadores([])
      })

  useEffect(() => {
    carregar()
  }, [])

  const mudarFiltro = (campo, valor) => setFiltros(f => ({ ...f, [campo]: valor }))

  // Muda o perfil ou ativa/desativa a conta. A API não deixa mexer na própria conta.
  const alterar = async (id, dados) => {
    setErro('')
    try {
      await alterarUtilizador(id, dados)
      await carregar()
    } catch (e) {
      setErro(e.message)
    }
  }

  // Cada filtro só conta se estiver preenchido
  const nome = filtros.nome.trim().toLowerCase()
  const email = filtros.email.trim().toLowerCase()
  const visiveis = (utilizadores ?? []).filter(
    u =>
      (!nome || u.nome.toLowerCase().includes(nome)) &&
      (!email || u.email.toLowerCase().includes(email)) &&
      (!filtros.perfil || u.perfil === filtros.perfil)
  )

  const comFiltros = nome || email || filtros.perfil

  return (
    <>
      <h1>Utilizadores</h1>
      <p className="subtitulo">Contas registadas no BookIT e o perfil de cada uma.</p>

      <div className="filtros-utilizadores">
        <label>
          Nome
          <input
            type="search"
            placeholder="Ex.: Ana"
            value={filtros.nome}
            onChange={e => mudarFiltro('nome', e.target.value)}
          />
        </label>
        <label>
          Email
          <input
            type="search"
            placeholder="Ex.: ana@bookit.pt"
            value={filtros.email}
            onChange={e => mudarFiltro('email', e.target.value)}
          />
        </label>
        <label>
          Perfil
          <select value={filtros.perfil} onChange={e => mudarFiltro('perfil', e.target.value)}>
            <option value="">Todos</option>
            {PERFIS.map(p => (
              <option key={p.valor} value={p.valor}>{p.nome}</option>
            ))}
          </select>
        </label>
        {comFiltros && (
          <button
            type="button"
            className="link-pequeno"
            onClick={() => setFiltros({ nome: '', email: '', perfil: '' })}
          >
            Limpar filtros
          </button>
        )}
      </div>

      {erro && <p role="alert">{erro}</p>}

      {utilizadores === null ? (
        <p>A carregar utilizadores…</p>
      ) : visiveis.length === 0 ? (
        <div className="vazio">
          <p>Nenhum utilizador encontrado.</p>
        </div>
      ) : (
        <table>
          <thead>
            <tr>
              <th>Nome</th>
              <th>Email</th>
              <th>Desde</th>
              <th>Perfil</th>
              <th>Conta</th>
            </tr>
          </thead>
          <tbody>
            {visiveis.map(u => {
              const souEu = u.email === eu?.email
              return (
                <tr key={u.id} className={u.ativo ? '' : 'desativado'}>
                  <td>
                    <b>{u.nome}</b>
                    {souEu && <span className="etiqueta">Você</span>}
                  </td>
                  <td>{u.email}</td>
                  <td>{u.criado_em ? new Date(u.criado_em).toLocaleDateString('pt-PT') : '–'}</td>
                  <td>
                    <select
                      value={u.perfil}
                      disabled={souEu}
                      title={souEu ? 'Não pode alterar o seu próprio perfil' : undefined}
                      aria-label={`Perfil de ${u.nome}`}
                      onChange={e => alterar(u.id, { perfil: e.target.value })}
                    >
                      {PERFIS.map(p => (
                        <option key={p.valor} value={p.valor}>{p.nome}</option>
                      ))}
                    </select>
                  </td>
                  <td>
                    <div className="conta">
                      <span className={`estado ${u.ativo ? 'ativo' : 'cancelada'}`}>
                        {u.ativo ? 'Ativa' : 'Desativada'}
                      </span>
                      {!souEu && (
                        <button
                          type="button"
                          className="link-pequeno"
                          onClick={() => alterar(u.id, { ativo: !u.ativo })}
                        >
                          {u.ativo ? 'Desativar' : 'Ativar'}
                        </button>
                      )}
                    </div>
                  </td>
                </tr>
              )
            })}
          </tbody>
        </table>
      )}
    </>
  )
}