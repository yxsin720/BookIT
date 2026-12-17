from fastapi import APIRouter, Depends, Query

from app.database import consultar
from app.services.sessao import exigir_perfil

router = APIRouter(prefix="/api", tags=["reservas (administração)"])


@router.get("/reservas/todas")
def todas_as_reservas(
    estado: str | None = Query(None, description="confirmada ou cancelada"),
    recurso_id: int | None = None,
    data: str | None = Query(None, description="só reservas desse dia, ex.: 2026-12-22"),
    limite: int = Query(100, ge=1, le=500),
    deslocamento: int = Query(0, ge=0),
    # O gestor e o administrador veem as reservas de todos (tabela do Painel)
    admin=Depends(exigir_perfil("gestor", "administrador")),
):
    """Todas as reservas do sistema (de todos os utilizadores), com filtros opcionais."""
    condicoes, parametros = [], {"limite": limite, "desl": deslocamento}
    if estado:
        condicoes.append("r.estado = :estado")
        parametros["estado"] = estado
    if recurso_id:
        condicoes.append("r.recurso_id = :rid")
        parametros["rid"] = recurso_id
    if data:
        condicoes.append("(lower(r.periodo) AT TIME ZONE 'Europe/Lisbon')::date = CAST(:data AS date)")
        parametros["data"] = data
    where = ("WHERE " + " AND ".join(condicoes)) if condicoes else ""

    return consultar(f"""
        SELECT r.id, r.estado, r.n_pessoas, r.origem,
               r.utilizador_id, u.nome AS utilizador,
               r.recurso_id, s.nome AS recurso,
               to_char(lower(r.periodo) AT TIME ZONE 'Europe/Lisbon', 'YYYY-MM-DD"T"HH24:MI') AS inicio,
               to_char(upper(r.periodo) AT TIME ZONE 'Europe/Lisbon', 'YYYY-MM-DD"T"HH24:MI') AS fim
        FROM reservas r
        JOIN utilizadores u ON u.id = r.utilizador_id
        JOIN recursos s ON s.id = r.recurso_id
        {where}
        ORDER BY lower(r.periodo) DESC
        LIMIT :limite OFFSET :desl
    """, **parametros)