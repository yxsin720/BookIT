import logging
from datetime import datetime

from fastapi import APIRouter, Depends, Header, HTTPException, Response
from sqlalchemy import text
from sqlalchemy.exc import DBAPIError

from app.database import consultar, engine
from app.schemas.reservas import NovaReserva
from app.services.auditoria import registar
from app.services.sessao import utilizador_atual

router = APIRouter(prefix="/api", tags=["reservas"])

log = logging.getLogger("reservas")

# reatribuida_de e motivo: se a IA mudou esta reserva de sala, diz de que sala veio e porquê
SELECT_RESERVA = """
    SELECT r.id, r.recurso_id, s.nome AS recurso_nome, t.nome AS tipo, r.n_pessoas, r.estado,
           to_char(lower(r.periodo) AT TIME ZONE 'Europe/Lisbon', 'YYYY-MM-DD"T"HH24:MI') AS inicio,
           to_char(upper(r.periodo) AT TIME ZONE 'Europe/Lisbon', 'YYYY-MM-DD"T"HH24:MI') AS fim,
           sala_antiga.nome AS reatribuida_de, i.motivo
    FROM reservas r
    JOIN recursos s ON s.id = r.recurso_id
    JOIN tipos_recurso t ON t.id = s.tipo_id
    LEFT JOIN reatribuicoes ra ON ra.reserva_nova_id = r.id
    LEFT JOIN reservas antiga ON antiga.id = ra.reserva_antiga_id
    LEFT JOIN recursos sala_antiga ON sala_antiga.id = antiga.recurso_id
    LEFT JOIN indisponibilidades i ON i.id = ra.indisponibilidade_id
"""


def validar_periodo(dados: NovaReserva):
    """Recusa reservas com datas impossíveis, no passado ou fora do horário da sala."""
    try:
        inicio = datetime.fromisoformat(dados.inicio)
        fim = datetime.fromisoformat(dados.fim)
    except ValueError:
        raise HTTPException(400, "Data ou hora inválida")
    if fim <= inicio:
        raise HTTPException(400, "A hora de fim tem de ser depois da hora de início")
    if fim.date() != inicio.date():
        raise HTTPException(400, "A reserva tem de começar e acabar no mesmo dia")

    # Hora atual de Lisboa (vem da BD) e horário da sala nesse dia da semana
    # (na BD: 0 = domingo ... 6 = sábado; em Python: 0 = segunda ... 6 = domingo)
    linha = consultar("""
        SELECT (now() AT TIME ZONE 'Europe/Lisbon') AS agora,
               (SELECT abertura FROM horario_funcionamento
                WHERE recurso_id = :rid AND dia_semana = :dia) AS abertura,
               (SELECT fecho FROM horario_funcionamento
                WHERE recurso_id = :rid AND dia_semana = :dia) AS fecho
    """, rid=dados.recurso_id, dia=(inicio.weekday() + 1) % 7)[0]

    if inicio < linha["agora"]:
        raise HTTPException(400, "Não é possível reservar no passado")
    if linha["abertura"] is None:
        raise HTTPException(400, "Este recurso está fechado nesse dia")
    if inicio.time() < linha["abertura"] or fim.time() > linha["fecho"]:
        raise HTTPException(
            400, f"Fora do horário: este recurso abre às {linha['abertura']:%H:%M} "
                 f"e fecha às {linha['fecho']:%H:%M}")


@router.post("/reservas", status_code=201)
def criar_reserva(dados: NovaReserva, response: Response,
                  idempotency_key: str = Header(),
                  utilizador=Depends(utilizador_atual)):
    validar_periodo(dados)
    try:
        with engine.begin() as bd:  # uma transação: ou grava tudo, ou nada
            reserva_id = bd.execute(text("""
                INSERT INTO reservas (utilizador_id, recurso_id, periodo, n_pessoas,
                                      origem, chave_idempotencia)
                VALUES (:uid, :rid,
                        tstzrange(CAST(:ini AS timestamp) AT TIME ZONE 'Europe/Lisbon',
                                  CAST(:fim AS timestamp) AT TIME ZONE 'Europe/Lisbon', '[)'),
                        :pessoas, CAST(:origem AS origem_reserva), :chave)
                RETURNING id
            """), {"uid": utilizador["id"], "rid": dados.recurso_id, "ini": dados.inicio,
                   "fim": dados.fim, "pessoas": dados.n_pessoas, "origem": dados.origem,
                   "chave": idempotency_key}).scalar()
    except DBAPIError as erro:
        codigo = getattr(erro.orig, "pgcode", None)
        if codigo in ("23505", "23P01", "40P01"):  # chave repetida, sala ocupada ou deadlock
            # Se esta chave já criou uma reserva DESTE utilizador, é o mesmo pedido
            # repetido (por exemplo, depois de uma falha de rede): devolve-a, sem duplicar.
            existente = consultar(
                SELECT_RESERVA + " WHERE r.chave_idempotencia = :c AND r.utilizador_id = :uid",
                c=idempotency_key, uid=utilizador["id"])
            if existente:
                response.status_code = 200
                return existente[0]
            if codigo == "23505":  # a chave pertence a outro utilizador
                raise HTTPException(409, "Chave de idempotência já usada por outro pedido")
            raise HTTPException(409, "A sala já está reservada nesse horário")
        if codigo == "P0001":  # trigger da BD: sala inativa, indisponível ou sem capacidade
            raise HTTPException(400, str(erro.orig).split("\n")[0])
        if codigo == "42703":  # coluna em falta: esquema da BD desatualizado
            log.error("criar_reserva: coluna em falta na BD (SQLSTATE=%s)", codigo)
            raise HTTPException(500, "Esquema da base de dados desatualizado")
        # Erro de BD inesperado: registar o SQLSTATE em vez de devolver um 500 sem rasto.
        log.exception("criar_reserva: erro de BD inesperado (SQLSTATE=%s)", codigo)
        raise HTTPException(500, "Erro ao gravar a reserva")
    registar("reserva_criada", utilizador_id=utilizador["id"],
             detalhe={"reserva_id": reserva_id})
    return consultar(SELECT_RESERVA + " WHERE r.id = :id", id=reserva_id)[0]


@router.get("/reservas/minhas")
def minhas_reservas(utilizador=Depends(utilizador_atual)):
    return consultar(SELECT_RESERVA + " WHERE r.utilizador_id = :uid ORDER BY lower(r.periodo)",
                     uid=utilizador["id"])


@router.delete("/reservas/{reserva_id}")
def cancelar_reserva(reserva_id: int, utilizador=Depends(utilizador_atual)):
    """Cada pessoa cancela as suas reservas; o gestor e o administrador cancelam qualquer uma."""
    with engine.begin() as bd:
        alterada = bd.execute(text("""
            UPDATE reservas SET estado = 'cancelada', cancelado_em = now()
            WHERE id = :id AND estado = 'confirmada'
              AND (utilizador_id = :uid OR :perfil IN ('gestor', 'administrador'))
            RETURNING id
        """), {"id": reserva_id, "uid": utilizador["id"],
               "perfil": utilizador["perfil"]}).scalar()
    if alterada is None:
        raise HTTPException(404, "Reserva não encontrada ou não é sua")
    registar("reserva_cancelada", utilizador_id=utilizador["id"],
             detalhe={"reserva_id": reserva_id})
    return consultar(SELECT_RESERVA + " WHERE r.id = :id", id=reserva_id)[0]