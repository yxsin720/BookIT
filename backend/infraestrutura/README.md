# infraestrutura

Camada de execução do BookIT: contentores, rede, balanceamento, HTTPS,
replicação e failover. Não tem lógica de negócio; é a cola que põe os serviços
a comunicar.

## Estrutura

    infraestrutura/
    ├── docker/
    │   ├── dockercompose.yml      # os 13 contentores
    │   ├── .env                   # segredos e portas (NÃO vai para o git)
    │   ├── arrancar.sh            # arranque completo: .env, certificado, contentores e dados de exemplo
    │   ├── repor-cluster.sh       # volta ao normal manual depois de um failover
    │   ├── promover-replica.ps1   # promoção manual (anterior ao vigia; já não é preciso)
    │   └── db/
    │       ├── 00-replicacao.sh       # cria o papel de replicação no primário
    │       ├── pg_hba.conf            # quem se pode ligar ao primário
    │       ├── db-entrypoint.sh       # arranque do db (inclui a volta ao normal)
    │       ├── replica-entrypoint.sh  # arranque da réplica (clona o db)
    │       └── failover.sh            # o vigia
    └── nginx/
        ├── default.conf           # nginx (web): HTTPS, frontends e /api
        ├── api.conf               # nginx-api: reparte pelas duas APIs
        └── certs/                 # certificado HTTPS (NÃO vai para o git)

## Os 13 contentores

    Browser ─HTTPS─► nginx ──► frontend-1 / frontend-2
                       │ /api
                       ▼
                   nginx-api ──► api-1 / api-2 ──► ia-1 / ia-2
                                    │
                                    ├──► redis
                                    ├──► controlo
                                    └──► db ══► db-replica
                                          ▲
                                      failover

| Serviço        | Imagem                 | Papel                                                    |
|----------------|------------------------|----------------------------------------------------------|
| `nginx`        | nginx:alpine           | Entrada única. HTTPS (TLS 1.2/1.3), páginas e `/api`     |
| `frontend-1/2` | build de `frontend/`   | React compilado, servido por Nginx                       |
| `nginx-api`    | nginx:alpine           | Reparte `/api` pelas duas APIs                           |
| `api-1/2`      | build de `backend/`    | API de reservas (FastAPI), sem estado                    |
| `ia-1/2`       | build de `backend/ia/` | Motor CSP, sem estado                                    |
| `redis`        | redis:7-alpine         | Limite de tentativas de login                            |
| `db`           | postgres:16-alpine     | Primário (leituras e escritas)                           |
| `db-replica`   | postgres:16-alpine     | Réplica em streaming, hot standby (só leitura)           |
| `failover`     | postgres:16-alpine     | Vigia: promove a réplica se o `db` cair                  |
| `controlo`     | build de `backend/controlo/` | Estado dos contentores e parar/arrancar/reiniciar  |

## Portas

| Serviço     | Host                  | Contentor |
|-------------|-----------------------|-----------|
| nginx       | 8443 (HTTPS)          | 443       |
| nginx       | 127.0.0.1:8080 (HTTP) | 80        |
| db          | 5432                  | 5432      |
| redis       | 6379                  | 6379      |
| restantes   | —                     | só na rede interna (`expose`) |

O site abre em `https://localhost:8443`. A porta HTTP 8080 só aceita ligações
da própria máquina (scripts de teste e Vite); quem a abre no browser é enviado
para HTTPS. As portas vêm de `HTTP_PORT` e `NGINX_ADDRESS` no `.env`.

## Antes da primeira vez

1. Criar `docker/.env` a partir de `../.env.exemplo` e trocar os segredos:
   `POSTGRES_PASSWORD`, `REPLICADOR_PASSWORD`, `JWT_SECRET` e `CONTROLO_TOKEN`.
   Cada pessoa tem o seu; não se partilham.
2. Gerar o certificado HTTPS (secção seguinte).

## HTTPS: certificado de desenvolvimento

O Nginx precisa de `nginx/certs/bookit.crt` e `bookit.key`. Esta pasta **não vem
no git**, por isso cada pessoa gera o seu **uma vez**.

macOS / Linux:

```bash
cd backend/infraestrutura/nginx
mkdir -p certs
docker run --rm -v "$PWD/certs:/certs" alpine/openssl req -x509 -nodes \
  -newkey rsa:2048 -days 365 -addext "subjectAltName=DNS:localhost,IP:127.0.0.1" \
  -keyout /certs/bookit.key -out /certs/bookit.crt -subj "/CN=localhost"
```

Windows (PowerShell):

```powershell
cd backend/infraestrutura/nginx
mkdir certs -Force
docker run --rm -v "${PWD}\certs:/certs" alpine/openssl req -x509 -nodes `
  -newkey rsa:2048 -days 365 -addext "subjectAltName=DNS:localhost,IP:127.0.0.1" `
  -keyout /certs/bookit.key -out /certs/bookit.crt -subj "/CN=localhost"
```

Sem o certificado, o Nginx **não arranca** (nos logs:
`cannot load certificate "/etc/nginx/certs/bookit.crt"`).

O `subjectAltName` é obrigatório: os browsers modernos exigem-no, senão dão
`ERR_CERT_COMMON_NAME_INVALID`. Como o certificado é **autoassinado**, o browser
mostra sempre o aviso «Não seguro»: **Avançado → Continuar para localhost**. A
ligação é HTTPS/TLS na mesma.

## Como correr

