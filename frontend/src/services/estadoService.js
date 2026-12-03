import { api } from './api'

// Só para gestor e administrador.
// Devolve os contentores, a base de dados, a réplica e qual API respondeu.
export const pedirEstado = () => api('/estado')

// Últimas linhas do registo (logs) de um serviço, por exemplo "api-1"
export const pedirLogs = (servico, linhas = 30) => api(`/estado/${servico}/logs?linhas=${linhas}`)

// acao: 'parar', 'arrancar' ou 'reiniciar'
export const controlarServico = (servico, acao) =>
  api(`/estado/${servico}/${acao}`, { metodo: 'POST' })