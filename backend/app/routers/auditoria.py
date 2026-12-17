"""Consulta do registo de auditoria (só o administrador)."""
from fastapi import APIRouter, Depends, Query

from app.database import consultar
from app.services.auditoria import garantir_tabela
from app.services.sessao import exigir_perfil

router = APIRouter(prefix="/api", tags=["auditoria"])


@router.get("/auditoria")
def listar_auditoria(acao: str | None = None,
                     limite: int = Query(50, ge=1, le=200),
                     deslocamento: int = Query(0, ge=0),
                     utilizador=Depends(exigir_perfil("administrador"))):
    """Últimos registos primeiro. Filtro opcional por ação (login, login_falhou, ...)."""
    garantir_tabela()
    return consultar("""
        SELECT a.id, a.acao, a.utilizador_id, u.nome AS utilizador_nome, a.email,
               a.detalhe, a.ip,
               to_char(a.criado_em AT TIME ZONE 'Europe/Lisbon',
                       'YYYY-MM-DD"T"HH24:MI:SS') AS criado_em
        FROM auditoria a
        LEFT JOIN utilizadores u ON u.id = a.utilizador_id
        WHERE (CAST(:acao AS TEXT) IS NULL OR a.acao = :acao)
        ORDER BY a.id DESC
        LIMIT :limite OFFSET :deslocamento
    """, acao=acao, limite=limite, deslocamento=deslocamento)