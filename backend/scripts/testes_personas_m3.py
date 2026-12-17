"""Personas simuladas e failover da IA do BookIT (Milestone 3).

Executa as tarefas das duas personas simuladas contra a API real e mede o tempo de cada tarefa
(soma dos pedidos HTTP), os códigos de resposta e os erros (respostas diferentes das esperadas).

  Persona 1 (estudante): grupo de 4 pessoas, 1 h, de preferência à tarde; conta ana@bookit.pt.
  Persona 2 (gestor de espaços): conta gestor@bookit.pt.

Tarefas (repetidas R vezes, cada repetição num dia útil diferente):
  T1  P1 pede sugestões e reserva a 1.ª opção                 esperado: 200 + 201
  T2  P1 lê os motivos da opção escolhida                     esperado: lista de motivos não vazia
  T3  P2 tenta reservar a mesma sala à mesma hora             esperado: 409; depois pede novas opções e reserva: 200 + 201
  T4  P2 marca a sala de P1 indisponível e pede a reatribuição esperado: 201 + 200, reserva de P1 reatribuída

Uso:  python testes_personas_m3.py personas     |   python testes_personas_m3.py failover
Variáveis: BOOKIT_API (por defeito http://localhost:8000/api), R (repetições, por defeito 5), OFFSET (dias).
'failover' pede que pare/arranque as cópias da IA quando o script indicar (Enter para continuar).
"""
import os, statistics, sys, time, uuid
from datetime import date, timedelta
import httpx

API = os.environ.get("BOOKIT_API", "http://localhost:8000/api")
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


def pedido(dia, n=4, dur=60):
    return {"tipo": "sala", "n_pessoas": n, "duracao_min": dur, "data_inicio": dia, "data_fim": dia,
            "periodo": "tarde", "edificio": "", "equipamentos": [], "n_sessoes": 1}


def chamar(metodo, url, **kw):
    t = time.perf_counter()
    r = c.request(metodo, f"{API}{url}", **kw)
    return r, (time.perf_counter() - t) * 1000


def reservar(h, o, n):
    return chamar("POST", "/reservas", headers={**h, "Idempotency-Key": str(uuid.uuid4())},
                  json={"recurso_id": o["recurso_id"], "inicio": o["inicio"], "fim": o["fim"],
                        "n_pessoas": n, "origem": "ia"})


def personas():
    p1, p2 = entrar("ana@bookit.pt"), entrar("gestor@bookit.pt")
    reps, off = int(os.environ.get("R", "5")), int(os.environ.get("OFFSET", "20"))
    res = {k: {"ms": [], "erros": 0, "codigos": []} for k in ("T1", "T2", "T3", "T4")}
    for i in range(reps):
        dia = dia_util(off + 2 * i)
        # T1
        r1, a = chamar("POST", "/recomendacoes", headers=p1, json=pedido(dia))
        o = r1.json()["opcoes"][0]
        r2, b = reservar(p1, o, 4)
        res["T1"]["ms"].append(a + b); res["T1"]["codigos"] += [r1.status_code, r2.status_code]
        res["T1"]["erros"] += (r1.status_code != 200) + (r2.status_code != 201)
        # T2 (os motivos já vêm na resposta de T1; mede-se um novo pedido e a leitura)
        r3, a = chamar("POST", "/recomendacoes", headers=p1, json=pedido(dia))
        mot = next((x.get("motivos") for x in r3.json()["opcoes"]), None)
        res["T2"]["ms"].append(a); res["T2"]["codigos"].append(r3.status_code)
        res["T2"]["erros"] += (r3.status_code != 200) + (not mot)
        if i == 0:
            print("Exemplo de motivos:", mot)
        # T3
        r4, a = reservar(p2, o, 4)
        r5, b = chamar("POST", "/recomendacoes", headers=p2, json=pedido(dia))
        o2 = r5.json()["opcoes"][0]
        r6, d = reservar(p2, o2, 4)
        res["T3"]["ms"].append(a + b + d); res["T3"]["codigos"] += [r4.status_code, r5.status_code, r6.status_code]
        res["T3"]["erros"] += (r4.status_code != 409) + (r5.status_code != 200) + (r6.status_code != 201)
        # T4
        r7, a = chamar("POST", f"/recursos/{o['recurso_id']}/indisponibilidade", headers=p2,
                       json={"inicio": f"{dia}T08:00:00", "fim": f"{dia}T22:00:00", "motivo": "Persona 2: avaria"})
        r8, b = chamar("POST", "/reatribuicoes", headers=p2, json={"indisponibilidade_id": r7.json()["id"]})
        j = r8.json()
        movida = any(x.get("reserva_id") == r2.json().get("id") for x in j.get("reatribuidas", []))
        res["T4"]["ms"].append(a + b); res["T4"]["codigos"] += [r7.status_code, r8.status_code]
        res["T4"]["erros"] += (r7.status_code != 201) + (r8.status_code != 200) + (not movida)
        print(f"rep {i + 1} ({dia}): sala {o['recurso_nome']} | T3 409->{o2['recurso_nome']} | "
              f"T4 reatribuídas {len(j.get('reatribuidas', []))}, sem alternativa {len(j.get('sem_alternativa', []))}")
    for k, v in res.items():
        print(f"{k}: mediana {statistics.median(v['ms']):.1f} ms (mín {min(v['ms']):.1f}, máx {max(v['ms']):.1f}) | "
              f"erros {v['erros']} | códigos {sorted(set(v['codigos']))}")


def serie(h, ped, n):
    out = []
    for _ in range(n):
        r, ms = chamar("POST", "/recomendacoes", headers=h, json=ped)
        out.append((ms, r.json()["origem"], r.json().get("instancia_ia")))
    return out


def resumo(nome, s):
    ms = [x[0] for x in s]
    origens = sorted({f"{x[1]}/{x[2]}" for x in s})
    print(f"{nome}: 1.º {ms[0]:.1f} ms | seguintes mediana {statistics.median(ms[1:]):.1f}, máx {max(ms[1:]):.1f} ms | {origens}")


def failover():
    h, ped = entrar("ana@bookit.pt"), pedido(dia_util(40))
    serie(h, ped, 5)
    resumo("Duas cópias ativas", serie(h, ped, 31))
    input("Pare a ia-1 e carregue Enter... ")
    resumo("ia-1 parada", serie(h, ped, 31))
    print("A aguardar 16 s (fim da pausa da ia-1)..."); time.sleep(16)
    resumo("ia-1 parada, depois da pausa de 15 s", serie(h, ped, 31))
    input("Pare também a ia-2 e carregue Enter... ")
    resumo("ia-1 e ia-2 paradas", serie(h, ped, 31))
    input("Arranque a ia-1 e a ia-2 e carregue Enter... ")
    print("A aguardar 16 s..."); time.sleep(16)
    resumo("Cópias recuperadas", serie(h, ped, 31))


if __name__ == "__main__":
    {"personas": personas, "failover": failover}.get(sys.argv[1] if len(sys.argv) > 1 else "",
                                                     lambda: print(__doc__))()
