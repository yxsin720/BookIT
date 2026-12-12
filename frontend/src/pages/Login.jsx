import { useState } from 'react'
import { useNavigate, Link } from 'react-router-dom'
import { entrar } from '../services/loginService'
import { useAuth } from '../context/AuthContext.jsx'

export default function Login() {
  const navigate = useNavigate()
  const { iniciarSessao } = useAuth()
  const [form, setForm] = useState({ email: '', password: '' })
  const [erro, setErro] = useState('')
  const [aEntrar, setAEntrar] = useState(false)

  const mudar = (campo, valor) => setForm(f => ({ ...f, [campo]: valor }))

  const submeter = async e => {
    e.preventDefault()
    setErro('')
    setAEntrar(true)
    try {
      const u = await entrar(form.email, form.password)
      iniciarSessao(u)
      navigate('/nova-reserva')
    } catch (err) {
      setErro(err.message)
    } finally {
      setAEntrar(false)
    }
  }

  return (
    <div className="auth">
      {/* Lado escuro: marca e o que se ganha ao entrar */}
      <aside className="auth-lado">
        <Link to="/" className="logo">Book<span>IT</span></Link>
        <div>
          <h2>Bem-vindo de volta.</h2>
          <ul>
            <li>Sugestões de salas em segundos</li>
            <li>As suas reservas num só sítio</li>
            <li>Aviso se a sua sala mudar</li>
          </ul>
        </div>
        <Link to="/" className="auth-voltar">← Voltar ao início</Link>
      </aside>

      <main className="auth-conteudo">
        <h1>Entrar</h1>
        <p className="subtitulo">Use o email e a palavra-passe da sua conta BookIT.</p>

        <form onSubmit={submeter}>
          <label>
            Email
            <input
              type="email"
              required
              autoComplete="email"
              placeholder="nome@exemplo.pt"
              value={form.email}
              onChange={e => mudar('email', e.target.value)}
            />
          </label>

          <label>
            Palavra-passe
            <input
              type="password"
              required
              autoComplete="current-password"
              value={form.password}
              onChange={e => mudar('password', e.target.value)}
            />
          </label>

          {erro && <p role="alert">{erro}</p>}

          <button type="submit" className="vermelho" disabled={aEntrar}>
            {aEntrar ? 'A entrar…' : 'Entrar'}
          </button>
        </form>

        <p className="auth-rodape">
          Ainda não tem conta? <Link to="/registo">Criar conta</Link>
        </p>
      </main>
    </div>
  )
}