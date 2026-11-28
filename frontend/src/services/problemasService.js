import { api } from './api'

export async function relatarProblema({ recurso_id, categoria, descricao }) {
  return api('/problemas', { metodo: 'POST', corpo: { recurso_id, categoria, descricao } })
}

export const pedirMeusProblemas = () => api('/problemas/meus')

// Só para gestor e administrador. "estado" é opcional: aberto, em_analise ou resolvido
export const pedirTodosProblemas = estado => api(estado ? `/problemas?estado=${estado}` : '/problemas')

export const mudarEstadoProblema = (id, estado) =>
  api(`/problemas/${id}`, { metodo: 'PATCH', corpo: { estado } })