#!/bin/sh
# Arranque do db (primário). Se a réplica já foi promovida, recusa arrancar:
# duas primárias ao mesmo tempo dariam split-brain (dados diferentes em cada uma).
# Para voltar ao normal, usar o script de reposição.
if [ -f /failover/promovida ]; then
    echo "[db] A db-replica foi promovida a primária. Este db antigo NÃO arranca (evita split-brain)."
    exit 1
fi
# O script que cria o utilizador "replicador" vem montado em /opt/bookit.
# Copia-se para o initdb.d com permissão de execução (no Mac, executá-lo direto da
# montagem falha com "Permission denied"). Só corre quando o volume do db está vazio.
cp /opt/bookit/00-replicacao.sh /docker-entrypoint-initdb.d/00-replicacao.sh
chmod 755 /docker-entrypoint-initdb.d/00-replicacao.sh
exec /usr/local/bin/docker-entrypoint.sh "$@"
