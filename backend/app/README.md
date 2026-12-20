# app

A aplicação BookIT — a **API de reservas**. É aqui que vive o código que corre
dentro dos contentores `api-1` e `api-2`.

Organizada em **MVC**. Como este serviço devolve JSON (e não HTML), as "views"
são os contratos de entrada/saída (Pydantic), não templates.

## MVC neste projeto

| Camada MVC       | Pasta       | O que faz                                                      |
|------------------|-------------|----------------------------------------------------------------|
| **Model**        | `database.py` | Acesso à BD com SQL direto (SQLAlchemy `text()`). As tabelas estão no `db/BookIT.sql`. |
| **View**         | `schemas/`  | Contrato de entrada/saída (Pydantic). É o que o cliente vê.    |
| **Controller**   | `routers/`  | Rotas HTTP: recebe, valida, delega e responde.                 |
| (lógica)         | `services/` | Regras de negócio — o "como". Não é camada MVC clássica;      |
|                  |             | existe para os routers ficarem finos.                          |

## Estrutura

    app/
    ├── main.py        # cria a app FastAPI (o "app" de app.main:app)
    ├── config.py      # lê as variáveis de ambiente
    ├── database.py    # engine e sessões do SQLAlchemy
    ├── criar_dados.py # dados de exemplo (salas, contas de teste)
    ├── models/        # vazia: as tabelas vivem no db/BookIT.sql
    ├── schemas/       # V — Pydantic (entrada/saída)
    ├── routers/       # C — endpoints
    └── services/      # lógica de negócio

## O caminho de um pedido

    Browser → nginx → nginx-api → router (C) → valida com schema (V) → service
                                                                        ├→ database.py → PostgreSQL
                                                                        ├→ ia_cliente → ia-1 / ia-2
                                                                        └→ limitador → Redis

1. O **router** recebe o pedido; o FastAPI valida-o contra o schema.
2. Chama o **service** com dados já validados — nunca com o JSON cru.
3. O **service** fala com a base de dados e/ou com o serviço de IA.
4. O router devolve o schema de resposta.

## A regra central

**A IA sugere, a base de dados confirma.** O service nunca assume que a
gravação vai correr bem: tenta gravar numa transação e trata a recusa
(sobreposição, recurso indisponível, capacidade excedida). A recusa chega ao
cliente como **409** (sobreposição ou duplicado) ou **400** (regra violada), e o
utilizador pede novas opções à IA.

## Estado atual

A API está completa e corre em duas instâncias (`api-1`, `api-2`) atrás do
`nginx-api`. Inclui:

- login com JWT (1 hora) e passwords com Argon2; limite de 5 logins errados
  por minuto, contado no Redis (`services/limitador.py`), com resposta **429**;
- reservas com chave de idempotência (cabeçalho `Idempotency-Key`);
- recomendações pela IA, com alternativa sem IA (`services/alternativa.py`)
  quando as duas cópias estão em baixo;
- indisponibilidades e reatribuição das reservas afetadas;
- relato de problemas numa sala;
- registo de auditoria (`services/auditoria.py`);
- a página «Estado do sistema», que fala com o contentor `controlo`.

As tabelas `problemas` e `auditoria` são criadas pela própria API na primeira
vez que são usadas (`CREATE TABLE IF NOT EXISTS`).

## Correr em desenvolvimento

```bash
cd backend
python -m venv .venv
source .venv/bin/activate          # Windows: .\.venv\Scripts\Activate.ps1
pip install -r requirements.txt
uvicorn app.main:app --reload --port 8000
```

Corre-se a partir da pasta `backend` (é lá que está o `.env`), tal como no
Docker.
Os serviços `db` e `redis` são publicados no host (5432 e 6379), por isso a
app corre bem fora do Docker desde que o `DATABASE_URL` aponte para `localhost`.

## Endpoints

Todos começam por `/api`. A documentação interativa está em `/docs`.

| Método | Rota                                  | Descrição                              | Perfil              |
|--------|---------------------------------------|----------------------------------------|---------------------|
| POST   | `/login`, `/registo`                  | Entrar (JWT) e criar conta             | todos               |
| GET    | `/eu`                                 | Dados da sessão atual                  | com sessão          |
| GET    | `/recursos`                           | Listar salas e recursos                | todos               |
| POST   | `/recomendacoes`                      | As melhores opções (IA)                | com sessão          |
| POST   | `/reservas`                           | Criar reserva (`Idempotency-Key`)      | com sessão          |
| GET    | `/reservas/minhas`                    | Reservas do próprio utilizador         | com sessão          |
| DELETE | `/reservas/{id}`                      | Cancelar reserva                       | com sessão          |
| POST   | `/problemas`, GET `/problemas/meus`   | Relatar um problema e ver os seus      | com sessão          |
| GET    | `/reservas/todas`, `/painel`          | Todas as reservas e painel             | gestor, administrador |
| POST   | `/recursos/{id}/indisponibilidade`    | Marcar avaria/manutenção               | gestor, administrador |
| POST   | `/reatribuicoes`                      | Reatribuir reservas afetadas (IA)      | gestor, administrador |
| GET/PATCH | `/problemas`, `/problemas/{id}`    | Ver e tratar problemas                 | gestor, administrador |
| GET/PATCH | `/utilizadores`, `/utilizadores/{id}` | Gerir utilizadores e perfis         | administrador       |
| GET    | `/auditoria`                          | Registo de auditoria                   | administrador       |
| GET/POST | `/estado`, `/estado/{servico}/…`    | Estado do sistema, logs, parar/arrancar | administrador      |
| GET    | `/health`, `/health/bd`               | Saúde da API e da BD                   | infra               |

## Perfis

- **utilizador** — reserva e cancela, consulta as suas reservas.
- **gestor** — gere recursos e equipamentos, marca indisponibilidades e
  aciona a reatribuição.
- **administrador** — gere utilizadores e permissões, vê todas as reservas.

## Configuração

Lê variáveis de ambiente (ver `../.env.exemplo`). Dentro do Docker os
hostnames são `db` e `redis`; fora do Docker, `localhost`.
