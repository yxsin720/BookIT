import { useEffect, useState } from 'react'
import { useLocation } from 'react-router-dom'
import { useAuth } from '../context/AuthContext.jsx'
import { pedirRecursos } from '../services/recursosService'
import {
  relatarProblema,
  pedirMeusProblemas,
  pedirTodosProblemas,
  mudarEstadoProblema,
} from '../services/problemasService'
import { formatarData, formatarHora } from '../utils/datas'

const CATEGORIAS = [
  { valor: 'equipamento', nome: 'Equipamento avariado' },
  { valor: 'limpeza', nome: 'Limpeza' },
  { valor: 'ruido', nome: 'Ruído' },
  { valor: 'temperatura', nome: 'Temperatura' },
  { valor: 'outro', nome: 'Outro' },
]
const NOME_CATEGORIA = Object.fromEntries(CATEGORIAS.map(c => [c.valor, c.nome]))

const ESTADOS = [
  { valor: 'aberto', nome: 'Aberto' },
  { valor: 'em_analise', nome: 'Em análise' },
  { valor: 'resolvido', nome: 'Resolvido' },
]
const NOME_ESTADO = Object.fromEntries(ESTADOS.map(e => [e.valor, e.nome]))

const MAXIMO = 500
const MINIMO = 10

// Uma linha da lista de problemas. O gestor vê quem relatou e pode mudar o estado.
function Problema({ p, gestor, aoMudar }) {
  return (
    <li className="problema-linha">
      <div className="op-sala">
        <b>{p.recurso_nome}</b>
        <span>
          {NOME_CATEGORIA[p.categoria] ?? p.categoria} · {formatarData(p.criado_em)}, {formatarHora(p.criado_em)}
          {gestor && ` · ${p.utilizador_nome}`}
        </span>
        <p className="problema-descricao">{p.descricao}</p>
      </div>

      <span className={`estado ${p.estado.replace('_', '-')}`}>{NOME_ESTADO[p.estado]}</span>

      {gestor && (
        <div className="reserva-acao">
          {/* Só o passo seguinte: aberto → em análise → resolvido */}
          {p.estado === 'aberto' && (
            <button type="button" className="secundario" onClick={() => aoMudar(p.id, 'em_analise')}>
              Em análise
            </button>
          )}
          {p.estado !== 'resolvido' && (
            <button type="button" onClick={() => aoMudar(p.id, 'resolvido')}>
              Resolvido
            </button>
          )}
          {p.estado === 'resolvido' && (
            <button type="button" className="link-pequeno" onClick={() => aoMudar(p.id, 'aberto')}>
              Reabrir
            </button>
          )}
        </div>
      )}
    </li>
  )
}

