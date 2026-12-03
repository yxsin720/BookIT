from datetime import datetime

from fastapi import APIRouter, Depends, HTTPException
from sqlalchemy import text
from sqlalchemy.exc import DBAPIError

from app.database import consultar, engine
from app.schemas.recursos import PedidoReatribuicao
from app.services.ia_cliente import pedir_ia
from app.services.recursos import carregar_recursos, carregar_reservas
from app.services.sessao import exigir_perfil

router = APIRouter(prefix="/api", tags=["reatribuições"])


@router.post("/reatribuicoes")
def reatribuir_reservas(dados: PedidoReatribuicao,
                        gestor=Depends(exigir_perfil("gestor", "administrador"))):
    indisp = consultar("""
        SELECT recurso_id,
               to_char(lower(periodo) AT TIME ZONE 'Europe/Lisbon', 'YYYY-MM-DD"T"HH24:MI:SS') AS inicio,
               to_char(upper(periodo) AT TIME ZONE 'Europe/Lisbon', 'YYYY-MM-DD"T"HH24:MI:SS') AS fim
        FROM indisponibilidades WHERE id = :id
    """, id=dados.indisponibilidade_id)
    if not indisp:
        raise HTTPException(404, "Indisponibilidade não encontrada")

    recurso_id = indisp[0]["recurso_id"]
    inicio = datetime.fromisoformat(indisp[0]["inicio"])
    fim = datetime.fromisoformat(indisp[0]["fim"])

    recursos = carregar_recursos()
    todas = carregar_reservas(inicio.date().isoformat(), fim.date().isoformat())

    # Da sala indisponível, só as reservas que tocam no período (a IA muda TODAS as
    # que lhe enviarmos); das outras salas, todas (ocupam sala e servem de restrição)
    reservas = [r for r in todas
                if r["recurso_id"] != recurso_id
                or (datetime.fromisoformat(r["inicio"]) < fim
                    and inicio < datetime.fromisoformat(r["fim"]))]
    afetadas = [r["id"] for r in reservas if r["recurso_id"] == recurso_id]

    if not afetadas:
        return {"indisponibilidade_id": dados.indisponibilidade_id,
                "reatribuidas": [], "sem_alternativa": []}

    resposta = pedir_ia("/reatribuir", {"indisponiveis": [recurso_id],
                                        "recursos": recursos, "reservas": reservas})
    if resposta is None:
        raise HTTPException(503, "Serviço de IA indisponível, tente mais tarde")

    reatribuidas, sem_alternativa = [], []
    try:
        with engine.begin() as bd:  # uma transação: ou grava tudo, ou nada
            for r in resposta["reatribuidas"]:
                # Reserva nova: mesma hora e mesmo utilizador, noutra sala
                nova = bd.execute(text("""
                    INSERT INTO reservas (utilizador_id, recurso_id, periodo, n_pessoas, origem)
                    SELECT utilizador_id, :novo, periodo, n_pessoas, origem
                    FROM reservas WHERE id = :antiga AND estado = 'confirmada'
                    RETURNING id
                """), {"novo": r["recurso_id"], "antiga": r["reserva_id"]}).scalar()
                if nova is None:
                    continue  # entretanto foi cancelada
                bd.execute(text("""
                    UPDATE reservas SET estado = 'cancelada', cancelado_em = now()
                    WHERE id = :id
                """), {"id": r["reserva_id"]})
                bd.execute(text("""
                    INSERT INTO reatribuicoes (reserva_antiga_id, reserva_nova_id,
                                               indisponibilidade_id, feita_por)
                    VALUES (:antiga, :nova, :indisp, :uid)
                """), {"antiga": r["reserva_id"], "nova": nova,
                       "indisp": dados.indisponibilidade_id, "uid": gestor["id"]})
                reatribuidas.append({**r, "reserva_nova_id": nova})

            for reserva_id in resposta["sem_alternativa"]:
                # Sem sala possível: cancela e regista sem reserva nova
                bd.execute(text("""
                    UPDATE reservas SET estado = 'cancelada', cancelado_em = now()
                    WHERE id = :id AND estado = 'confirmada'
                """), {"id": reserva_id})
                bd.execute(text("""
                    INSERT INTO reatribuicoes (reserva_antiga_id, indisponibilidade_id, feita_por)
                    VALUES (:antiga, :indisp, :uid)
                """), {"antiga": reserva_id, "indisp": dados.indisponibilidade_id,
                       "uid": gestor["id"]})
                sem_alternativa.append(reserva_id)
    except DBAPIError as erro:
        codigo = getattr(erro.orig, "pgcode", None)
        if codigo == "23P01":  # outra reserva ocupou a sala entretanto
            raise HTTPException(409, "Conflito ao reatribuir, tente de novo")
        if codigo == "P0001":
            raise HTTPException(400, str(erro.orig).split("\n")[0])
        raise

    return {"indisponibilidade_id": dados.indisponibilidade_id,
            "reatribuidas": reatribuidas, "sem_alternativa": sem_alternativa}