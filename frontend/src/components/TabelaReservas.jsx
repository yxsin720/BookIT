import { useEffect, useState } from 'react'
import { pedirTodasReservas, cancelarReserva } from '../services/reservasService'

const POR_PAGINA = 10

const ESTADOS = { confirmada: 'Confirmada', cancelada: 'Cancelada' }
const ORIGENS = { ia: 'IA', primeiro_livre: 'Primeiro livre' }

// Colunas que se podem ordenar: clicar no título ordena; clicar outra vez inverte
const COLUNAS = [
  { campo: 'id', titulo: '#' },
  { campo: 'inicio', titulo: 'Data e hora' },
  { campo: 'recurso', titulo: 'Sala / recurso' },
  { campo: 'utilizador', titulo: 'Utilizador' },
  { campo: 'n_pessoas', titulo: 'Pessoas' },
  { campo: 'origem', titulo: 'Origem' },
  { campo: 'estado', titulo: 'Estado' },
]

// "Ter 09/12, 09:00 – 11:00"
function quando(r) {
  const ini = new Date(r.inicio)
  const dia = ini.toLocaleDateString('pt-PT', { weekday: 'short', day: '2-digit', month: '2-digit' }).replace('.', '')
  return `${dia}, ${r.inicio.slice(11, 16)} – ${r.fim.slice(11, 16)}`
}

// Descarrega a lista filtrada como ficheiro CSV (abre no Excel)
function exportarCsv(linhas) {
  const cabecalho = ['id', 'inicio', 'fim', 'recurso', 'utilizador', 'pessoas', 'origem', 'estado']
  const corpo = linhas.map(r =>
    [r.id, r.inicio, r.fim, r.recurso, r.utilizador, r.n_pessoas, r.origem, r.estado]
      .map(v => `"${String(v ?? '').replace(/"/g, '""')}"`)
      .join(';')
  )
  const texto = '\uFEFF' + [cabecalho.join(';'), ...corpo].join('\n') // \uFEFF: acentos certos no Excel
  const url = URL.createObjectURL(new Blob([texto], { type: 'text/csv;charset=utf-8' }))
  const a = document.createElement('a')
  a.href = url
  a.download = `reservas-${new Date().toISOString().slice(0, 10)}.csv`
  a.click()
  URL.revokeObjectURL(url)
}

