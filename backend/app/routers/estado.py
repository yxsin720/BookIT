"""Estado do sistema: ver os contentores e pará-los/arrancá-los (só o administrador).

A API não fala com o Docker. Pede tudo ao contentor "controlo", com um segredo.
"""
import httpx
import jwt
from fastapi import APIRouter, BackgroundTasks, Depends, HTTPException, Query
from sqlalchemy import create_engine, text
from sqlalchemy.exc import SQLAlchemyError

from app.config import (CONTROLO_TOKEN, CONTROLO_URL, DATABASE_REPLICA_URL,
                        INSTANCIA)
from app.database import consultar
from app.services.seguranca import ler_token
from app.services.sessao import esquema
from app.services.auditoria import registar

router = APIRouter(prefix="/api", tags=["estado do sistema"])


def so_administrador(credenciais=Depends(esquema)):
    """Só o administrador pode ver e controlar o sistema.

    Aqui o perfil vem do token de sessão e NÃO da base de dados (ao contrário do
    resto da API). Assim a página continua a funcionar com a base de dados parada,
    que é quando mais faz falta, por exemplo para a voltar a arrancar.
    """
    if credenciais is None:
        raise HTTPException(401, "Precisa de fazer login")
    try:
        dados = ler_token(credenciais.credentials)
    except jwt.PyJWTError:
        raise HTTPException(401, "Sessão inválida ou expirada")
    if dados.get("perfil") != "administrador":
        raise HTTPException(403, "Sem permissão para esta operação")
    return {"id": int(dados["sub"]), "perfil": dados["perfil"]}


# Todas as rotas desta página (ver, logs, parar/arrancar) são só do administrador
VER_E_CONTROLAR = so_administrador

ACOES = ("parar", "arrancar", "reiniciar")

# Ligação à réplica (criada só se houver DATABASE_REPLICA_URL)
engine_replica = None
if DATABASE_REPLICA_URL:
    engine_replica = create_engine(
        DATABASE_REPLICA_URL.replace("postgresql://", "postgresql+psycopg2://", 1),
        pool_pre_ping=True, connect_args={"connect_timeout": 2})


def falar_com_controlo(metodo, caminho, espera=30):
    """Faz um pedido ao contentor controlo. Lança erro HTTP se não resultar."""
    if not CONTROLO_URL:
        raise HTTPException(503, "O contentor controlo não está configurado")
    try:
        resposta = httpx.request(metodo, CONTROLO_URL + caminho, timeout=espera,
                                 headers={"X-Controlo-Token": CONTROLO_TOKEN})
    except httpx.HTTPError:
        raise HTTPException(503, "O contentor controlo não responde")
    if resposta.status_code >= 400:
        try:
            mensagem = resposta.json().get("erro", "Erro no controlo")
        except ValueError:
            mensagem = "Erro no controlo"
        raise HTTPException(resposta.status_code if resposta.status_code in (400, 404) else 502,
                            mensagem)
    return resposta.json()


def estado_da_base_de_dados():
    """Pergunta ao principal pela réplica e à própria réplica se responde e se foi promovida."""
    resultado = {"principal": False, "replica_ligada": False, "atraso_bytes": None,
                 "replica_responde": False, "replica_promovida": False}
    try:
        linhas = consultar("""
            SELECT state, pg_wal_lsn_diff(pg_current_wal_lsn(), replay_lsn)::bigint AS atraso
            FROM pg_stat_replication
        """)
        resultado["principal"] = True
        streaming = [l for l in linhas if l["state"] == "streaming"]
        resultado["replica_ligada"] = bool(streaming)
        if streaming:
            resultado["atraso_bytes"] = streaming[0]["atraso"]
    except SQLAlchemyError:
        pass
    if engine_replica is not None:
        try:
            with engine_replica.connect() as ligacao:
                em_recuperacao = ligacao.execute(text("SELECT pg_is_in_recovery()")).scalar()
                resultado["replica_responde"] = True
                # Depois do failover a réplica sai do modo de recuperação: passou a primária
                resultado["replica_promovida"] = not em_recuperacao
        except SQLAlchemyError:
            pass
    return resultado


@router.get("/estado")
def estado_do_sistema(utilizador=Depends(VER_E_CONTROLAR)):
    """Estado de cada contentor, mais a base de dados e a réplica."""
    try:
        servicos = falar_com_controlo("GET", "/estado", espera=5)["servicos"]
        controlo_ok = True
    except HTTPException:
        servicos, controlo_ok = [], False
    return {
        "instancia": INSTANCIA,  # que API respondeu (muda quando o nginx alterna)
        "controlo_ok": controlo_ok,
        "servicos": servicos,
        "base_de_dados": estado_da_base_de_dados(),
    }


@router.get("/estado/{servico}/logs")
def logs_do_servico(servico: str, linhas: int = Query(30, ge=1, le=200),
                    utilizador=Depends(VER_E_CONTROLAR)):
    return falar_com_controlo("GET", f"/logs/{servico}?linhas={linhas}", espera=10)


@router.post("/estado/{servico}/{acao}")
def controlar_servico(servico: str, acao: str, fundo: BackgroundTasks,
                      utilizador=Depends(VER_E_CONTROLAR)):
    """Para, arranca ou reinicia um serviço."""
    if acao not in ACOES:
        raise HTTPException(400, "Ação inválida (use parar, arrancar ou reiniciar)")
    registar("contentor_" + acao, utilizador_id=utilizador["id"], detalhe={"servico": servico})
    caminho = f"/acao/{servico}/{acao}"
    if servico == INSTANCIA:
        # Esta API está a parar-se a si própria: responde primeiro e só depois executa,
        # senão a resposta perdia-se no meio.
        fundo.add_task(falar_com_controlo, "POST", caminho)
        return {"servico": servico, "aceite": True}
    return falar_com_controlo("POST", caminho)