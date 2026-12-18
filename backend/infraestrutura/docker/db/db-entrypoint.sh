#!/bin/sh
# Arranque do db (primário).
#
# Depois de um failover (marca /failover/promovida), a db-replica é a primária e tem as
# reservas mais recentes. O db antigo NÃO pode arrancar logo como primário com os dados
# velhos: ficariam duas primárias com dados diferentes (split-brain). Por isso, ao arrancar,
# faz primeiro a volta ao normal:
#   1. põe a db-replica só de leitura por uns segundos (ninguém escreve durante a cópia)
#   2. copia dela os dados mais recentes, incluindo as reservas feitas durante a falha
#   3. arranca como primário e pede à db-replica que reinicie; ela volta a ser réplica deste db
# O vigia (failover.sh) vê que está tudo normal, apaga a marca e volta a vigiar.

na_replica() {
    PGPASSWORD="$POSTGRES_PASSWORD" psql -h db-replica -p 5432 -U "$POSTGRES_USER" \
        -d "$POSTGRES_DB" -tAc "$1"
}

if [ -f /failover/promovida ]; then
    until pg_isready -h db-replica -p 5432 -q; do
        echo "[db] à espera da db-replica..."
        sleep 2
    done

    if [ "$(na_replica 'SELECT pg_is_in_recovery()' | tr -d '[:space:]')" = "f" ]; then
        echo "[db] Houve failover: a db-replica é a primária. A voltar ao normal..."

        # 1. db-replica só de leitura e ligações das APIs fechadas (voltam a ligar-se sozinhas)
        na_replica "ALTER SYSTEM SET default_transaction_read_only = on" > /dev/null
        na_replica "SELECT pg_reload_conf()" > /dev/null
        na_replica "SELECT pg_terminate_backend(pid) FROM pg_stat_activity
                    WHERE backend_type = 'client backend' AND pid <> pg_backend_pid()" > /dev/null

        # 2. copiar os dados da db-replica (os deste db ficaram para trás)
        mkdir -p "$PGDATA"
        find "$PGDATA" -mindepth 1 -maxdepth 1 -exec rm -rf {} +
        chown postgres:postgres "$PGDATA"
        chmod 700 "$PGDATA"
        if ! PGPASSWORD="$REPLICADOR_PASSWORD" su-exec postgres pg_basebackup \
                -h db-replica -p 5432 -U replicador -D "$PGDATA" -Fp -Xs -c fast -w; then
            echo "[db] ERRO ao copiar a db-replica. Ela volta a aceitar escritas; usar o repor-cluster.sh."
            na_replica "ALTER SYSTEM RESET default_transaction_read_only" > /dev/null
            na_replica "SELECT pg_reload_conf()" > /dev/null
            exit 1
        fi
        # A cópia traz as definições da db-replica: tirar o "só leitura" e a ligação de réplica
        sed -i '/default_transaction_read_only/d;/primary_conninfo/d' "$PGDATA/postgresql.auto.conf"
        rm -f "$PGDATA/standby.signal"

        # 3. a db-replica desliga-se daqui a 3 s; o Docker volta a arrancá-la e ela clona este db
        na_replica "COPY (SELECT 1) TO PROGRAM '(sleep 3; pg_ctl stop -m fast) > /dev/null 2>&1 &'" > /dev/null
        echo "[db] Dados copiados. Este db volta a ser a primária; a db-replica volta a ser réplica."
    else
        echo "[db] A db-replica já é réplica: arranque normal."
    fi
fi

# O script que cria o utilizador "replicador" vem montado em /opt/bookit.
# Copia-se para o initdb.d com permissão de execução (no Mac, executá-lo direto da
# montagem falha com "Permission denied"). Só corre quando o volume do db está vazio.
cp /opt/bookit/00-replicacao.sh /docker-entrypoint-initdb.d/00-replicacao.sh
chmod 755 /docker-entrypoint-initdb.d/00-replicacao.sh
exec /usr/local/bin/docker-entrypoint.sh "$@"