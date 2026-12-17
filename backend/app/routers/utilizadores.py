from typing import Literal

from fastapi import APIRouter, Depends, HTTPException, Query
from pydantic import BaseModel
from sqlalchemy import text
from sqlalchemy.exc import DBAPIError

from app.database import consultar, engine
from app.services.sessao import exigir_perfil

router = APIRouter(prefix="/api", tags=["utilizadores (administração)"])

CAMPOS = """id, nome, email, perfil::text AS perfil, ativo,
            to_char(criado_em AT TIME ZONE 'Europe/Lisbon', 'YYYY-MM-DD"T"HH24:MI') AS criado_em"""


class AlterarUtilizador(BaseModel):
    perfil: Literal["utilizador", "gestor", "administrador"] | None = None
    ativo: bool | None = None


@router.get("/utilizadores")
def listar_utilizadores(
    perfil: str | None = None,
    ativo: bool | None = None,
    q: str | None = Query(None, description="procura no nome ou no email"),
    admin=Depends(exigir_perfil("administrador")),
):
    condicoes, parametros = [], {}
    if perfil:
        condicoes.append("perfil::text = :perfil")
        parametros["perfil"] = perfil
    if ativo is not None:
        condicoes.append("ativo = :ativo")
        parametros["ativo"] = ativo
    if q:
        condicoes.append("(nome ILIKE :q OR email ILIKE :q)")
        parametros["q"] = f"%{q}%"
    where = ("WHERE " + " AND ".join(condicoes)) if condicoes else ""
    return consultar(f"SELECT {CAMPOS} FROM utilizadores {where} ORDER BY id", **parametros)


@router.patch("/utilizadores/{utilizador_id}")
def alterar_utilizador(utilizador_id: int, dados: AlterarUtilizador,
                       admin=Depends(exigir_perfil("administrador"))):
    if dados.perfil is None and dados.ativo is None:
        raise HTTPException(400, "Indique o perfil e/ou o estado (ativo)")
    if utilizador_id == admin["id"] and (dados.ativo is False
                                          or (dados.perfil and dados.perfil != "administrador")):
        raise HTTPException(400, "Não pode desativar nem despromover a sua própria conta")

    campos, parametros = [], {"id": utilizador_id}
    if dados.perfil is not None:
        campos.append("perfil = CAST(:perfil AS perfil_utilizador)")
        parametros["perfil"] = dados.perfil
    if dados.ativo is not None:
        campos.append("ativo = :ativo")
        parametros["ativo"] = dados.ativo

    try:
        with engine.begin() as bd:
            linha = bd.execute(text(
                f"UPDATE utilizadores SET {', '.join(campos)} WHERE id = :id RETURNING {CAMPOS}"
            ), parametros).mappings().first()
    except DBAPIError as erro:
        if getattr(erro.orig, "pgcode", None) == "22P02":  # valor inválido para o enum
            raise HTTPException(400, "Perfil inválido")
        raise
    if linha is None:
        raise HTTPException(404, "Utilizador não encontrado")
    return dict(linha)