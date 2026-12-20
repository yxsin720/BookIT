# BookIT

**Sistema distribuído de reservas com recomendação inteligente**

Projeto de Desenvolvimento de Software · Licenciatura em Engenharia Informática · Universidade Europeia · 2026/2027 · Grupo 6

## Sobre o projeto

O BookIT é um sistema de reservas de salas, equipamentos e lugares de estudo para uma universidade. O utilizador diz o que precisa (por exemplo, uma sala para 6 pessoas, durante 2 horas, com projetor) e a IA sugere as melhores combinações de recurso e horário, com o motivo de cada uma. O utilizador escolhe e a base de dados confirma.

O sistema é distribuído e continua a funcionar quando um dos seus componentes falha, sem perder nem duplicar reservas confirmadas.

**A IA sugere, a base de dados confirma.**

## Arquitetura

13 contentores Docker, geridos por Docker Compose:

| Contentor | Quantos | Papel |
|---|---|---|
| `nginx` (web) | 1 | Entrada única em HTTPS. Reparte as páginas pelos dois frontends e passa `/api` ao `nginx-api` |
| `frontend-1`, `frontend-2` | 2 | React compilado, servido por Nginx |
| `nginx-api` | 1 | Reparte os pedidos da API pelas duas instâncias |
| `api-1`, `api-2` | 2 | API de reservas (FastAPI), sem estado |
| `ia-1`, `ia-2` | 2 | Motor de recomendação (CSP), sem estado |
| `redis` | 1 | Limite de tentativas de login, partilhado pelas duas APIs |
| `db` | 1 | PostgreSQL 16 primário (aceita escritas) |
| `db-replica` | 1 | Réplica em streaming assíncrono (só leitura) |
| `failover` | 1 | Vigia: promove a réplica se o `db` cair |
| `controlo` | 1 | Lê o estado dos contentores e pára/arranca serviços para a página «Estado do sistema» |

```
Browser ──HTTPS──► nginx (web) ──► frontend-1 / frontend-2
                        │
                        └─ /api ──► nginx-api ──► api-1 / api-2 ──► ia-1 / ia-2
                                                      │
                                                      ├──► redis
                                                      ├──► db (primário) ══► db-replica
                                                      └──► controlo            ▲
                                                                   failover ───┘
```

## O que garante a consistência

| Garantia | Como |
|---|---|
| Não há duas reservas na mesma sala e hora | Restrição `EXCLUDE USING gist` na tabela `reservas` |
| Um pedido repetido não cria uma segunda reserva | `chave_idempotencia UNIQUE`: devolve a reserva que já existe |
| Regras de negócio | Trigger `trg_validar_reserva`: recurso inativo, indisponível ou capacidade excedida |
| Conflitos chegam ao utilizador | A API devolve **409** (sobreposição/duplicado) ou **400** (regra violada) |

Teste de concorrência (17/12/2026): 20 pedidos em simultâneo para a mesma sala e hora deram **1 reserva confirmada e 19 recusadas (409)**.

## Inteligência Artificial

A recomendação é um Problema de Satisfação de Restrições (CSP), resolvido com **backtracking, MRV e forward checking**:

1. **Restrições duras** eliminam as opções impossíveis (tipo, capacidade, equipamento, horário, sala livre, hora ainda por passar).
2. **Função de custo** ordena as que sobram pelas preferências (horas fora do período, outro edifício, lugares vazios, ocupação da sala).
3. Devolve as **5 melhores**, cada uma com o motivo.

Comparação com o «primeiro horário livre», em 7 cenários: custo médio **0,62 contra 3,62**; o CSP escolheu melhor em 6 cenários e empatou em 1; o tempo foi de 9 a 11 ms por pedido (o primeiro livre leva 9 ms).

## Tolerância a faltas

| Falha | Reação do sistema |
|---|---|
| Cai uma IA | A API espera no máximo 3 s e passa para a outra IA |
| Caem as duas IAs | A API sugere o primeiro horário livre; a reserva continua |
| Cai uma API | O `nginx-api` tira-a de rotação e envia os pedidos para a outra |
| Cai um frontend | O `nginx` serve as páginas a partir do outro |
| Corte de rede numa IA | Tratado como uma IA em baixo |
| Cai a réplica | O primário continua a aceitar reservas; quando volta, a réplica recebe o que perdeu |
| Cai a BD primária | O vigia promove a réplica (3 falhas seguidas, de 3 em 3 s) e a API passa a escrever nela |

