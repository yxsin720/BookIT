from pydantic import BaseModel


class Indisponibilidade(BaseModel):
    """Período em que o recurso não pode ser usado (hora de Lisboa)."""
    inicio: str  # ex.: "2026-12-07T08:00:00"
    fim: str
    motivo: str = ""
    
class PedidoReatribuicao(BaseModel):
    """Qual a indisponibilidade cujas reservas afetadas queremos reatribuir."""
    indisponibilidade_id: int    