O ficheiro chama-se `dockercompose.yml` (**sem hífen**), por isso é obrigatório
indicar o `-f`.

```bash
cd backend/infraestrutura/docker

docker compose -f dockercompose.yml up -d --build     # subir tudo
docker compose -f dockercompose.yml ps                # ver estado
docker compose -f dockercompose.yml logs -f failover  # seguir um serviço
docker compose -f dockercompose.yml down              # parar (mantém os dados)
docker compose -f dockercompose.yml down -v           # parar e apagar os dados
```

Depois do primeiro arranque, criar os dados de exemplo (salas, material e contas
de teste; pode repetir-se sem duplicar):

```bash
docker exec bookit-api-1 python -m app.criar_dados
```

Ou tudo de uma vez (cria o `.env`, gera o certificado, arranca os contentores e
cria os dados de exemplo): `bash arrancar.sh`.

## Balanceamento e falhas

- **Frontends:** o `nginx` reparte as páginas pelo `frontend-1` e `frontend-2`.
  Se um falhar, o pedido segue para o outro (`proxy_next_upstream`). Com os
  dois em baixo, mostra uma página «BookIT em manutenção».
- **APIs:** o `nginx-api` reparte pelo `api-1` e `api-2`. Uma API que falhe sai
  de rotação durante 10 s (`max_fails=1 fail_timeout=10s`) e o pedido é
  repetido na outra.
- **IAs:** quem escolhe é a própria API: tenta a `ia-1`, depois a `ia-2`, com
  3 s no máximo. Sem nenhuma, usa o primeiro horário livre.
- **Nginx e DNS:** os upstreams têm `zone`, para todos os processos do Nginx
  partilharem a contagem de falhas.

## Réplica da base de dados e failover

O `db` é o primário: aceita leituras e escritas. O `db-replica` clona-o no
primeiro arranque (`pg_basebackup`) e depois segue o WAL em **streaming
assíncrono**, em hot standby (só aceita leituras).

As APIs ligam-se às duas e escolhem a que aceita escritas:

    postgresql://…/bookit?host=db:5432&host=db-replica:5432&target_session_attrs=read-write

**O vigia (`failover`).** De 3 em 3 segundos pergunta ao `db` se está vivo.
Só começa a contar depois de o ver vivo uma vez (não promove durante o
arranque). Ao fim de **3 falhas seguidas**, se a réplica ainda for réplica,
promove-a (`pg_promote`) e deixa a marca `/failover/promovida`. As APIs passam
a escrever na réplica promovida sem mudar nada.

**A volta ao normal (automática).** Quando o `db` antigo volta a arrancar e vê
a marca, não arranca logo como primário com dados velhos (seriam duas
primárias, *split-brain*). Primeiro:

1. põe a réplica promovida só de leitura por uns segundos;
2. copia dela os dados mais recentes (`pg_basebackup`), incluindo as reservas
   feitas durante a falha;
3. arranca como primário e manda a réplica reiniciar; ela volta a clonar-se a
   partir do `db`.

O vigia vê `db` primário e `db-replica` réplica, apaga a marca e volta a vigiar.

**Se cair a réplica.** O primário continua a aceitar escritas sozinho (a
replicação é assíncrona) e o vigia não faz nada. Quando a réplica volta, retoma
o streaming e recebe o que ficou para trás.

**A volta ao normal manual.** Se for preciso, `repor-cluster.sh` faz o mesmo
com mais controlo: pára as APIs e o vigia, guarda uma cópia (`pg_dump`) em
`~/bookit-backups`, recria o `db` com essa cópia e volta a arrancar tudo.

```bash
cd backend/infraestrutura/docker
bash repor-cluster.sh
# Windows: & "C:\Program Files\Git\bin\bash.exe" repor-cluster.sh
```

Para uma paragem **planeada** do `db` (sem promover a réplica), pára-se primeiro
o vigia: `docker compose -f dockercompose.yml stop failover`.

## O contentor «controlo»

É o que a página «Estado do sistema» usa para ver os contentores e parar,
arrancar ou reiniciar serviços. Fala com o Docker por
`/var/run/docker.sock`, não tem porta aberta para fora, só aceita pedidos da
API com o segredo `CONTROLO_TOKEN` e só mexe na lista fixa de serviços (nunca
no Nginx nem em si próprio).

## Detalhes que importam

- **Persistência:** volumes `bookit-db-data`, `bookit-db-replica-data`,
  `bookit-redis-data` e `bookit-failover` (a marca do vigia). Sobrevivem a
  `down`, mas não a `down -v`.
- **Init da BD:** o `db/BookIT.sql` só corre quando o volume do `db` está
  **vazio** (primeira inicialização). As tabelas `problemas` e `auditoria` são
  criadas pela API na primeira vez que são usadas.
- **Healthchecks:** a API, a IA, os frontends, as duas BD, o Redis e o
  `nginx-api` têm healthcheck; os serviços que dependem deles só arrancam quando estão `healthy` (`depends_on`).

## Verificações rápidas

```bash
docker compose -f dockercompose.yml ps                                   # 13 contentores
docker exec bookit-db psql -U postgres -d bookit -c "\dt"                # tabelas
docker exec bookit-db-replica psql -U postgres -c "SELECT pg_is_in_recovery()"   # t = réplica
docker exec bookit-db psql -U postgres -c "SELECT state FROM pg_stat_replication"  # streaming
docker exec bookit-redis redis-cli ping                                  # PONG
docker exec bookit-nginx nginx -t                                        # sintaxe do conf
```
