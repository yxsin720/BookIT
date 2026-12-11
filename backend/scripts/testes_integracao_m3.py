"""Testes de integração da IA do BookIT (Milestone 3).

Corre contra a API já a funcionar (por defeito o Nginx do Docker, em http://localhost:8080/api).
Precisa de:  pip install httpx
Contas de teste (criar_dados.py): ana@bookit.pt, gestor@bookit.pt, admin@bookit.pt, password bookit123.

Uso:
  python testes_integracao_m3.py latencia       # N pedidos de recomendação (tempo mín/mediana/média/máx)
  python testes_integracao_m3.py medir          # 1.º pedido + 30 seguintes. Pare ia-1 / ia-2 antes (docker compose stop ia-1)
  python testes_integracao_m3.py conflito       # 409, idempotência e 20 pedidos simultâneos
  python testes_integracao_m3.py reatribuicao   # sala indisponível -> IA reatribui (cria reservas de teste!)

Variáveis opcionais: BOOKIT_API (URL base), N (número de pedidos em 'latencia').
Atenção: 'conflito' e 'reatribuicao' criam reservas e uma indisponibilidade na base de dados.
"""
import collections, concurrent.futures as cf, os, statistics, sys, time, uuid
from datetime import date, timedelta
import httpx

API = os.environ.get("BOOKIT_API", "http://localhost:8080/api")
c = httpx.Client(timeout=30)


def entrar(email):
    r = c.post(f"{API}/login", json={"email": email, "password": "bookit123"})
    r.raise_for_status()
    return {"Authorization": "Bearer " + r.json()["token"]}


def dia_util(n):
    d = date.today() + timedelta(days=n)
    while d.weekday() >= 5:
        d += timedelta(days=1)
    return d.isoformat()


def pedido(dia):
    return {"tipo": "sala", "n_pessoas": 6, "duracao_min": 120, "data_inicio": dia, "data_fim": dia,
            "periodo": "tarde", "edificio": "", "equipamentos": [], "n_sessoes": 1}


def recomendar(h, ped):
    t = time.perf_counter()
    r = c.post(f"{API}/recomendacoes", json=ped, headers=h)
    return (time.perf_counter() - t) * 1000, r.status_code, r.json()


def estat(ms):
    return f"min {min(ms):.1f} | mediana {statistics.median(ms):.1f} | média {statistics.mean(ms):.1f} | máx {max(ms):.1f} ms"


def reservar(h, recurso_id, ini, fim, n, chave=None):
    return c.post(f"{API}/reservas", headers={**h, "Idempotency-Key": chave or str(uuid.uuid4())},
                  json={"recurso_id": recurso_id, "inicio": ini, "fim": fim, "n_pessoas": n, "origem": "ia"})


def latencia():
    h, ped = entrar("ana@bookit.pt"), pedido(dia_util(3))
    n = int(os.environ.get("N", "100"))
    for _ in range(5):
        recomendar(h, ped)  # aquecimento
    r = [recomendar(h, ped) for _ in range(n)]
    print(f"N = {n}:", estat([x[0] for x in r]))
    print("origens:", collections.Counter(x[2]["origem"] for x in r),
          "| instâncias:", collections.Counter(str(x[2].get("instancia_ia")) for x in r))


def medir():
    h, ped = entrar("ana@bookit.pt"), pedido(dia_util(3))
    ms, s, j = recomendar(h, ped)
    print(f"1.º pedido: {ms:.1f} ms | origem {j['origem']} | instância {j.get('instancia_ia')}")
    r = [recomendar(h, ped) for _ in range(30)]
    print("30 seguintes:", estat([x[0] for x in r]))
    print("origens:", collections.Counter(x[2]["origem"] for x in r),
          "| instâncias:", collections.Counter(str(x[2].get("instancia_ia")) for x in r))


def conflito():
    ana, bruno = entrar("ana@bookit.pt"), None
    try:
        bruno = entrar("bruno@bookit.pt")
    except Exception:
        print("Sem utilizador bruno@bookit.pt: use o registo para criar um 2.º utilizador (password bookit123).")
        return
    dia = dia_util(5)
    _, _, j = recomendar(ana, pedido(dia))
    o = j["opcoes"][0] if "opcoes" in j else None
    chave = "m3-ana-" + str(uuid.uuid4())
    r1 = reservar(ana, o["recurso_id"], o["inicio"], o["fim"], 6, chave)
    r2 = reservar(ana, o["recurso_id"], o["inicio"], o["fim"], 6, chave)
    print("Mesma chave repetida pela Ana:", r2.status_code, "(200 = devolve a mesma reserva, sem duplicar)")
    r3 = reservar(bruno, o["recurso_id"], o["inicio"], o["fim"], 6)
    print("Ana reserva:", r1.status_code, "| Bruno, mesma sala e hora:", r3.status_code, r3.json())
    # concorrência: 20 pedidos simultâneos para outra hora livre
    salas = c.get(f"{API}/recursos", headers=ana).json()
    sala = next(s for s in salas if s["capacidade"] >= 4)
    d2 = dia_util(6)
    def go(i):
        h = ana if i % 2 == 0 else bruno
        return httpx.Client(timeout=30).post(
            f"{API}/reservas", headers={**h, "Idempotency-Key": f"m3-conc-{uuid.uuid4()}"},
            json={"recurso_id": sala["id"], "inicio": f"{d2}T10:00:00", "fim": f"{d2}T11:00:00",
                  "n_pessoas": 4, "origem": "ia"}).status_code
    with cf.ThreadPoolExecutor(20) as ex:
        print("20 pedidos simultâneos:", dict(collections.Counter(ex.map(go, range(20)))))


def reatribuicao():
    ana, gestor = entrar("ana@bookit.pt"), entrar("gestor@bookit.pt")
    salas = [s for s in c.get(f"{API}/recursos", headers=gestor).json() if s.get("tipo", "sala") == "sala"]
    salas.sort(key=lambda s: s["capacidade"], reverse=True)
    grande = salas[0]
    dia = dia_util(8)
    codigos = [reservar(ana, grande["id"], f"{dia}T14:00:00", f"{dia}T16:00:00", 4).status_code,
               reservar(ana, grande["id"], f"{dia}T16:00:00", f"{dia}T18:00:00", 4).status_code,
               reservar(ana, grande["id"], f"{dia}T10:00:00", f"{dia}T12:00:00", grande["capacidade"]).status_code]
    print("Reservas de teste na", grande["nome"], codigos, "(a 3.ª ocupa toda a capacidade: não deve haver alternativa)")
    ind = c.post(f"{API}/recursos/{grande['id']}/indisponibilidade", headers=gestor,
                 json={"inicio": f"{dia}T08:00:00", "fim": f"{dia}T20:00:00", "motivo": "Teste M3"}).json()
    t = time.perf_counter()
    r = c.post(f"{API}/reatribuicoes", headers=gestor, json={"indisponibilidade_id": ind["id"]})
    ms = (time.perf_counter() - t) * 1000
    j = r.json()
    print(f"Reatribuição: HTTP {r.status_code} em {ms:.1f} ms | afetadas {len(ind['afetadas'])} | "
          f"reatribuídas {len(j.get('reatribuidas', []))} | sem alternativa {len(j.get('sem_alternativa', []))} | {j if r.status_code != 200 else ''}")


if __name__ == "__main__":
    {"latencia": latencia, "medir": medir, "conflito": conflito, "reatribuicao": reatribuicao}.get(
        sys.argv[1] if len(sys.argv) > 1 else "", lambda: print(__doc__))()