Quando o `db` antigo volta a arrancar, copia os dados da réplica promovida e volta a ser a primária; a réplica volta a clonar-se a partir dele. O script `repor-cluster.sh` faz o mesmo de forma manual, com cópia de segurança.

## Segurança

- Passwords guardadas com hash Argon2.
- Sessões com token JWT assinado, válido 1 hora.
- Perfis `utilizador`, `gestor` e `administrador`, verificados em cada pedido.
- HTTPS no Nginx (TLS 1.2 e 1.3) e cabeçalhos de segurança.
- 5 tentativas de login erradas por minuto; a seguir, **429**. A contagem fica no Redis, partilhada pelas duas APIs.
- Registo de auditoria: logins, logins falhados e bloqueados, reservas e paragens de serviços.
- O `controlo` não tem porta para fora e só aceita pedidos com o segredo `CONTROLO_TOKEN`.

Limites: o certificado é autoassinado (ambiente local) e, em repouso, só as passwords estão protegidas.

## Como correr

Requisitos: Docker Desktop e Git.

**De uma vez.** O script de arranque cria o `.env` (com segredos novos), gera o certificado HTTPS, arranca os 13 contentores e cria os dados de exemplo:

```bash
bash backend/infraestrutura/docker/arrancar.sh
# Windows: & "C:\Program Files\Git\bin\bash.exe" backend/infraestrutura/docker/arrancar.sh
```

**Passo a passo.**

1. Criar `backend/infraestrutura/docker/.env` a partir de `backend/.env.exemplo` e trocar os segredos (`JWT_SECRET`, `CONTROLO_TOKEN`, passwords).
2. Gerar o certificado HTTPS uma vez (ver `backend/infraestrutura/README.md`).
3. Arrancar tudo:

   ```bash
   cd backend/infraestrutura/docker
   docker compose -f dockercompose.yml up -d --build
   docker compose -f dockercompose.yml ps
   ```

4. Criar os dados de exemplo (salas, material e contas de teste; pode repetir-se sem duplicar):

   ```bash
   docker exec bookit-api-1 python -m app.criar_dados
   ```

5. Abrir `https://localhost:8443`. O browser avisa que o certificado é autoassinado: **Avançado → Continuar**.

Contas de teste (password `bookit123`): `ana@bookit.pt` (utilizador), `gestor@bookit.pt` (gestor) e `admin@bookit.pt` (administrador).

O `.env` e a pasta `certs/` nunca vão para o repositório.

## Testes

| O quê | Como |
|---|---|
| Testes automáticos da IA (44) | `cd backend/ia && python -m pytest` |
| Concorrência (20 pedidos) | `python backend/scripts/teste_concorrencia.py http://localhost:8080` |
| CSP contra primeiro livre | `python backend/scripts/comparar_csp_vs_primeiro_livre.py` |
| Integração e personas | `backend/scripts/testes_integracao_m3.py`, `testes_personas_m3.py` |

## Estrutura do repositório

| Pasta | O que tem |
|---|---|
| `frontend/` | Aplicação React + Vite e o seu Dockerfile |
| `backend/app/` | API de reservas (FastAPI) |
| `backend/ia/` | Serviço de IA (CSP) e os seus testes |
| `backend/db/` | Esquema da base de dados (`BookIT.sql`) |
| `backend/controlo/` | Contentor que controla os serviços para a página «Estado do sistema» |
| `backend/infraestrutura/` | Docker Compose, Nginx, réplica, failover e script de arranque (`docker/arrancar.sh`) |
| `backend/scripts/` | Testes de concorrência, comparação e integração |
| `Projeto_BookIT/` | Memória descritiva e arquivo documental das entregas (relatório final em `05_Artefactos/`) |

## Tecnologias

React · Vite · Python (FastAPI) · PostgreSQL 16 · Redis · Nginx · Docker Compose

## Equipa

- Francisco Silva
- Lueji Covilhã
- Yassin Latif
- Yosvany Costa Nunes
