"""Caixa de reclamações: qualquer utilizador relata um problema numa sala; o gestor acompanha."""
from fastapi import APIRouter, Depends, HTTPException
from pydantic import BaseModel, Field
from sqlalchemy import text

from app.database import consultar, engine
from app.services.sessao import exigir_perfil, utilizador_atual

router = APIRouter(prefix="/api", tags=["problemas"])

CATEGORIAS = ("equipamento", "limpeza", "ruido", "temperatura", "outro")
ESTADOS = ("aberto", "em_analise", "resolvido")

CRIAR_TABELA = """
    CREATE TABLE IF NOT EXISTS problemas (
        id            BIGSERIAL PRIMARY KEY,
        utilizador_id BIGINT       NOT NULL REFERENCES utilizadores(id),
        recurso_id    BIGINT       NOT NULL REFERENCES recursos(id),
        categoria     VARCHAR(20)  NOT NULL CHECK (categoria IN
                      ('equipamento', 'limpeza', 'ruido', 'temperatura', 'outro')),
        descricao     VARCHAR(500) NOT NULL CHECK (length(trim(descricao)) >= 10),
        estado        VARCHAR(20)  NOT NULL DEFAULT 'aberto'
                      CHECK (estado IN ('aberto', 'em_analise', 'resolvido')),
        criado_em     TIMESTAMPTZ  NOT NULL DEFAULT now(),
        resolvido_em  TIMESTAMPTZ
    )
"""

SELECT_PROBLEMA = """
    SELECT p.id, p.recurso_id, r.nome AS recurso_nome, u.nome AS utilizador_nome,
           p.categoria, p.descricao, p.estado,
           to_char(p.criado_em AT TIME ZONE 'Europe/Lisbon', 'YYYY-MM-DD"T"HH24:MI') AS criado_em
    FROM problemas p
    JOIN recursos r ON r.id = p.recurso_id
    JOIN utilizadores u ON u.id = p.utilizador_id
"""

_tabela_pronta = False


def garantir_tabela():
    """Cria a tabela na primeira vez que é precisa, para a BD que já existe não ter de ser refeita.
    O bloqueio evita que duas instâncias da API a criem ao mesmo tempo."""
    global _tabela_pronta
    if _tabela_pronta:
        return
    with engine.begin() as bd:
        bd.execute(text("SELECT pg_advisory_xact_lock(748201)"))
        bd.execute(text(CRIAR_TABELA))
    _tabela_pronta = True


class NovoProblema(BaseModel):
    recurso_id: int
    categoria: str
    descricao: str = Field(max_length=500)


class MudarEstado(BaseModel):
    estado: str


@router.post("/problemas", status_code=201)
def relatar_problema(dados: NovoProblema, utilizador=Depends(utilizador_atual)):
    garantir_tabela()
    descricao = dados.descricao.strip()
    if dados.categoria not in CATEGORIAS:
        raise HTTPException(400, "Categoria inválida")
    if len(descricao) < 10:
        raise HTTPException(400, "Descreva o problema com pelo menos 10 caracteres")
    if not consultar("SELECT 1 FROM recursos WHERE id = :id", id=dados.recurso_id):
        raise HTTPException(404, "Recurso não encontrado")
    with engine.begin() as bd:
        novo_id = bd.execute(text("""
            INSERT INTO problemas (utilizador_id, recurso_id, categoria, descricao)
            VALUES (:uid, :rid, :cat, :desc) RETURNING id
        """), {"uid": utilizador["id"], "rid": dados.recurso_id,
               "cat": dados.categoria, "desc": descricao}).scalar()
    return consultar(SELECT_PROBLEMA + " WHERE p.id = :id", id=novo_id)[0]


@router.get("/problemas/meus")
def meus_problemas(utilizador=Depends(utilizador_atual)):
    garantir_tabela()
    return consultar(SELECT_PROBLEMA + " WHERE p.utilizador_id = :uid ORDER BY p.criado_em DESC",
                     uid=utilizador["id"])


@router.get("/problemas")
def todos_os_problemas(estado: str | None = None,
                       _=Depends(exigir_perfil("gestor", "administrador"))):
    garantir_tabela()
    if estado is not None and estado not in ESTADOS:
        raise HTTPException(400, "Estado inválido")
    filtro = " WHERE p.estado = :estado" if estado else ""
    parametros = {"estado": estado} if estado else {}
    return consultar(SELECT_PROBLEMA + filtro + " ORDER BY p.criado_em DESC", **parametros)


@router.patch("/problemas/{problema_id}")
def mudar_estado(problema_id: int, dados: MudarEstado,
                 _=Depends(exigir_perfil("gestor", "administrador"))):
    garantir_tabela()
    if dados.estado not in ESTADOS:
        raise HTTPException(400, "Estado inválido")
    with engine.begin() as bd:
        alterado = bd.execute(text("""
            UPDATE problemas
            SET estado = :estado,
                resolvido_em = CASE WHEN :estado = 'resolvido' THEN now() ELSE NULL END
            WHERE id = :id RETURNING id
        """), {"estado": dados.estado, "id": problema_id}).scalar()
    if alterado is None:
        raise HTTPException(404, "Problema não encontrado")
    return consultar(SELECT_PROBLEMA + " WHERE p.id = :id", id=problema_id)[0]