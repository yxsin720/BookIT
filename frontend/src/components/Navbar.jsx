import { Link, NavLink, useNavigate } from 'react-router-dom'
import { useAuth } from '../context/AuthContext.jsx'

const LINKS = [
  { to: '/nova-reserva', texto: 'Nova reserva' },
  { to: '/minhas-reservas', texto: 'Reservas' },
  { to: '/recursos', texto: 'Recursos' },
  { to: '/problemas', texto: 'Problemas' },
  { to: '/gestor', texto: 'Painel', perfis: ['gestor', 'administrador'] },
  { to: '/estado', texto: 'Sistema', perfis: ['administrador'] },
  { to: '/utilizadores', texto: 'Utilizadores', perfis: ['administrador'] },
  { to: '/auditoria', texto: 'Auditoria', perfis: ['administrador'] },
]

const NOMES_PERFIL = {
  utilizador: 'Utilizador',
  gestor: 'Gestor',
  administrador: 'Administrador',
}

export default function Navbar() {
  const { utilizador, terminarSessao } = useAuth()
  const navigate = useNavigate()

  // mostra o link se não tem restrição de perfis, ou se o perfil do utilizador está na lista
  const visiveis = LINKS.filter(l => !l.perfis || l.perfis.includes(utilizador?.perfil))

  const sair = () => {
    terminarSessao()
    navigate('/')
  }

  return (
    <header className="navbar">
      <Link to="/" className="logo">
        Book<span>IT</span>
      </Link>
      <nav>
        {visiveis.map(l => (
          <NavLink
            key={l.to}
            to={l.to}
            className={({ isActive }) => (isActive ? 'nav-link ativo' : 'nav-link')}
          >
            {l.texto}
          </NavLink>
        ))}
      </nav>
      <div className="navbar-user">
        {utilizador ? (
          <>
            <span className="navbar-nome">
              {utilizador.nome}
              <small className="perfil-etiqueta">
                {NOMES_PERFIL[utilizador.perfil] ?? utilizador.perfil}
              </small>
            </span>
            <button type="button" className="secundario" onClick={sair}>Sair</button>
          </>
        ) : (
          <NavLink to="/login">Entrar</NavLink>
        )}
      </div>
    </header>
  )
}