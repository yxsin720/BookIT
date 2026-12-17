// Nomes para mostrar no ecrã. A base de dados guarda "sala", "lugar", "projetor"...
export const NOMES_TIPO = {
  sala: 'Sala de estudo',
  laboratorio: 'Laboratório',
  equipamento: 'Equipamento',
  lugar: 'Lugar de estudo',
}

export const maiuscula = texto => (texto ? texto[0].toUpperCase() + texto.slice(1) : texto)

// Biblioteca e Receção não são "Edifício X"
export const nomeEdificio = e => (['Biblioteca', 'Receção'].includes(e) ? e : `Edifício ${e}`)

// Fotografia de cada sala (ficheiros em frontend/public/salas).
// Usada na página Recursos e nas opções da IA. Para mudar o nome de uma sala, muda-se só a chave aqui.
export const FOTOS = {
  'Sala 1.01': '/salas/sala-aula-1.jpg',
  'Sala 1.02': '/salas/sala-aula-2.jpg',
  'Sala 2.05': '/salas/sala-aula-3.jpg',
  'Sala 0.10': '/salas/sala-formacao.jpg',
}