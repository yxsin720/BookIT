import { api } from './api'

// Só para o administrador
export const pedirUtilizadores = () => api('/utilizadores')

// dados: { perfil } e/ou { ativo }
export const alterarUtilizador = (id, dados) => api(`/utilizadores/${id}`, { metodo: 'PATCH', corpo: dados })