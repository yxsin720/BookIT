"""Teste de concorrência: 20 pedidos em simultâneo para a MESMA sala e hora.

Esperado: exatamente 1 reserva criada (201) e 19 recusados (409), porque a base de dados
tem uma restrição (EXCLUDE) que impede sobreposições, mesmo com vários pedidos ao mesmo tempo.
Verifica também a idempotência: repetir o pedido vencedor com a mesma chave devolve a mesma
reserva (200), sem criar outra.

Uso (dentro de backend/, com a API a correr):
    python scripts/teste_concorrencia.py                       # direto à API (:8000)
    python scripts/teste_concorrencia.py http://localhost:8080 # através do Nginx (2 cópias da API)
"""
import random
import sys
import threading
import uuid
from collections import Counter
from concurrent.futures import ThreadPoolExecutor
from datetime import date, timedelta

import httpx

BASE = sys.argv[1] if len(sys.argv) > 1 else "http://localhost:8000"
PEDIDOS = 20
RECURSO_ID = 1


def dia_util_aleatorio():
    """Um dia de semana em 2027, aleatório, para o teste poder repetir-se sem colidir."""
    d = date(2027, 1, 4) + timedelta(days=random.randrange(0, 300))
    while d.weekday() >= 5:
        d += timedelta(days=1)
    return d.isoformat()


def main():
    cliente = httpx.Client(base_url=BASE, timeout=30)
    login = cliente.post("/api/login", json={"email": "ana@bookit.pt", "password": "bookit123"})
    login.raise_for_status()
    cabecalhos = {"Authorization": f"Bearer {login.json()['token']}"}

    dia = dia_util_aleatorio()
    corpo = {"recurso_id": RECURSO_ID, "inicio": f"{dia}T10:00:00", "fim": f"{dia}T11:00:00",
             "n_pessoas": 2, "origem": "ia"}
    print(f"A disparar {PEDIDOS} pedidos em simultâneo para a sala {RECURSO_ID}, {dia} 10:00-11:00 ({BASE})")

    arranque = threading.Barrier(PEDIDOS)  # todos esperam, e arrancam ao mesmo tempo

    def pedir(_):
        chave = str(uuid.uuid4())  # cada pedido é "diferente" (chave diferente)
        arranque.wait()
        r = cliente.post("/api/reservas", json=corpo,
                         headers={**cabecalhos, "Idempotency-Key": chave})
        return chave, r.status_code, r.json()

    with ThreadPoolExecutor(max_workers=PEDIDOS) as pool:
        resultados = list(pool.map(pedir, range(PEDIDOS)))

    contagem = Counter(codigo for _, codigo, _ in resultados)
    print("Resultados:", dict(sorted(contagem.items())))

    vencedores = [(chave, resposta) for chave, codigo, resposta in resultados if codigo == 201]
    ok = contagem.get(201, 0) == 1 and contagem.get(409, 0) == PEDIDOS - 1

    # Idempotência: repetir o pedido vencedor (mesma chave) não pode criar outra reserva
    if vencedores:
        chave, original = vencedores[0]
        repetido = cliente.post("/api/reservas", json=corpo,
                                headers={**cabecalhos, "Idempotency-Key": chave})
        idem = repetido.status_code == 200 and repetido.json()["id"] == original["id"]
        print(f"Repetir o pedido vencedor: HTTP {repetido.status_code}, "
              f"mesma reserva: {repetido.json().get('id') == original['id']}")
        ok = ok and idem

    # Limpeza: cancela a reserva criada
    for _, resposta in vencedores:
        cliente.delete(f"/api/reservas/{resposta['id']}", headers=cabecalhos)

    print("\nPASSOU" if ok else "\nFALHOU")
    sys.exit(0 if ok else 1)


if __name__ == "__main__":
    main()