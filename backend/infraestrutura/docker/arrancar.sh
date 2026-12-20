#!/bin/bash
# Arranca o BookIT completo (13 contentores) numa cópia nova do repositório.
#   1. cria o .env a partir de backend/.env.exemplo, se ainda não existir,
#      com um JWT_SECRET e um CONTROLO_TOKEN novos (cada pessoa tem os seus)
#   2. gera o certificado HTTPS de desenvolvimento, se ainda não existir
#   3. constrói e arranca os contentores
#   4. cria os dados de exemplo (salas, material e contas de teste) e mostra o estado
# O .env e o certificado que já existirem não são alterados. Os dados de
# exemplo podem ser criados várias vezes sem duplicar nada (as reservas ficam).
#
# Uso, a partir da raiz do repositório:
#   bash backend/infraestrutura/docker/arrancar.sh
#   Windows: & "C:\Program Files\Git\bin\bash.exe" backend/infraestrutura/docker/arrancar.sh
set -euo pipefail

cd "$(dirname "$0")"
EXEMPLO="../../.env.exemplo"
CERTS="../nginx/certs"
COMPOSE="docker compose -f dockercompose.yml"

if ! command -v docker >/dev/null 2>&1; then
  echo "[arrancar] Não encontrei o Docker. Instale o Docker Desktop e tente outra vez."
  exit 1
fi
if ! docker info >/dev/null 2>&1; then
  echo "[arrancar] O Docker não está a correr. Abra o Docker Desktop e tente outra vez."
  exit 1
fi

segredo() {
  if command -v openssl >/dev/null 2>&1; then
    openssl rand -hex 24
  else
    LC_ALL=C tr -dc 'a-f0-9' < /dev/urandom | head -c 48
  fi
}

# 1. .env
if [ -f .env ]; then
  echo "[arrancar] .env já existe: fica como está."
else
  cp "$EXEMPLO" .env
  sed -i.bak \
    -e "s/^JWT_SECRET=.*/JWT_SECRET=$(segredo)/" \
    -e "s/^CONTROLO_TOKEN=.*/CONTROLO_TOKEN=$(segredo)/" .env
  rm -f .env.bak
  echo "[arrancar] criei o .env com um JWT_SECRET e um CONTROLO_TOKEN novos."
  echo "[arrancar] As passwords da BD são as do exemplo: troque-as antes de usar fora do ambiente local."
fi

# 2. certificado HTTPS (autoassinado, para localhost)
if [ -f "$CERTS/bookit.crt" ] && [ -f "$CERTS/bookit.key" ]; then
  echo "[arrancar] certificado HTTPS já existe: fica como está."
else
  mkdir -p "$CERTS"
  # No Git Bash (Windows) o Docker precisa do caminho em formato C:/...
  CERTS_ABS="$(cd "$CERTS" && (pwd -W 2>/dev/null || pwd))"
  echo "[arrancar] a gerar o certificado HTTPS de desenvolvimento..."
  MSYS_NO_PATHCONV=1 docker run --rm -v "$CERTS_ABS:/certs" alpine/openssl req -x509 -nodes \
    -newkey rsa:2048 -days 365 -addext "subjectAltName=DNS:localhost,IP:127.0.0.1" \
    -keyout /certs/bookit.key -out /certs/bookit.crt -subj "/CN=localhost"
fi

# 3. contentores
echo "[arrancar] a construir e arrancar os contentores (a primeira vez demora alguns minutos)..."
$COMPOSE up -d --build

# 4. dados de exemplo (salas, material e contas de teste); pode correr várias vezes
echo "[arrancar] à espera que a API fique pronta..."
estado=""
for _ in $(seq 1 60); do
  estado="$(docker inspect -f '{{.State.Health.Status}}' bookit-api-1 2>/dev/null || true)"
  [ "$estado" = "healthy" ] && break
  sleep 3
done
if [ "$estado" = "healthy" ] && docker exec bookit-api-1 python -m app.criar_dados; then
  echo "[arrancar] contas de teste: ana@bookit.pt (utilizador), gestor@bookit.pt (gestor), admin@bookit.pt (administrador)"
else
  echo "[arrancar] Não consegui criar os dados de exemplo. Quando a API estiver pronta, corra:"
  echo "           docker exec bookit-api-1 python -m app.criar_dados"
fi

$COMPOSE ps
echo
echo "[arrancar] Pronto: https://localhost:8443"
echo "[arrancar] O browser avisa que o certificado é autoassinado: Avançado -> Continuar."
