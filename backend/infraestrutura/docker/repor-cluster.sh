#!/bin/bash
# Repõe a base de dados do BookIT depois de um teste de failover.
# Depois da promoção, a db-replica tem os dados mais recentes. Este script:
#   1. pára as APIs e o vigia (ninguém escreve durante a cópia)
#   2. guarda uma cópia (pg_dump) da db-replica em ~/bookit-backups
#   3. apaga os volumes do db, da db-replica e a marca do failover
#   4. arranca um db novo e carrega a cópia
#   5. arranca o resto: a réplica volta a clonar o db e o vigia volta a vigiar
# Uso (na pasta docker):  bash repor-cluster.sh
set -euo pipefail
cd "$(dirname "$0")"
C="docker compose -f dockercompose.yml"
PROJETO="bookit-db"

echo "== 1/5 Verificar se houve failover"
EM_REC=$($C exec -T db-replica sh -c 'psql -U "$POSTGRES_USER" -d "$POSTGRES_DB" -tAc "SELECT pg_is_in_recovery()"' | tr -d '[:space:]')
if [ "$EM_REC" != "f" ]; then
    echo "A db-replica ainda é réplica (resposta: '$EM_REC'). Não há nada a repor."
    exit 0
fi

echo "== 2/5 Parar APIs e vigia; guardar cópia da db-replica"
$C stop api-1 api-2 failover
mkdir -p "$HOME/bookit-backups"
COPIA="$HOME/bookit-backups/bookit-$(date +%Y%m%d-%H%M%S).sql"
$C exec -T db-replica sh -c 'pg_dump -U "$POSTGRES_USER" -d "$POSTGRES_DB" --clean --if-exists --no-owner' > "$COPIA"
[ -s "$COPIA" ] || { echo "ERRO: a cópia ficou vazia. Nada foi apagado."; exit 1; }
echo "Cópia guardada em $COPIA"

echo "== 3/5 Apagar db, db-replica e a marca do failover"
$C stop db db-replica
$C rm -f db db-replica failover
docker volume rm "${PROJETO}_bookit-db-data" "${PROJETO}_bookit-db-replica-data" "${PROJETO}_bookit-failover"

echo "== 4/5 Arrancar um db novo e carregar a cópia"
$C up -d --no-deps db
echo -n "À espera do db"
until $C exec -T db pg_isready -h 127.0.0.1 -q 2>/dev/null; do echo -n "."; sleep 2; done
echo
$C exec -T db sh -c 'psql -q -U "$POSTGRES_USER" -d "$POSTGRES_DB" -v ON_ERROR_STOP=1' < "$COPIA" > /dev/null \
    || { echo "ERRO ao carregar a cópia. Ela continua em $COPIA"; exit 1; }

# Garante que o utilizador da replicação existe (sem ele a réplica não copia o db).
$C exec -T db sh -c 'psql -U "$POSTGRES_USER" -d "$POSTGRES_DB" -tAc "SELECT 1 FROM pg_roles WHERE rolname='"'"'replicador'"'"'" | grep -q 1 \
    || echo "CREATE ROLE replicador WITH REPLICATION LOGIN PASSWORD '"'"'$REPLICADOR_PASSWORD'"'"';" | psql -U "$POSTGRES_USER" -d "$POSTGRES_DB"'

echo "== 5/5 Arrancar o resto (réplica, vigia, APIs)"
$C up -d
echo "Pronto. Confirma com: $C ps   e   $C logs failover"
