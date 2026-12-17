"""Lê as configurações das variáveis de ambiente (ficheiro .env)."""
import os
from dotenv import load_dotenv

load_dotenv()

DATABASE_URL = os.environ["DATABASE_URL"]
JWT_SECRET = os.environ.get("JWT_SECRET", "mudar-isto-em-producao")
IA_URLS = os.environ.get("IA_URLS", "http://127.0.0.1:8001").split(",")
INSTANCIA = os.environ.get("INSTANCIA", "api-local")

# Redis: partilha estado entre as duas APIs (ex.: limite de tentativas de login).
# O Docker já injeta esta variável; se estiver vazia, a app funciona sem Redis.
REDIS_URL = os.environ.get("REDIS_URL", "")

# Réplica da base de dados (só serve para mostrar o estado na página "Estado do sistema")
DATABASE_REPLICA_URL = os.environ.get("DATABASE_REPLICA_URL", "")

# Contentor "controlo": quem pára/arranca contentores. Se não estiver definido,
# a API funciona na mesma, só a página "Estado do sistema" fica sem esses dados.
CONTROLO_URL = os.environ.get("CONTROLO_URL", "")
CONTROLO_TOKEN = os.environ.get("CONTROLO_TOKEN", "")