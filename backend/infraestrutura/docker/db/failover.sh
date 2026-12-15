#!/bin/sh
# Vigia do failover do BookIT.
# De 3 em 3 segundos pergunta ao db se está vivo. Se falhar LIMITE_FALHAS vezes
# seguidas e a réplica ainda estiver em modo standby, promove a réplica a primária
# e deixa a marca /failover/promovida (o db antigo passa a recusar arrancar).

LIMITE="${LIMITE_FALHAS:-3}"
FALHAS=0
VISTO_VIVO=0   # só conta falhas depois de ver o db vivo (não promove durante o arranque)
echo "[failover] a vigiar o db (promove ao fim de $LIMITE falhas seguidas)"

while true; do
    if [ -f /failover/promovida ]; then
        sleep 5
        continue
    fi

    if pg_isready -h db -p 5432 -t 2 -q; then
        if [ "$VISTO_VIVO" = "0" ]; then echo "[failover] db vivo; vigia ativa"; fi
        VISTO_VIVO=1
        FALHAS=0
    elif [ "$VISTO_VIVO" = "0" ]; then
        echo "[failover] à espera que o db arranque..."
    else
        FALHAS=$((FALHAS + 1))
        echo "[failover] o db não responde ($FALHAS/$LIMITE)"
    fi

    if [ "$FALHAS" -ge "$LIMITE" ]; then
        EM_RECUPERACAO=$(psql -h db-replica -tAc "SELECT pg_is_in_recovery()" 2>/dev/null)
        if [ "$EM_RECUPERACAO" = "t" ]; then
            echo "[failover] a promover a db-replica a primária..."
            if psql -h db-replica -tAc "SELECT pg_promote()"; then
                touch /failover/promovida
                echo "[failover] db-replica promovida $(date '+%H:%M:%S')"
            fi
        elif [ "$EM_RECUPERACAO" = "f" ]; then
            touch /failover/promovida
            echo "[failover] a db-replica já era primária"
        else
            echo "[failover] a db-replica também não responde; nada a fazer"
        fi
    fi

    sleep 3
done
