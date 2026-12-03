"""Compara a recomendação CSP (/recomendar) com a mais simples (/primeiro-livre).

Para cada cenário envia o MESMO pedido aos dois métodos e mede:
  - tempo de resposta (mediana de várias repetições)
  - custo da melhor opção, calculado pela MESMA função de custo da IA
    (menor = melhor), para a comparação ser justa.
Uso (dentro de backend/, com a IA a correr em :8001 e a BD ligada):
    python scripts/comparar_csp_vs_primeiro_livre.py
"""
import csv
import statistics
import sys
import time
from datetime import datetime
from pathlib import Path

import httpx

RAIZ = Path(__file__).resolve().parent.parent
sys.path.insert(0, str(RAIZ))          # para importar "app"
sys.path.insert(0, str(RAIZ / "ia"))   # para importar a função de custo da IA

from app.services.recursos import carregar_recursos, carregar_reservas
from custo import custo_total

IA = "http://localhost:8001"
REPETICOES = 5

# Cenários: o que muda é o tamanho do grupo, a duração, o período e o equipamento
CENARIOS = [
    {"nome": "2 pessoas, 30 min",        "n_pessoas": 2,  "duracao_min": 30,  "periodo": "qualquer", "equipamentos": []},
    {"nome": "4 pessoas, 1 h",           "n_pessoas": 4,  "duracao_min": 60,  "periodo": "qualquer", "equipamentos": []},
    {"nome": "4 pessoas, 1 h, manhã",    "n_pessoas": 4,  "duracao_min": 60,  "periodo": "manha",    "equipamentos": []},
    {"nome": "4 pessoas, 1 h, tarde",    "n_pessoas": 4,  "duracao_min": 60,  "periodo": "tarde",    "equipamentos": []},
    {"nome": "6 pessoas, 2 h",           "n_pessoas": 6,  "duracao_min": 120, "periodo": "qualquer", "equipamentos": []},
    {"nome": "4 pessoas, 1 h, projetor", "n_pessoas": 4,  "duracao_min": 60,  "periodo": "qualquer", "equipamentos": ["projetor"]},
    {"nome": "10 pessoas, 2 h",          "n_pessoas": 10, "duracao_min": 120, "periodo": "qualquer", "equipamentos": []},
]


def pedir(caminho, corpo):
    """Devolve (mediana do tempo em ms, lista de opções)."""
    tempos, opcoes = [], []
    for _ in range(REPETICOES):
        t0 = time.perf_counter()
        r = httpx.post(IA + caminho, json=corpo, timeout=30)
        tempos.append((time.perf_counter() - t0) * 1000)
        r.raise_for_status()
        opcoes = r.json()["opcoes"]
    return statistics.median(tempos), opcoes


def custo_da_melhor(opcoes, pedido, por_id, reservas):
    """Custo (função da IA) da primeira opção devolvida. None se não houver opções."""
    if not opcoes:
        return None
    o = opcoes[0]
    valor = (o["recurso_id"], datetime.fromisoformat(o["inicio"]))
    return custo_total(valor, pedido, por_id, reservas)


def descricao(opcoes):
    if not opcoes:
        return "-"
    o = opcoes[0]
    return f'{o["recurso_nome"]} {o["inicio"][5:16].replace("T", " ")}'


def main():
    recursos = carregar_recursos()
    reservas = carregar_reservas("2026-12-01", "2026-12-31")
    por_id = {r["id"]: r for r in recursos}
    tipo = recursos[0]["tipo"]

    linhas = []
    for c in CENARIOS:
        pedido = {
            "tipo": tipo, "n_pessoas": c["n_pessoas"], "duracao_min": c["duracao_min"],
            "data_inicio": "2026-12-28", "data_fim": "2026-12-30",
            "periodo": c["periodo"], "edificio": "", "equipamentos": c["equipamentos"],
            "n_sessoes": 1, "nao_antes": "",
        }
        corpo = {"pedido": pedido, "recursos": recursos, "reservas": reservas}
        ms_csp, op_csp = pedir("/recomendar", corpo)
        ms_pl, op_pl = pedir("/primeiro-livre", corpo)
        linhas.append({
            "cenario": c["nome"],
            "ms_csp": round(ms_csp), "ms_primeiro_livre": round(ms_pl),
            "custo_csp": custo_da_melhor(op_csp, pedido, por_id, reservas),
            "custo_primeiro_livre": custo_da_melhor(op_pl, pedido, por_id, reservas),
            "escolha_csp": descricao(op_csp), "escolha_primeiro_livre": descricao(op_pl),
        })

    # Tabela
    print(f'\n{"Cenário":28} {"CSP ms":>7} {"PL ms":>6} {"CSP custo":>10} {"PL custo":>9}  Escolhas (CSP | primeiro-livre)')
    for l in linhas:
        fmt = lambda x: "-" if x is None else f"{x:.2f}"
        print(f'{l["cenario"]:28} {l["ms_csp"]:>7} {l["ms_primeiro_livre"]:>6} '
              f'{fmt(l["custo_csp"]):>10} {fmt(l["custo_primeiro_livre"]):>9}  '
              f'{l["escolha_csp"]} | {l["escolha_primeiro_livre"]}')

    # Resumo
    comparaveis = [l for l in linhas if l["custo_csp"] is not None and l["custo_primeiro_livre"] is not None]
    if comparaveis:
        melhores = sum(1 for l in comparaveis if l["custo_csp"] < l["custo_primeiro_livre"])
        iguais = sum(1 for l in comparaveis if l["custo_csp"] == l["custo_primeiro_livre"])
        mediana_csp = statistics.median(l["custo_csp"] for l in comparaveis)
        mediana_pl = statistics.median(l["custo_primeiro_livre"] for l in comparaveis)
        print(f"\nCSP melhor em {melhores}/{len(comparaveis)} cenários (iguais: {iguais}).")
        print(f"Custo mediano: CSP {mediana_csp:.2f} vs primeiro-livre {mediana_pl:.2f} (menor = melhor).")
        print(f'Tempo médio: CSP {statistics.mean(l["ms_csp"] for l in linhas):.0f} ms vs '
              f'primeiro-livre {statistics.mean(l["ms_primeiro_livre"] for l in linhas):.0f} ms.')
    sem = [l["cenario"] for l in linhas if l["custo_csp"] is None or l["custo_primeiro_livre"] is None]
    if sem:
        print("Sem opções num dos métodos:", ", ".join(sem))

    # Guarda os números num CSV (para pôr na apresentação)
    saida = Path(__file__).with_name("resultados_comparacao.csv")
    with open(saida, "w", newline="", encoding="utf-8") as f:
        w = csv.DictWriter(f, fieldnames=list(linhas[0]))
        w.writeheader()
        w.writerows(linhas)
    print(f"\nGuardado em {saida.name}")


if __name__ == "__main__":
    main()