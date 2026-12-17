"""Registo de auditoria: quem fez o quê, quando e de onde."""
import json
import logging

from fastapi import Request
from sqlalchemy import text

from app.database import engine

log = logging.getLogger("auditoria")

CRIAR_TABELA = """
    CREATE TABLE IF NOT EXISTS auditoria (
        id            BIGSERIAL PRIMARY KEY,
        criado_em     TIMESTAMPTZ  NOT NULL DEFAULT now(),
        utilizador_id BIGINT       REFERENCES utilizadores(id) ON DELETE SET NULL,
        email         VARCHAR(255),
        acao          VARCHAR(50)  NOT NULL,
        detalhe       JSONB,
        ip            VARCHAR(45)
    )
"""

_tabela_pronta = False


def garantir_tabela():
    """Cria a tabela na primeira vez que é precisa (a BD que já existe não tem de ser refeita).
    O bloqueio evita que duas instâncias da API a criem ao mesmo tempo."""
    global _tabela_pronta
    if _tabela_pronta:
        return
    with engine.begin() as bd:
        bd.execute(text("SELECT pg_advisory_xact_lock(748202)"))
        bd.execute(text(CRIAR_TABELA))
        bd.execute(text("CREATE INDEX IF NOT EXISTS auditoria_criado_em_idx "
                        "ON auditoria (criado_em DESC)"))
    _tabela_pronta = True


def ip_do_pedido(pedido: Request):
    """IP de quem fez o pedido. Atrás do Nginx, vem no cabeçalho X-Forwarded-For."""
    reencaminhado = pedido.headers.get("x-forwarded-for")
    if reencaminhado:
        return reencaminhado.split(",")[0].strip()[:45]
    return pedido.client.host if pedido.client else None


def registar(acao, utilizador_id=None, email=None, detalhe=None, ip=None):
    """Guarda uma linha de auditoria. Nunca estraga o pedido: se falhar, só fica no log."""
    try:
        garantir_tabela()
        with engine.begin() as bd:
            bd.execute(text("""
                INSERT INTO auditoria (utilizador_id, email, acao, detalhe, ip)
                VALUES (:uid, :email, :acao, CAST(:detalhe AS JSONB), :ip)
            """), {"uid": utilizador_id, "email": email, "acao": acao,
                   "detalhe": json.dumps(detalhe) if detalhe is not None else None,
                   "ip": ip})
    except Exception:
        log.exception("Não consegui registar a ação de auditoria %s", acao)