export default function TabelaReservas() {
  const [reservas, setReservas] = useState(null)
  const [filtros, setFiltros] = useState({ texto: '', estado: '', recurso: '', data: '' })
  const [ordem, setOrdem] = useState({ campo: 'inicio', sobe: false })
  const [pagina, setPagina] = useState(1)
  const [aConfirmar, setAConfirmar] = useState(null)
  const [erro, setErro] = useState('')

  const carregar = () =>
    pedirTodasReservas()
      .then(setReservas)
      .catch(e => {
        setErro(e.message)
        setReservas([])
      })

  useEffect(() => {
    carregar()
  }, [])

  const mudarFiltro = (campo, valor) => {
    setFiltros(f => ({ ...f, [campo]: valor }))
    setPagina(1)
  }

  const ordenar = campo =>
    setOrdem(o => (o.campo === campo ? { campo, sobe: !o.sobe } : { campo, sobe: true }))

  const cancelar = async id => {
    setErro('')
    try {
      await cancelarReserva(id)
      await carregar()
    } catch (e) {
      setErro(e.message)
    } finally {
      setAConfirmar(null)
    }
  }

  const lista = reservas ?? []

  // Números do topo
  const agora = new Date()
  const daquiASete = new Date(agora.getTime() + 7 * 24 * 3600 * 1000)
  const estaSemana = lista.filter(
    r => r.estado === 'confirmada' && new Date(r.inicio) >= agora && new Date(r.inicio) <= daquiASete
  ).length
  const canceladas = lista.filter(r => r.estado === 'cancelada').length
  const contagem = {}
  lista.filter(r => r.estado === 'confirmada').forEach(r => (contagem[r.recurso] = (contagem[r.recurso] ?? 0) + 1))
  const maisReservada = Object.entries(contagem).sort((a, b) => b[1] - a[1])[0]?.[0] ?? '–'

  // Filtros, ordenação e páginas
  const texto = filtros.texto.trim().toLowerCase()
  const filtradas = lista
    .filter(
      r =>
        (!texto || r.utilizador.toLowerCase().includes(texto)) &&
        (!filtros.estado || r.estado === filtros.estado) &&
        (!filtros.recurso || r.recurso === filtros.recurso) &&
        (!filtros.data || r.inicio.startsWith(filtros.data))
    )
    .sort((a, b) => {
      const x = a[ordem.campo]
      const y = b[ordem.campo]
      const comparacao = typeof x === 'number' ? x - y : String(x).localeCompare(String(y), 'pt')
      return ordem.sobe ? comparacao : -comparacao
    })
  const paginas = Math.max(1, Math.ceil(filtradas.length / POR_PAGINA))
  const visiveis = filtradas.slice((pagina - 1) * POR_PAGINA, pagina * POR_PAGINA)
  const recursos = [...new Set(lista.map(r => r.recurso))].sort()

  return (
    <>
      {erro && <p role="alert">{erro}</p>}

      <div className="indicadores">
        <div className="card">
          <span>Próximos 7 dias</span>
          <strong>{estaSemana}</strong>
        </div>
        <div className="card">
          <span>Canceladas</span>
          <strong>{canceladas}</strong>
        </div>
        <div className="card">
          <span>Mais reservada</span>
          <strong className="indicador-texto">{maisReservada}</strong>
        </div>
      </div>

      <div className="filtros-tabela">
        <input
          type="search"
          placeholder="Pesquisar utilizador"
          aria-label="Pesquisar utilizador"
          value={filtros.texto}
          onChange={e => mudarFiltro('texto', e.target.value)}
        />
        <select aria-label="Estado" value={filtros.estado} onChange={e => mudarFiltro('estado', e.target.value)}>
          <option value="">Estado: todos</option>
          <option value="confirmada">Confirmadas</option>
          <option value="cancelada">Canceladas</option>
        </select>
        <select aria-label="Sala" value={filtros.recurso} onChange={e => mudarFiltro('recurso', e.target.value)}>
          <option value="">Sala: todas</option>
          {recursos.map(n => (
            <option key={n} value={n}>{n}</option>
          ))}
        </select>
        <input type="date" aria-label="Dia" value={filtros.data} onChange={e => mudarFiltro('data', e.target.value)} />
        <button type="button" className="secundario" onClick={() => exportarCsv(filtradas)} disabled={!filtradas.length}>
          Exportar CSV
        </button>
      </div>

      {reservas === null ? (
        <p>A carregar reservas…</p>
      ) : filtradas.length === 0 ? (
        <div className="vazio">
          <p>Nenhuma reserva com estes filtros.</p>
        </div>
      ) : (
        <>
          <div className="tabela-rolar">
            <table className="tabela-reservas">
              <thead>
                <tr>
                  {COLUNAS.map(c => (
                    <th key={c.campo}>
                      <button type="button" className="ordenar" onClick={() => ordenar(c.campo)}>
                        {c.titulo}
                        {ordem.campo === c.campo && (ordem.sobe ? ' ▲' : ' ▼')}
                      </button>
                    </th>
                  ))}
                  <th aria-label="Ações" />
                </tr>
              </thead>
              <tbody>
                {visiveis.map(r => (
                  <tr key={r.id} className={r.estado === 'cancelada' ? 'desativado' : ''}>
                    <td className="tabela-id">{r.id}</td>
                    <td>{quando(r)}</td>
                    <td><b>{r.recurso}</b></td>
                    <td>{r.utilizador}</td>
                    <td>{r.n_pessoas}</td>
                    <td>{ORIGENS[r.origem] ?? r.origem}</td>
                    <td>
                      <span className={`estado ${r.estado}`}>{ESTADOS[r.estado] ?? r.estado}</span>
                    </td>
                    <td className="tabela-acao">
                      {r.estado === 'confirmada' &&
                        (aConfirmar === r.id ? (
                          <>
                            <span>Cancelar?</span>
                            <button type="button" className="link-pequeno" onClick={() => cancelar(r.id)}>Sim</button>
                            <button type="button" className="link-pequeno" onClick={() => setAConfirmar(null)}>Não</button>
                          </>
                        ) : (
                          <button type="button" className="link-pequeno perigo" onClick={() => setAConfirmar(r.id)}>
                            Cancelar
                          </button>
                        ))}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>

          <div className="paginacao">
            <span>
              A mostrar {(pagina - 1) * POR_PAGINA + 1}–{Math.min(pagina * POR_PAGINA, filtradas.length)} de{' '}
              {filtradas.length}
            </span>
            <div className="acoes">
              <button type="button" className="secundario" disabled={pagina === 1} onClick={() => setPagina(p => p - 1)}>
                ‹ Anterior
              </button>
              <button
                type="button"
                className="secundario"
                disabled={pagina === paginas}
                onClick={() => setPagina(p => p + 1)}
              >
                Seguinte ›
              </button>
            </div>
          </div>
        </>
      )}
    </>
  )
}