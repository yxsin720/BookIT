#!/bin/sh
# Arranque da réplica: na primeira vez clona o primário; nas seguintes
# apenas arranca o Postgres em modo "hot standby".
set -e

: "${PRIMARY_HOST:=db}"
: "${REPLICADOR_USER:=replicador}"

export PGPASSWORD="$REPLICADOR_PASSWORD"

# Volta ao normal depois de um failover: esta réplica tinha passado a primária e o db antigo,
# ao arrancar, pô-la só de leitura (default_transaction_read_only) e copiou-lhe os dados.
# Agora o db volta a ser o primário: apagam-se os dados daqui e clona-se outra vez o db.
if [ -s "$PGDATA/PG_VERSION" ] && [ ! -f "$PGDATA/standby.signal" ] \
        && grep -q "default_transaction_read_only" "$PGDATA/postgresql.auto.conf" 2>/dev/null; then
    echo "[replica] o db voltou a ser o primário: a voltar a ser réplica dele..."
    until [ "$(psql -h "$PRIMARY_HOST" -p 5432 -U "$REPLICADOR_USER" -d "$POSTGRES_DB" \
                 -tAc 'SELECT pg_is_in_recovery()' 2>/dev/null | tr -d '[:space:]')" = "f" ]; do
        echo "[replica] à espera que o db aceite escritas..."
        sleep 2
    done
    find "$PGDATA" -mindepth 1 -maxdepth 1 -exec rm -rf {} +
fi

if [ ! -s "$PGDATA/PG_VERSION" ]; then
    echo "[replica] PGDATA vazio: a clonar o primário '$PRIMARY_HOST'..."

    mkdir -p "$PGDATA"
    find "$PGDATA" -mindepth 1 -maxdepth 1 -exec rm -rf {} +
    chown postgres:postgres "$PGDATA"
    chmod 700 "$PGDATA"

    # Espera que o primário aceite ligações antes de copiar.
    until pg_isready -h "$PRIMARY_HOST" -p 5432 -q; do
        echo "[replica] à espera do primário..."
        sleep 2
    done

    su-exec postgres pg_basebackup \
        -h "$PRIMARY_HOST" -p 5432 -U "$REPLICADOR_USER" \
        -D "$PGDATA" -Fp -Xs -c fast -P -w

    # Ligação ao primário (com password, para reconectar sozinha).
    su-exec postgres sh -c "cat >> '$PGDATA/postgresql.auto.conf' <<EOF
primary_conninfo = 'host=$PRIMARY_HOST port=5432 user=$REPLICADOR_USER password=$REPLICADOR_PASSWORD'
EOF"

    # Marca este nó como standby: arranca em recuperação contínua.
    su-exec postgres touch "$PGDATA/standby.signal"

    echo "[replica] clonagem concluída."
fi

# Depois de um failover esta réplica passa a primária e o db antigo copia-a ao arrancar.
# Para isso tem de aceitar ligações de replicação do utilizador "replicador".
if ! grep -q "^host *replication *replicador" "$PGDATA/pg_hba.conf"; then
    echo "host    replication     replicador      all                     scram-sha-256" >> "$PGDATA/pg_hba.conf"
fi

exec /usr/local/bin/docker-entrypoint.sh postgres