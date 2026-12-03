from datetime import datetime

from fastapi import APIRouter, Depends, HTTPException
from sqlalchemy import text

from app.database import consultar, engine
from app.schemas.recursos import Indisponibilidade
from app.services.sessao import exigir_perfil

router = APIRouter(prefix="/api", tags=["indisponibilidades"])


@router.post("/recursos/{recurso_id}/indisponibilidade", status_code=201)
def marcar_indisponibilidade(recurso_id: int, dados: Indisponibilidade,
                             gestor=Depends(exigir_perfil("gestor", "administrador"))):
    try:
        inicio = datetime.fromisoformat(dados.inicio)
        fim = datetime.fromisoformat(dados.fim)
    except ValueError:
        raise HTTPException(400, "Datas inválidas, use o formato 2026-12-07T08:00:00")
    if inicio >= fim:
        raise HTTPException(400, "O início tem de ser anterior ao fim")

    if not consultar("SELECT 1 AS existe FROM recursos WHERE id = :id", id=recurso_id):
        raise HTTPException(404, "Recurso não encontrado")

    parametros = {"rid": recurso_id, "ini": inicio.isoformat(), "fim": fim.isoformat()}
    periodo = """tstzrange(CAST(:ini AS timestamp) AT TIME ZONE 'Europe/Lisbon',
                           CAST(:fim AS timestamp) AT TIME ZONE 'Europe/Lisbon', '[)')"""

    with engine.begin() as bd:
        indisponibilidade_id = bd.execute(text(f"""
            INSERT INTO indisponibilidades (recurso_id, periodo, motivo, criado_por)
            VALUES (:rid, {periodo}, :motivo, :uid)
            RETURNING id
        """), {**parametros, "motivo": dados.motivo, "uid": gestor["id"]}).scalar()

    # As reservas confirmadas que ficam afetadas (só se mostram, ainda não se mexe nelas)
    afetadas = consultar(f"""
        SELECT r.id, r.utilizador_id, r.n_pessoas,
               to_char(lower(r.periodo) AT TIME ZONE 'Europe/Lisbon', 'YYYY-MM-DD"T"HH24:MI') AS inicio,
               to_char(upper(r.periodo) AT TIME ZONE 'Europe/Lisbon', 'YYYY-MM-DD"T"HH24:MI') AS fim
        FROM reservas r
        WHERE r.recurso_id = :rid AND r.estado = 'confirmada' AND r.periodo && {periodo}
        ORDER BY lower(r.periodo)
    """, **parametros)

    return {"id": indisponibilidade_id, "recurso_id": recurso_id, "afetadas": afetadas}