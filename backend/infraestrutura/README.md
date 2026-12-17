# infraestrutura

Camada de execução do BookIT: contentores, rede, balanceamento e persistência.
Não tem lógica de negócio — é a cola que põe os serviços a comunicar.

## Estrutura

    infraestrutura/
    ├── docker/
    │   └── dockercompose.yml   # stack (db, redis, api, nginx)
    └── nginx/
        └── default.conf        # reverse proxy para a API

## Arquitetura-alvo vs. estado atual

Pela Memória Descritiva, a arquitetura final é:

    Nginx (balanceador) → API de reservas (2+ instâncias)
                        → Serviço de IA (2 instâncias)
                        → PostgreSQL (1 primário + 1 réplica)

Nesta fase o compose levanta uma versão simplificada, de uma instância por
serviço, mais o Redis:

| Serviço | Imagem           | Estado atual          | Alvo                    |
|---------|------------------|-----------------------|-------------------------|
| nginx   | nginx:alpine     | reverse proxy         | balanceador             |
| api     | build do backend | 1 instância           | 2+ instâncias stateless |
| db      | postgres:16      | primário (escrita)    | primário + réplica      |
| db-replica | postgres:16   | réplica hot standby   | 1 réplica               |
| redis   | redis:7          | cache / estado volátil| —                       |
| ia      | —                | ainda não existe      | 2 instâncias stateless  |

> O serviço no compose chama-se `api` (é o papel dele na arquitetura), embora
> o código esteja na pasta `backend/app/`. O nginx aponta para `api:8000`.

## Portas

| Serviço | Host | Contentor |
|---------|------|-----------|
| nginx   | 8080 | 80        |
| db      | 5432 | 5432      |
| db-replica | —  | 5432 (só interno, via `expose`) |
| redis   | 6379 | 6379      |
| api     | —    | 8000 (só interno, via `expose`) |

A porta 80 do host costuma estar ocupada (ex.: MAMP/Apache), por isso o nginx
publica na 8080. Acede-se em `http://localhost:8080`.

## Réplica da base de dados e failover

O `db` é o primário: aceita leituras e escritas. O `db-replica` clona-o no
primeiro arranque (`pg_basebackup`) e depois segue o WAL em streaming, em hot
standby — só aceita leituras.

O primário precisa de um utilizador de replicação, criado no primeiro arranque
de `db/00-replicacao.sh` com a password `REPLICADOR_PASSWORD` (ver `.env`).

Se o primário cair, promove-se a réplica a primária:

```powershell
cd backend/infraestrutura/docker
.\promover-replica.ps1
```

Depois de promover, a API tem de passar a apontar para `db-replica`. Para voltar
ao estado inicial (primário + réplica a replicar), recria-se o volume:
`docker compose -f dockercompose.yml down -v` seguido de `up -d`.

## Como correr

O ficheiro chama-se `dockercompose.yml` (**sem hífen**), logo não é um dos
nomes padrão do Compose — é obrigatório indicar o `-f`.

O Compose lê um ficheiro `.env` nesta pasta (não vem no git). Na primeira vez,
crie-o a partir do exemplo:

```powershell
cd backend/infraestrutura/docker
Copy-Item .env.exemplo .env

docker compose -f dockercompose.yml up -d          # subir tudo
docker compose -f dockercompose.yml ps             # ver estado
docker compose -f dockercompose.yml logs -f api    # seguir logs de um serviço
docker compose -f dockercompose.yml down           # parar (mantém volumes)
docker compose -f dockercompose.yml down -v        # parar e apagar dados
```

## HTTPS: certificado de desenvolvimento

O Nginx serve o site e a API por HTTPS (porta 8443 no host) e precisa de um
certificado em `nginx/certs/bookit.crt` e `bookit.key`. Esta pasta **não vem no
git** (está no `.gitignore`), por isso cada pessoa gera o seu **uma vez**:

```powershell
cd backend/infraestrutura/nginx
mkdir certs -Force
docker run --rm -v "${PWD}\certs:/certs" alpine/openssl req -x509 -nodes `
  -newkey rsa:2048 -days 365 -addext "subjectAltName=DNS:localhost,IP:127.0.0.1" `
  -keyout /certs/bookit.key -out /certs/bookit.crt -subj "/CN=localhost"
cd ..\docker
docker compose -f dockercompose.yml up -d --no-deps --force-recreate nginx
```

Sem o certificado, o Nginx **não arranca** (nos logs:
`cannot load certificate "/etc/nginx/certs/bookit.crt"`).

O `-addext "subjectAltName=..."` é **obrigatório**: os browsers modernos ignoram
o CN e exigem o SAN, senão dão `ERR_CERT_COMMON_NAME_INVALID` e não deixam
continuar. Mesmo assim, como o certificado é **autoassinado**, o browser mostra
sempre o aviso «Não seguro» — isso é normal em desenvolvimento: clica em
**Avançado → Continuar para localhost**. A ligação é HTTPS/TLS na mesma.

## Detalhes que importam

- **Persistência:** volumes nomeados `bookit-db-data` e `bookit-redis-data`.
  Os dados sobrevivem a `down`, mas não a `down -v`.
- **Init da BD:** o `db/BookIT.sql` é montado em
  `/docker-entrypoint-initdb.d/`. O Postgres só corre esse script quando o
  volume de dados está **vazio** (primeira inicialização).
- **Healthchecks:** `pg_isready` no Postgres e `redis-cli ping` no Redis. O
  serviço `api` só arranca depois de ambos estarem `healthy` (`depends_on`).
- **Nginx e DNS:** o proxy usa `resolver 127.0.0.11` com `proxy_pass` por
  variável. Sem isto, o nginx falha no arranque com
  `host not found in upstream` sempre que a `api` está em restart — resolve o
  nome uma única vez, no arranque.

## Verificações rápidas

```powershell
docker exec bookit-db psql -U postgres -d bookit -c "\dt"    # tabelas
docker exec bookit-redis redis-cli ping                      # PONG
docker exec bookit-nginx nginx -t                            # sintaxe do conf
curl.exe -s -o NUL -w "%{http_code}" http://localhost:8080/  # 200 / 502
```

Um **502** no nginx significa que o proxy está bem montado mas o destino
(a `api`) não respondeu — normalmente porque ainda não existe código da API.
