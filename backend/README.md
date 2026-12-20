# Backend — BookIT

Backend do **BookIT**, sistema distribuído de reservas (salas, equipamentos e
lugares de estudo) com recomendação inteligente. Projeto de Desenvolvimento de
Software — Grupo 6.

## O problema que o backend resolve

Reservar um recurso numa universidade obriga a tentar combinações de recurso,
dia e hora até encontrar uma que sirva. As plataformas habituais mostram só o
que está livre. Quando algo avaria, as reservas afetadas reorganizam-se à mão.

O backend responde a isto:

1. O utilizador pede (ex.: sala para 6 pessoas, 2 horas, com projetor).
2. A IA devolve as **5 melhores** combinações de recurso e horário, com o
   motivo de cada uma.
3. O utilizador escolhe e confirma.
4. A base de dados grava numa transação e **recusa** se houver sobreposição;
   a API devolve 409 e o utilizador pede novas opções.
5. Se uma sala ficar indisponível, o gestor marca-a e a IA **reatribui** só as
   reservas afetadas.

## Arquitetura

    Browser
       │ HTTPS (8443)
       ▼
    nginx (web) ──────────────► frontend-1 / frontend-2   ← ../frontend
       │ /api
       ▼
    nginx-api ────────────────► api-1 / api-2             ← app/   (sem estado)
                                   │
                                   ├──► ia-1 / ia-2       ← ia/    (sem estado)
                                   ├──► redis             (limite de logins)
                                   ├──► controlo          ← controlo/
                                   └──► db (primário) ══► db-replica
                                              ▲
                                          failover (vigia)

São 13 contentores, geridos por Docker Compose
(`infraestrutura/docker/dockercompose.yml`). Detalhes em
`infraestrutura/README.md`.

Ponto essencial: as instâncias da API e da IA **não guardam estado**. Por isso
qualquer uma pode atender qualquer pedido, e a consistência não depende de
qual delas respondeu. O único estado partilhado está na base de dados e, para o
limite de logins, no Redis.

## Mapa das pastas

| Pasta                    | O que é                                                        |
|--------------------------|----------------------------------------------------------------|
| `app/`                   | API de reservas (FastAPI). Ver `app/README.md`                  |
| `ia/`                    | Serviço de IA (CSP), separado e sem estado, com os seus testes  |
| `db/`                    | Esquema PostgreSQL (`BookIT.sql`). Ver `db/README.md`           |
| `controlo/`              | Contentor que pára/arranca serviços para a página «Estado do sistema» |
| `infraestrutura/`        | Docker Compose, Nginx, réplica, failover e script de arranque. Ver `infraestrutura/README.md` |
| `scripts/`               | Testes de concorrência, comparação CSP e integração             |
| `requirements.txt`       | Dependências Python da API                                      |
| `Dockerfile`             | Imagem da API (`uvicorn app.main:app`)                           |
| `.env.exemplo`           | Modelo das variáveis de ambiente                                 |

## As garantias do sistema

| Garantia                              | Onde é assegurada                                   |
|---------------------------------------|-----------------------------------------------------|
| Não há reservas sobrepostas           | Base de dados (`EXCLUDE USING gist`)                |
| Não se perdem reservas confirmadas    | Base de dados (transação) e réplica                 |
| Não se duplicam reservas              | Base de dados (`chave_idempotencia UNIQUE`)         |
| Regras de negócio                     | Base de dados (trigger `trg_validar_reserva`)       |

**A IA só sugere; a base de dados confirma.** Nenhuma sugestão da IA é uma
reserva até a BD aceitar a gravação. A API traduz as recusas da BD: conflito
ou duplicado → **409**; regra violada → **400**. Detalhes em `db/README.md`.

## O motor de IA

Problema de Satisfação de Restrições (CSP), resolvido com **backtracking, MRV
e forward checking**:

- `modelo.py`: variáveis, domínios e restrições do CSP;
- `restricoes.py` e `restricoes_binarias.py`: restrições duras (tipo,
  capacidade, equipamento, horário, sala livre, hora ainda por passar);
- `backtracking.py` e `heuristicas.py`: a procura, melhorada com MRV e
  forward checking;
- `custo.py`: função de custo das preferências (menor = melhor);
- `recomendador.py`, `planeador.py`, `reatribuidor.py`: os pedidos
  `/recomendar`, `/planear` (várias sessões) e `/reatribuir`;
- `primeiro_livre.py`: a estratégia simples, usada como termo de comparação.

A API tenta a `ia-1` e depois a `ia-2`, com um limite de 3 s por pedido. Se
nenhuma responder, usa `app/services/alternativa.py` (as primeiras opções
livres que cumprem as regras) e a reserva continua.

## Correr

### Tudo em Docker (o normal)

```bash
cd backend/infraestrutura/docker
docker compose -f dockercompose.yml up -d --build
docker compose -f dockercompose.yml ps
# https://localhost:8443
```

Antes da primeira vez: criar `infraestrutura/docker/.env` (a partir de
`.env.exemplo`) e gerar o certificado HTTPS (ver `infraestrutura/README.md`).
Depois, criar os dados de exemplo: `docker exec bookit-api-1 python -m app.criar_dados`
(contas de teste `ana@`, `gestor@` e `admin@bookit.pt`, password `bookit123`).

Tudo isto de uma vez: `bash infraestrutura/docker/arrancar.sh`.

### A API ou a IA na tua máquina (fora do Docker)

```bash
cd backend
python -m venv .venv
source .venv/bin/activate          # Windows: .\.venv\Scripts\Activate.ps1
pip install -r requirements.txt -r ia/requirements.txt
cp .env.exemplo .env               # Windows: Copy-Item .env.exemplo .env

# terminal 1 (na pasta backend): a IA
cd ia && uvicorn main:app --reload --port 8001
# terminal 2 (na pasta backend, onde está o .env): a API
uvicorn app.main:app --reload --port 8000
```

Fora do Docker, o `.env` usa `localhost` nos hostnames. Dentro do Docker, o
compose injeta `db`, `redis`, `ia-1` e `ia-2`.

## Testes

```bash
cd backend/ia && python -m pytest                              # 44 testes da IA
python backend/scripts/teste_concorrencia.py http://localhost:8080
python backend/scripts/comparar_csp_vs_primeiro_livre.py
python backend/scripts/testes_integracao_m3.py conflito
python backend/scripts/testes_personas_m3.py
```

Resultados registados:

- **Concorrência** (17/12/2026): 20 pedidos em simultâneo para a mesma sala e
  hora → 1 confirmada, 19 recusadas (409); repetir o pedido vencedor devolve a
  mesma reserva.
- **Limite de logins**: 5 respostas 401 seguidas de 429.
- **CSP contra primeiro livre** (`scripts/resultados_comparacao.csv`): custo
  médio 0,62 contra 3,62; melhor em 6 dos 7 cenários e empate em 1; 9 a 11 ms
  por pedido.

## Onde ler mais

- `app/README.md` — organização da API e endpoints
- `db/README.md` — modelo de dados e as garantias de consistência
- `infraestrutura/README.md` — contentores, portas, HTTPS, réplica e failover