export default function Problemas() {
  const { utilizador } = useAuth()
  const location = useLocation()
  const gestor = ['gestor', 'administrador'].includes(utilizador?.perfil)

  const [recursos, setRecursos] = useState([])
  const [meus, setMeus] = useState(null)
  const [todos, setTodos] = useState(null)
  const [filtro, setFiltro] = useState('aberto')
  // O gestor começa na lista; quem vem de "Relatar problema" num recurso começa no formulário
  const [vista, setVista] = useState(location.state?.recurso_id || !gestor ? 'relatar' : 'lista')

  const [recursoId, setRecursoId] = useState(location.state?.recurso_id ? String(location.state.recurso_id) : '')
  const [categoria, setCategoria] = useState('')
  const [descricao, setDescricao] = useState('')
  const [erro, setErro] = useState('')
  const [enviado, setEnviado] = useState('')
  const [aEnviar, setAEnviar] = useState(false)

  const carregarMeus = () => pedirMeusProblemas().then(setMeus).catch(e => { setErro(e.message); setMeus([]) })
  const carregarTodos = estado =>
    pedirTodosProblemas(estado).then(setTodos).catch(e => { setErro(e.message); setTodos([]) })

  useEffect(() => {
    pedirRecursos().then(setRecursos).catch(e => setErro(e.message))
    carregarMeus()
  }, [])

  useEffect(() => {
    if (gestor) carregarTodos(filtro || undefined)
  }, [gestor, filtro])

  const textoLimpo = descricao.trim()
  const valido = recursoId !== '' && categoria !== '' && textoLimpo.length >= MINIMO

  const enviar = async e => {
    e.preventDefault()
    if (!valido || aEnviar) return
    setErro('')
    setEnviado('')
    setAEnviar(true)
    try {
      await relatarProblema({ recurso_id: Number(recursoId), categoria, descricao: textoLimpo })
      setEnviado('Obrigado! O problema foi enviado ao gestor.')
      setCategoria('')
      setDescricao('')
      carregarMeus()
      if (gestor) carregarTodos(filtro || undefined)
    } catch (err) {
      setErro(err.message)
    } finally {
      setAEnviar(false)
    }
  }

  const mudar = async (id, estado) => {
    setErro('')
    try {
      await mudarEstadoProblema(id, estado)
      carregarTodos(filtro || undefined)
    } catch (err) {
      setErro(err.message)
    }
  }

  const formulario = (
    <>
      <form onSubmit={enviar} className="problema-form">
        <label>
          Onde?
          <select value={recursoId} onChange={e => setRecursoId(e.target.value)}>
            <option value="">Escolha a sala ou equipamento</option>
            {recursos.map(r => (
              <option key={r.id} value={r.id}>{r.nome}</option>
            ))}
          </select>
        </label>

        <div>
          O que se passa?
          <div className="chips">
            {CATEGORIAS.map(c => (
              <button
                type="button"
                key={c.valor}
                className={categoria === c.valor ? 'chip ativo' : 'chip'}
                aria-pressed={categoria === c.valor}
                onClick={() => setCategoria(c.valor)}
              >
                {c.nome}
              </button>
            ))}
          </div>
        </div>

        <label className="problema-texto">
          Descreva o problema
          <textarea
            rows={4}
            maxLength={MAXIMO}
            value={descricao}
            onChange={e => setDescricao(e.target.value)}
            placeholder="Ex.: O projetor não liga e o cabo HDMI está partido."
          />
          <small className={textoLimpo.length < MINIMO ? 'contagem' : 'contagem ok'}>
            {textoLimpo.length < MINIMO
              ? `Escreva pelo menos ${MINIMO} caracteres (${textoLimpo.length}/${MINIMO})`
              : `${descricao.length}/${MAXIMO}`}
          </small>
        </label>

        <button type="submit" className="vermelho" disabled={!valido || aEnviar}>
          {aEnviar ? 'A enviar…' : 'Enviar problema'}
        </button>
      </form>

      {enviado && <p className="sucesso" role="status">{enviado}</p>}

      <h2 className="problemas-titulo">Os meus problemas</h2>
      {meus === null ? (
        <p>A carregar…</p>
      ) : meus.length === 0 ? (
        <p>Ainda não relatou nenhum problema.</p>
      ) : (
        <ol className="lista-opcoes lista-problemas">
          {meus.map(p => <Problema key={p.id} p={p} gestor={false} />)}
        </ol>
      )}
    </>
  )

  return (
    <>
      <h1>Problemas</h1>
      <p className="subtitulo">
        {gestor
          ? 'Os problemas relatados nas salas e no material, e o estado de cada um.'
          : 'Avaria, limpeza, ruído… conte-nos o que se passa numa sala ou equipamento.'}
      </p>

      {erro && <p role="alert">{erro}</p>}

      {/* O gestor tem duas vistas: tratar os problemas de todos, ou relatar um */}
      {gestor && (
        <div className="abas">
          <button
            type="button"
            className={vista === 'lista' ? 'aba ativa' : 'aba'}
            aria-pressed={vista === 'lista'}
            onClick={() => setVista('lista')}
          >
            Relatados por todos
          </button>
          <button
            type="button"
            className={vista === 'relatar' ? 'aba ativa' : 'aba'}
            aria-pressed={vista === 'relatar'}
            onClick={() => setVista('relatar')}
          >
            Relatar um problema
          </button>
        </div>
      )}

      {vista === 'relatar' && formulario}

      {gestor && vista === 'lista' && (
        <>
          <div className="filtro-estado">
            <span>Mostrar:</span>
            {[{ valor: '', nome: 'Todos' }, ...ESTADOS].map(e => (
              <button
                type="button"
                key={e.valor}
                className={filtro === e.valor ? 'chip ativo' : 'chip'}
                aria-pressed={filtro === e.valor}
                onClick={() => setFiltro(e.valor)}
              >
                {e.nome}
              </button>
            ))}
          </div>
          {todos === null ? (
            <p>A carregar…</p>
          ) : todos.length === 0 ? (
            <div className="vazio">
              <p>Nenhum problema {filtro ? `«${NOME_ESTADO[filtro].toLowerCase()}»` : ''}.</p>
            </div>
          ) : (
            <ol className="lista-opcoes lista-problemas">
              {todos.map(p => <Problema key={p.id} p={p} gestor aoMudar={mudar} />)}
            </ol>
          )}
        </>
      )}
    </>
  )
}