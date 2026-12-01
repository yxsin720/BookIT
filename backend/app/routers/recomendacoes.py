import json
import logging
import time

from fastapi import APIRouter, Depends
from sqlalchemy import text

from app.database import engine
from app.schemas.reservas import PedidoRecomendacao
from app.services.alternativa import primeiro_livre
from app.services.ia_cliente import pedir_ia
from app.services.recursos import carregar_recursos, carregar_reservas
from app.services.sessao import utilizador_atual

router = APIRouter(prefix="/api", tags=["recomendações"])
log = logging.getLogger("bookit.recomendacoes")


def registar_recomendacao(utilizador_id, metodo, pedido, n_opcoes, tempo_ms):
    """Guarda em recomendacoes_log como foi respondido o pedido.
    Nunca pode fazer falhar a recomendação: se der erro, só fica no log."""
    try:
        with engine.begin() as bd:
            bd.execute(text("""
                INSERT INTO recomendacoes_log
                       (utilizador_id, metodo, pedido, n_opcoes, tempo_resposta_ms)
                VALUES (:uid, :metodo, CAST(:pedido AS jsonb), :n, :ms)
            """), {"uid": utilizador_id, "metodo": metodo,
                   "pedido": json.dumps(pedido), "n": n_opcoes, "ms": tempo_ms})
    except Exception:
        log.exception("Não foi possível registar a recomendação")


@router.post("/recomendacoes")
def recomendacoes(pedido: PedidoRecomendacao, utilizador=Depends(utilizador_atual)):
    # 1. Ir buscar à BD tudo o que a IA precisa
    recursos = carregar_recursos()
    reservas = carregar_reservas(pedido.data_inicio, pedido.data_fim)
    corpo = {"pedido": pedido.model_dump(), "recursos": recursos, "reservas": reservas}

    # 2. Pedir à IA (tenta ia-1, depois ia-2) e medir quanto demora
    t0 = time.perf_counter()
    resposta = pedir_ia("/recomendar", corpo)
    if resposta is not None:
        tempo_ms = round((time.perf_counter() - t0) * 1000)
        opcoes = resposta["opcoes"]
        registar_recomendacao(utilizador["id"], "csp", pedido.model_dump(),
                              len(opcoes), tempo_ms)
        return {"origem": "ia", "instancia_ia": resposta["instancia"], "opcoes": opcoes}

    # 3. Nenhuma IA respondeu: alternativa simples (só se mede o tempo do cálculo
    #    da alternativa, sem a espera pelas tentativas falhadas à IA)
    t0 = time.perf_counter()
    opcoes = primeiro_livre(pedido.model_dump(), recursos, reservas)
    tempo_ms = round((time.perf_counter() - t0) * 1000)
    registar_recomendacao(utilizador["id"], "primeiro_livre", pedido.model_dump(),
                          len(opcoes), tempo_ms)
    return {"origem": "primeiro_livre", "opcoes": opcoes}