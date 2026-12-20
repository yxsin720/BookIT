# Dados e resultados dos testes

Resultados dos testes do BookIT (3.ª entrega). Os scripts estão em `backend/scripts/` e os testes da IA em `backend/ia/` no repositório.

## 1. Concorrência (17/12/2026)

Script: `backend/scripts/teste_concorrencia.py`, através do Nginx (as duas APIs).

| Medida | Resultado |
|---|---|
| Pedidos simultâneos para a mesma sala e hora | 20 |
| Reservas confirmadas (201) | 1 |
| Recusadas por conflito (409) | 19 |
| Repetir o pedido vencedor com a mesma chave | HTTP 200, a mesma reserva |
| Veredicto | **PASSOU** |

## 2. CSP contra primeiro horário livre

Script: `backend/scripts/comparar_csp_vs_primeiro_livre.py`. Dados completos em `resultados_comparacao.csv`. O custo é calculado pela mesma função de custo da IA (menor = melhor).

| Cenário | Custo CSP | Custo primeiro livre | ms CSP | ms primeiro livre |
|---|---|---|---|---|
| 2 pessoas, 30 min | 1,33 | 1,50 | 11 | 9 |
| 4 pessoas, 1 h | 0,67 | 1,00 | 9 | 9 |
| 4 pessoas, 1 h, manhã | 0,67 | 1,00 | 10 | 9 |
| 4 pessoas, 1 h, tarde | 0,67 | 19,00 | 9 | 9 |
| 6 pessoas, 2 h | 0,00 | 0,50 | 9 | 9 |
| 4 pessoas, 1 h, projetor | 1,00 | 1,00 | 10 | 9 |
| 10 pessoas, 2 h | 0,00 | 1,33 | 9 | 9 |
| **Média** | **0,62** | **3,62** | 9–11 | 9 |

O CSP escolheu melhor em 6 dos 7 cenários e empatou em 1.

## 3. Limite de tentativas de login

5 tentativas com a password errada responderam 401; a 6.ª respondeu 429. A contagem fica no Redis e é partilhada pelas duas APIs.

## 4. Falhas (modelo de faltas)

| Cenário | Resultado |
|---|---|
| C1. Cai uma API | O site continua a responder pela outra. Testado |
| C2. Cai uma IA / as duas | A recomendação continua (outra IA ou primeiras opções livres). Testado |
| C3. Cai a BD primária | O vigia promove a réplica e as reservas continuam; a volta ao normal deixa a réplica outra vez em streaming. Testado |
| C4. Cai a réplica | O primário continua a aceitar reservas; ao voltar, a réplica recupera o que perdeu. Testado (verificação final) |
| C5. Corte de rede de uma IA | Tratado como uma IA em baixo. Testado |

Detalhes em `04_Documentacao_Tecnica/Modelo_de_Faltas_BookIT.pdf`.

## 5. Testes automáticos da IA

44 testes (pytest) em `backend/ia/test_*.py`: modelo, domínios, restrições, backtracking, heurísticas, custo, motivos, recomendação, reatribuição, primeiro livre e endpoints.

## 6. Verificação final (20/12/2026)

Repetimos os testes num ambiente montado só para isso: PostgreSQL 16 (primário + réplica em streaming), Redis, Nginx a balancear duas APIs e duas IAs, todos como processos locais, com os scripts reais do repositório (`failover.sh`, `db-entrypoint.sh`, `replica-entrypoint.sh`).

| Teste | Resultado |
|---|---|
| 44 testes da IA (pytest) | 44 passaram |
| Concorrência, através do Nginx | {201: 1, 409: 19}; repetição devolve a mesma reserva. PASSOU |
| Integração (`testes_integracao_m3.py conflito`) | Mesma chave → 200; outra pessoa, mesma sala → 409; 20 simultâneos → 1 × 201 e 19 × 409 |
| Personas (`testes_personas_m3.py`, 5 repetições) | T1–T4 sem erros; medianas 17 / 9 / 21 / 15 ms |
| Limite de logins | 5 × 401 e depois 429 |
| Cai a ia-1 | A recomendação veio da ia-2 |
| Caem a ia-1 e a ia-2 | Origem «primeiro_livre», com opções |
| Cai a api-1 | Todos os pedidos pelo Nginx deram 200 (api-2) |
| Cai a BD primária | O vigia promoveu a réplica; a reserva voltou a ser aceite 8 s depois da queda |
| Cai a réplica | Com a réplica parada, 5 reservas seguidas → 201 e o vigia não promoveu nada; ao arrancar, a réplica voltou a streaming sem nova cópia e recebeu as 5 reservas (atraso 0) |
| Volta automática do db (2 ciclos) | O db antigo copiou a réplica e voltou a primário; a réplica voltou a streaming; as reservas feitas durante a falha estavam nas duas BD |
| Compilação do frontend (`vite build`) | Sem erros |

Erro encontrado e corrigido nesta verificação: a IA podia sugerir uma sala marcada como indisponível nesse dia (a base de dados recusava depois a reserva com 400). A API passou a enviar à IA as indisponibilidades como períodos ocupados; com a correção, as personas correram sem erros.
