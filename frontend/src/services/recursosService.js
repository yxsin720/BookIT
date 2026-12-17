import { api } from './api'

export async function pedirRecursos() {
  const recursos = await api('/recursos')
  return recursos.map(r => ({ ...r, estado: r.ativo ? 'disponivel' : 'indisponivel' }))
}

// O gestor marca uma sala como indisponível num período (hora de Lisboa).
// A API devolve a indisponibilidade criada e as reservas que ficam afetadas.
export const marcarIndisponivel = (id, { inicio, fim, motivo }) =>
  api(`/recursos/${id}/indisponibilidade`, { metodo: 'POST', corpo: { inicio, fim, motivo } })

// A API pede à IA uma sala nova, à mesma hora, para cada reserva afetada.
export const reatribuir = indisponibilidade_id =>
  api('/reatribuicoes', { metodo: 'POST', corpo: { indisponibilidade_id } })
