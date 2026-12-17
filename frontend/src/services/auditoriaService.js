import { api } from './api'

// Só o administrador: últimos registos primeiro, com filtro opcional por ação
export function pedirAuditoria(acao = '') {
  const filtro = acao ? `&acao=${encodeURIComponent(acao)}` : ''
  return api(`/auditoria?limite=200${filtro}`)
}