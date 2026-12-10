from datetime import datetime

from custo import explicar
from dados_exemplo import PEDIDO, RECURSOS, RESERVAS
from recomendador import recomendar


def test_cada_opcao_traz_motivos():
    for opcao in recomendar(PEDIDO, RECURSOS, RESERVAS):
        assert len(opcao["motivos"]) >= 3


def test_motivos_da_melhor_opcao():
    # Sala 1.01, 4/11 às 14h: tarde, edifício A, 8 lugares para 6 pessoas, com projetor
    motivos = recomendar(PEDIDO, RECURSOS, RESERVAS)[0]["motivos"]
    assert "Dentro do período pedido (tarde)" in motivos
    assert "No edifício preferido (A)" in motivos
    assert "Capacidade adequada (2 lugares livres)" in motivos
    assert "Tem o equipamento pedido: projetor" in motivos
    assert "Sala sem outras reservas nesse dia" in motivos


def test_sala_grande_e_explicada():
    # A Sala 1.02 tem 30 lugares: 24 ficam vazios
    opcoes = recomendar(PEDIDO, RECURSOS, RESERVAS)
    sala_grande = next(o for o in opcoes if o["recurso_nome"] == "Sala 1.02")
    assert "Sala maior do que o necessário (24 lugares livres)" in sala_grande["motivos"]


def test_fora_do_periodo_diz_quantas_horas():
    # Pedido à tarde, mas a sessão começa às 12h00: fica 2 h fora da tarde (14h-18h)
    salas = {r["id"]: r for r in RECURSOS}
    motivos = explicar((1, datetime(2026, 11, 4, 12, 0)), PEDIDO, salas, RESERVAS)
    assert "Fora do período pedido (tarde) em 2 h" in motivos
