import { api } from './api'

// Números, salas indisponíveis e reservas mudadas de sala pela IA (só gestor e administrador)
export const pedirPainel = () => api('/painel')
