"""Falar com o serviço de IA, com tolerância a faltas (cenário C2)."""
import time

import httpx

from app.config import IA_URLS

# Um só cliente para toda a aplicação: reaproveita as ligações à IA
# em vez de abrir uma nova a cada pedido.
# connect=0.5: se uma cópia estiver desligada, desiste depressa e passa à seguinte
# (no Windows, uma ligação recusada pode demorar ~2 s a falhar).
cliente = httpx.Client(timeout=httpx.Timeout(3.0, connect=0.5))

# Quando uma cópia falha, deixamos de a tentar durante PAUSA_S segundos.
# Sem isto, com a ia-1 parada, TODOS os pedidos perdiam vários segundos a
# tentar a ia-1 antes de passarem à ia-2.
PAUSA_S = 15
em_pausa = {}  # url -> momento (time.monotonic) até ao qual a saltamos


def pedir_ia(caminho, corpo):
    """Tenta cada cópia da IA por ordem (ia-1, ia-2...). Devolve None se nenhuma responder."""
    for url in IA_URLS:
        if em_pausa.get(url, 0) > time.monotonic():
            continue  # falhou há pouco: não perde tempo com ela
        try:
            resposta = cliente.post(f"{url}{caminho}", json=corpo)
            resposta.raise_for_status()
            em_pausa.pop(url, None)  # voltou a responder
            return resposta.json()
        except httpx.HTTPError:
            em_pausa[url] = time.monotonic() + PAUSA_S  # esta falhou: salta-a por uns segundos
            continue  # tenta a próxima
    return None