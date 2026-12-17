import { useState } from 'react'
import { useNavigate, Link } from 'react-router-dom'
import { registar } from '../services/loginService'
import { useAuth } from '../context/AuthContext.jsx'

export default function Registo() {
  const navigate = useNavigate()
  const { iniciarSessao } = useAuth()
  const [form, setForm] = useState({ nome: '', email: '', password: '', confirmar: '' })
  const [erro, setErro] = useState('')
  const [aCriar, setACriar] = useState(false)

  const mudar = (campo, valor) => setForm(f => ({ ...f, [campo]: valor }))

  const submeter = async e => {
    e.preventDefault()
    setErro('')

    if (form.password.length < 6) {
      setErro('A palavra-passe deve ter pelo menos 6 caracteres.')
      return
    }
    if (form.password !== form.confirmar) {
      setErro('As palavras-passe não coincidem.')
      return
    }

    setACriar(true)
    try {
      const u = await registar({
        nome: form.nome,
        email: form.email,
        password: form.password,
      })
      iniciarSessao(u)
      navigate('/nova-reserva')
    } catch (err) {
      setErro(err.message)
    } finally {
      setACriar(false)
    }
  }

  return (
    <div className="auth">
      {/* Lado escuro: marca e o que se ganha ao criar conta */}
      <aside className="auth-lado">
        <Link to="/" className="logo">Book<span>IT</span></Link>
        <div>
          <h2>Comece a reservar em menos de um minuto.</h2>
          <ul>
            <li>Diga o que precisa, nós procuramos a sala</li>
            <li>Veja o porquê de cada sugestão</li>
            <li>Cancele quando quiser</li>
          </ul>
        </div>
        <Link to="/" className="auth-voltar">← Voltar ao início</Link>
      </aside>

      <main className="auth-conteudo">
        <h1>Criar conta</h1>
        <p className="subtitulo">Só precisa do nome, do email e de uma palavra-passe.</p>

        <form onSubmit={submeter}>
          <label>
            Nome
            <input
              type="text"
              required
              autoComplete="name"
              value={form.nome}
              onChange={e => mudar('nome', e.target.value)}
            />
          </label>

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
              autoComplete="new-password"
              value={form.password}
              onChange={e => mudar('password', e.target.value)}
            />
            <small className="ajuda">Pelo menos 6 caracteres.</small>
          </label>

          <label>
            Confirmar palavra-passe
            <input
              type="password"
              required
              autoComplete="new-password"
              value={form.confirmar}
              onChange={e => mudar('confirmar', e.target.value)}
            />
          </label>

          {erro && <p role="alert">{erro}</p>}

          <button type="submit" className="vermelho" disabled={aCriar}>
            {aCriar ? 'A criar conta…' : 'Criar conta'}
          </button>
        </form>

        <p className="auth-rodape">
          Já tem conta? <Link to="/login">Entrar</Link>
        </p>
      </main>
    </div>
  )
}