"""Quem está a fazer o pedido? Lê o token do cabeçalho Authorization."""
import jwt
from fastapi import Depends, HTTPException
from fastapi.security import HTTPAuthorizationCredentials, HTTPBearer
from app.database import consultar
from app.services.seguranca import ler_token

esquema = HTTPBearer(auto_error=False)


def utilizador_atual(credenciais: HTTPAuthorizationCredentials = Depends(esquema)):
    """Devolve {"id", "perfil"} do utilizador, ou erro 401 se não houver login válido.
    O token prova quem é; o perfil e o estado da conta vêm da base de dados, para que
    desativar uma conta ou mudar-lhe o perfil tenha efeito de imediato."""
    if credenciais is None:
        raise HTTPException(401, "Precisa de fazer login")
    try:
        dados = ler_token(credenciais.credentials)
    except jwt.PyJWTError:
        raise HTTPException(401, "Sessão inválida ou expirada")
    linha = consultar("SELECT perfil::text AS perfil, ativo FROM utilizadores WHERE id = :id",
                      id=int(dados["sub"]))
    if not linha or not linha[0]["ativo"]:
        raise HTTPException(401, "Conta inexistente ou desativada")
    return {"id": int(dados["sub"]), "perfil": linha[0]["perfil"]}


def exigir_perfil(*perfis):
    """Uso: Depends(exigir_perfil("gestor", "administrador")). Erro 403 se o perfil não servir."""
    def verificar(utilizador=Depends(utilizador_atual)):
        if utilizador["perfil"] not in perfis:
            raise HTTPException(403, "Sem permissão para esta operação")
        return utilizador
    return verificar
