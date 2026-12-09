"""Painel do gestor: números do dia, salas indisponíveis e reservas que a IA mudou de sala."""
from fastapi import APIRouter, Depends

from app.database import consultar
from app.services.sessao import exigir_perfil

router = APIRouter(prefix="/api", tags=["painel"])

# Datas em hora de Lisboa, no formato que o frontend já usa (2026-12-10T14:00)
LISBOA = """to_char({} AT TIME ZONE 'Europe/Lisbon', 'YYYY-MM-DD"T"HH24:MI')"""


@router.get("/painel")
def painel(_=Depends(exigir_perfil("gestor", "administrador"))):
    numeros = consultar("""
        SELECT (SELECT count(*) FROM reservas
                WHERE estado = 'confirmada' AND upper(periodo) > now()) AS reservas_ativas,
               (SELECT count(*) FROM reatribuicoes) AS reatribuicoes
    """)[0]

    # Indisponibilidades que ainda não acabaram (a decorrer ou marcadas para mais tarde)
    indisponiveis = consultar(f"""
        SELECT i.id, i.recurso_id, r.nome AS recurso_nome, i.motivo,
               {LISBOA.format("lower(i.periodo)")} AS inicio,
               {LISBOA.format("upper(i.periodo)")} AS fim,
               i.periodo @> now() AS agora
        FROM indisponibilidades i
        JOIN recursos r ON r.id = i.recurso_id
        WHERE upper(i.periodo) > now()
        ORDER BY lower(i.periodo)
    """)

    # As últimas reservas que a IA mudou de sala (ou que ficaram sem alternativa)
    reatribuicoes = consultar(f"""
        SELECT a.id, u.nome AS utilizador, sala_antiga.nome AS de, sala_nova.nome AS para,
               coalesce(i.motivo, '') AS motivo,
               {LISBOA.format("lower(antiga.periodo)")} AS inicio,
               {LISBOA.format("upper(antiga.periodo)")} AS fim
        FROM reatribuicoes a
        JOIN reservas antiga ON antiga.id = a.reserva_antiga_id
        JOIN utilizadores u ON u.id = antiga.utilizador_id
        JOIN recursos sala_antiga ON sala_antiga.id = antiga.recurso_id
        LEFT JOIN reservas nova ON nova.id = a.reserva_nova_id
        LEFT JOIN recursos sala_nova ON sala_nova.id = nova.recurso_id
        LEFT JOIN indisponibilidades i ON i.id = a.indisponibilidade_id
        ORDER BY a.criado_em DESC
        LIMIT 20
    """)

    return {
        "indicadores": {
            "reservas_ativas": numeros["reservas_ativas"],
            "recursos_indisponiveis": len({i["recurso_id"] for i in indisponiveis if i["agora"]}),
            "reatribuicoes": numeros["reatribuicoes"],
        },
        "indisponiveis": indisponiveis,
        "reatribuicoes": reatribuicoes,
    }
