# Memória Descritiva - BookIT

# Identificação

- Nome do projeto: BookIT: sistema distribuído de reservas com recomendação inteligente
- Ano letivo: 2026/2027
- Semestre: 5.º semestre (3.º ano)
- Unidade(s) curricular(es): Projeto de Desenvolvimento de Software; Engenharia de Software; Segurança Informática; Sistemas Distribuídos; Inteligência Artificial
- Docente(s): Rui Pascoal e Miguel Boavida (Projeto de Desenvolvimento de Software); Rui Ramos (Engenharia de Software); Sérgio Nunes e Pedro Brandão (Segurança Informática); Pedro Rosa (Sistemas Distribuídos); Samuel Gomes (Inteligência Artificial)
- Estudantes (Grupo 6, Licenciatura em Engenharia Informática): Francisco Silva (20241293), Lueji Covilhã (20241725), Yassin Latif (20240626) e Yosvany Costa Nunes (20230853)

# Resumo

O BookIT é um sistema de reservas de salas, equipamentos e lugares de estudo, pensado para uma universidade, onde muitas pessoas disputam os mesmos recursos. O utilizador diz o que precisa, por exemplo uma sala para seis pessoas, durante duas horas, com projetor, e o sistema devolve as cinco melhores opções de sala e horário, cada uma com o motivo, em vez de o obrigar a experimentar combinações à mão.

O sistema é distribuído e corre em 13 contentores Docker, geridos com Docker Compose. Um Nginx com HTTPS é a única entrada: reparte as páginas por dois contentores do frontend e passa os pedidos da API a um segundo Nginx, que os reparte por duas instâncias da API de reservas. A API fala com duas instâncias do serviço de IA, com um Redis e com uma base de dados PostgreSQL que tem um primário e uma réplica em streaming. Um vigia promove a réplica se o primário cair. A falha de uma IA, das duas IAs, de uma API, da rede de uma IA, da réplica ou da base de dados primária não para o serviço.

A consistência é garantida pela base de dados. Uma restrição de exclusão sobre intervalos de tempo recusa duas reservas sobrepostas no mesmo recurso, venha o pedido de que instância vier; uma chave de idempotência evita criar a mesma reserva duas vezes quando um pedido é repetido; e um trigger recusa reservas em salas inativas, indisponíveis ou sem capacidade. A IA só sugere. Quem confirma é a base de dados, dentro de uma transação.

A recomendação usa um Problema de Satisfação de Restrições (CSP), resolvido com backtracking, a heurística MRV e forward checking. As regras que não podem ser quebradas são restrições duras; as preferências do utilizador entram numa função de custo a minimizar. O mesmo motor reatribui as reservas afetadas quando uma sala fica indisponível.

Os testes confirmaram as garantias: de 20 pedidos simultâneos para a mesma sala e hora, só 1 foi confirmado e os outros 19 foram recusados; e, em 7 cenários, o CSP teve um custo médio de 0,62 contra 3,62 da escolha do primeiro horário livre, com 9 a 11 ms por pedido.

# Contexto

1.  Problema abordado

Reservar uma sala, um equipamento ou um lugar de estudo numa universidade obriga muitas vezes a ir tentando combinações de recurso, dia e hora até encontrar uma que sirva. As plataformas habituais mostram apenas o que está livre e deixam a escolha ao utilizador. Quando um recurso deixa de estar disponível, por avaria ou manutenção, as reservas afetadas têm de ser reorganizadas à mão.

Do ponto de vista técnico, o sistema tem de aguentar muitos pedidos ao mesmo tempo, incluindo pedidos para o mesmo recurso, e continuar a funcionar quando um componente falha, sem perder nem duplicar reservas confirmadas.

2.  Motivação

Escolhemos este tema porque o problema é fácil de explicar e existe em qualquer universidade. Justifica uma arquitetura distribuída: há muitos utilizadores ao mesmo tempo, a procura tem picos, por exemplo na época de exames, e o serviço não deve depender de um único servidor. Permite também trabalhar um problema clássico dos sistemas distribuídos, a consistência perante concorrência e falhas. Por fim, escolher o melhor recurso e horário encaixa num tópico de Inteligência Artificial, os Problemas de Satisfação de Restrições.

3.  Objetivos

- Criar, consultar e cancelar reservas sem sobreposições, mesmo com pedidos simultâneos.

- Manter o sistema a funcionar quando falha uma instância da API, uma instância da IA ou a base de dados primária.

- Não perder nem duplicar reservas confirmadas.

- Recomendar as melhores combinações de recurso e horário com um motor CSP e comparar o resultado com a escolha do primeiro horário livre.

- Reatribuir as reservas afetadas quando um recurso fica indisponível.

- Demonstrar com testes as garantias definidas no modelo de faltas.

Todos estes objetivos foram cumpridos e testados. Ficou por fazer a requisição de material, prevista como caso de uso secundário (ver ponto 13).

# Processo

4.  Metodologia utilizada

Seguimos uma abordagem ágil, com o trabalho dividido pelas três entregas: na primeira fizemos a análise e o desenho; na segunda, o protótipo com a base de dados, a API, a IA e a interface; na terceira, a tolerância a faltas completa, a segurança, os testes e a documentação final.

No Git, cada tarefa foi feita num ramo próprio e entrou no ramo principal por Pull Request, revisto pelo grupo antes do merge. Entre 20 de outubro e 20 de dezembro de 2026 o repositório reuniu 210 commits e 33 Pull Requests. Depois de cada funcionalidade importante, testámos as falhas parando os contentores a sério, e foi assim que encontrámos a maior parte dos erros (ponto 11).

5.  Ferramentas utilizadas

GitHub para o repositório, as tarefas e a revisão de código. Visual Studio Code como editor. Docker Desktop e Docker Compose para o ambiente de execução. pytest para os testes automáticos da IA e scripts Python para os testes de concorrência, integração e comparação. Graphviz para os diagramas.

6.  Tecnologias utilizadas

- Frontend: React com Vite, compilado e servido por Nginx em dois contentores.

- API de reservas: Python com FastAPI, em duas instâncias sem estado. Passwords com hash Argon2 e sessões com JWT.

- IA: motor CSP em Python, feito por nós, com FastAPI, em duas instâncias sem estado.

- Base de dados: PostgreSQL 16, com um primário, uma réplica em streaming assíncrono e um vigia de failover.

- Redis: contagem das tentativas de login, partilhada pelas duas APIs.

- Balanceamento e HTTPS: Nginx, numa camada para o site e noutra para a API.

- Execução: Docker e Docker Compose (13 contentores).

7.  Estrutura da equipa

O Grupo 6 tem quatro estudantes: Francisco Silva, Lueji Covilhã, Yassin Latif e Yosvany Costa Nunes. O trabalho dividiu-se em quatro áreas: API e lógica de reservas, interface web, motor de IA, e base de dados com infraestrutura. Cada elemento ficou responsável por uma área, mas todos participaram na documentação, nos testes, na revisão do código dos colegas e na apresentação.

# Resultados

8.  Descrição da solução desenvolvida

**Fluxo de uma reserva.** O utilizador entra na aplicação web e pede, por exemplo, uma sala para seis pessoas, durante duas horas, com projetor (Figura 16). O pedido chega por HTTPS ao Nginx, passa ao Nginx da API e é atendido por uma das duas instâncias da API. A API lê da base de dados os recursos, as reservas existentes e as indisponibilidades e envia-os ao serviço de IA, que devolve as cinco melhores opções, cada uma com o motivo (Figuras 4 e 17). O utilizador escolhe e confirma. A API grava a reserva numa transação. Se entretanto outra pessoa ficou com a sala, a base de dados recusa a gravação, a API responde 409 e o utilizador pede novas opções (Figura 18).

**Arquitetura (Figura 1).** São 13 contentores: o Nginx do site (HTTPS, TLS 1.2 e 1.3), dois frontends, o Nginx da API, duas APIs, duas IAs, o Redis, a base de dados primária, a réplica, o vigia de failover e o contentor de controlo, que a página «Estado do sistema» usa para ver os serviços e pará-los ou arrancá-los. As instâncias do frontend, da API e da IA não guardam estado, por isso qualquer uma pode atender qualquer pedido.

**Consistência.** A tabela de reservas tem uma restrição `EXCLUDE USING gist` que impede duas reservas confirmadas sobrepostas no mesmo recurso, uma coluna `chave_idempotencia` única e um trigger que valida o recurso, a indisponibilidade e a capacidade. A API traduz as recusas da base de dados em respostas claras: 409 para conflito ou duplicado e 400 para uma regra violada. Se o mesmo pedido chega duas vezes, a segunda devolve a reserva que já existe.

**Motor de IA (Figura 5).** As variáveis são as sessões a marcar e o domínio de cada uma são os pares (sala, horário) possíveis. As restrições duras eliminam o que é impossível: tipo de recurso, capacidade, equipamento, horário de funcionamento, sala livre e hora ainda por passar. As restrições binárias evitam que duas sessões do mesmo pedido colidam. A procura usa backtracking com MRV, para escolher primeiro a variável com menos opções, e forward checking, para cortar cedo os caminhos sem saída. A função de custo ordena as opções que sobram pelas preferências: horas fora do período pedido, outro edifício, lugares vazios e ocupação da sala. Num exemplo típico, de 375 opções ficam 187 válidas e são devolvidas as 5 melhores. A API tenta a primeira IA e depois a segunda, no máximo 3 segundos cada; se nenhuma responder, sugere as primeiras opções livres que cumprem as regras e a reserva continua.

**Tolerância a faltas (Figuras 6 e 10).** O Nginx da API tira de rotação uma API que falhe e repete o pedido na outra. O Nginx do site faz o mesmo com os frontends. Uma IA sem rede é tratada como uma IA em baixo. Se a réplica cair, o primário continua a aceitar reservas e, quando ela volta, recebe o que ficou para trás. O vigia pergunta ao primário de 3 em 3 segundos se está vivo e, ao fim de 3 falhas seguidas, promove a réplica. As APIs ligam-se às duas bases de dados e escolhem sempre a que aceita escritas, por isso passam a escrever na réplica promovida sem mudar nada. Quando o primário antigo volta, copia os dados da réplica, incluindo as reservas feitas durante a falha, e volta a ser primário; a réplica volta a clonar-se a partir dele. Um script (`repor-cluster.sh`) faz esta volta ao normal de forma manual, com cópia de segurança.

**Segurança.** Passwords com hash Argon2, sessões JWT válidas 1 hora, três perfis verificados em cada pedido, HTTPS com cabeçalhos de segurança, limite de 5 tentativas de login erradas por minuto (contado no Redis e partilhado pelas duas APIs, com resposta 429) e um registo de auditoria de logins, reservas e ações sobre os serviços (Figura 28). O contentor de controlo não tem porta para fora e só aceita pedidos da API com um segredo próprio.

**Testes.** 44 testes automáticos da IA (pytest) e scripts de concorrência, integração, personas e comparação. Os resultados estão no ponto 10 e na pasta 06_Dados_Investigacao.

9.  Funcionalidades principais

- Utilizador: criar conta e entrar, pedir uma recomendação de sala e horário com os motivos, reservar, consultar as reservas próximas, passadas e canceladas, cancelar, ver os recursos e relatar um problema numa sala (Figuras 13 a 23).

- Gestor: ver o painel com os recursos e todas as reservas, marcar uma sala como indisponível, reatribuir as reservas afetadas com a IA e tratar os problemas relatados (Figuras 24 a 26).

- Administrador: tudo o que o gestor faz, mais gerir utilizadores e perfis, consultar o registo de auditoria e ver e controlar o estado do sistema (Figuras 27 e 28).

- Reservas sem sobreposições nem duplicados, mesmo com pedidos simultâneos e com falhas.

10. Contributos relevantes

- A consistência das reservas é assegurada pela própria base de dados, independentemente de quantas instâncias da API existam. No teste de concorrência (17/12/2026), 20 pedidos simultâneos para a mesma sala e hora deram 1 reserva confirmada e 19 recusadas com 409; repetir o pedido vencedor devolveu a mesma reserva.

- Um modelo de faltas explícito, com todos os cenários testados: queda de uma IA, das duas IAs, de uma API, corte de rede de uma IA, queda da réplica e queda da base de dados primária, com promoção da réplica e volta ao normal.

- A aplicação de um CSP a um problema real de afetação de recursos, com o mesmo motor a recomendar, a marcar várias sessões e a reatribuir reservas. Comparado com a escolha do primeiro horário livre em 7 cenários, o CSP teve custo médio de 0,62 contra 3,62, escolheu melhor em 6 cenários e empatou em 1, com 9 a 11 ms por pedido (o primeiro livre leva 9 ms).

- O limite de tentativas de login funciona com as duas APIs: 5 respostas 401 e depois 429.

# Reflexão

11. Lições aprendidas

Pôr as garantias na base de dados tornou o resto mais simples: a API e a IA puderam ser duplicadas sem cuidados especiais, porque nenhuma delas decide sozinha se uma reserva entra. Separar quem sugere (a IA) de quem confirma (a base de dados) foi a decisão mais importante do projeto.

Só ao derrubar os serviços a sério encontrámos os erros escondidos. Por exemplo, o vigia contava o arranque da base de dados como uma falha e promovia a réplica sem razão; no Mac, o script que cria o utilizador da replicação não corria por falta de permissões; e a primeira forma de dar à API os dois endereços da base de dados não era aceite pelo SQLAlchemy. Na verificação final encontrámos ainda um caso em que a IA sugeria uma sala marcada como indisponível nesse dia (a base de dados recusava depois a reserva); a API passou a enviar à IA as indisponibilidades como períodos ocupados. Todos foram corrigidos e testados outra vez. Aprendemos também que a volta ao normal depois de um failover é tão importante como o failover em si: um primário antigo que arranca com dados velhos cria duas primárias diferentes.

12. Limitações

- A replicação é assíncrona: uma reserva confirmada no último instante antes de o primário cair pode não ter chegado à réplica.

- Tudo corre numa só máquina e o vigia é único. O Nginx do site também é único e, se falhar, o site fica inacessível.

- O certificado HTTPS é autoassinado (ambiente local) e, em repouso, só as passwords estão protegidas.

- A IA não garante a solução ótima: devolve as melhores opções que encontra dentro da procura.

- O modelo de faltas considera paragens de componentes e cortes de rede, uma falha de cada vez, e não comportamentos maliciosos.

13. Trabalho futuro

Usar uma ferramenta própria de alta disponibilidade para o PostgreSQL, como Patroni ou repmgr, em várias máquinas, e duplicar o Nginx de entrada. No motor de IA, acrescentar AC-3 e branch and bound para reduzir a procura e garantir a melhor solução. Implementar a requisição de material, que ficou por fazer, e, se houver dados suficientes, um modelo simples para prever a procura por dia e hora.

# Imagens

As imagens estão na pasta 02_Imagens (todas com mais de 3000 px no maior lado). As figuras 1 a 12 são diagramas e mockups; as figuras 1 a 6, 10 e 11 foram atualizadas para a versão final e as figuras 7 a 9 são os mockups da 1.ª entrega, mantidos para documentar o processo. As figuras 13 a 28 são capturas da aplicação final.

1. Arquitetura final (13 contentores)
2. Diagrama de casos de uso (final)
3. Modelo de dados final (14 tabelas)
4. Diagrama de sequência: recomendação e confirmação da reserva (final)
5. Fluxo do motor CSP
6. Failover da base de dados primária, com o vigia
7. Mockup do ecrã Nova reserva (1.ª entrega)
8. Mockup do ecrã com as opções recomendadas (1.ª entrega)
9. Mockup do painel do gestor (1.ª entrega)
10. Modelo de faltas: cenários e resultados dos testes
11. Stack tecnológica final
12. Planeamento do projeto
13. Página inicial
14. Login
15. Registo
16. Nova reserva
17. Opções recomendadas pela IA, com os motivos
18. Conflito: a sala já foi reservada (409)
19. As minhas reservas: próximas
20. As minhas reservas: passadas
21. As minhas reservas: canceladas
22. Recursos
23. Relatar um problema
24. Painel do gestor: recursos
25. Painel do gestor: reservas
26. Problemas relatados (gestor)
27. Utilizadores (administrador)
28. Registo de auditoria (administrador)

# Ficheiros técnicos

- Arquitetura do sistema: imagem 1 e 04_Documentacao_Tecnica/diagramas_vetoriais/img01_arquitetura.svg.
- Diagramas UML: imagens 2 (casos de uso) e 4 (sequência) e 04_Documentacao_Tecnica/diagramas_vetoriais.
- Estrutura da base de dados: imagem 3, 04_Documentacao_Tecnica/estrutura_base_dados.sql (14 tabelas) e diagramas_vetoriais/img03_modelo_dados.svg; base de dados de exemplo em 05_Artefactos/base_de_dados.
- Capturas da aplicação: imagens 13 a 28 e 04_Documentacao_Tecnica/capturas.
- Repositório Git: https://github.com/yxsin720/BookIT (instruções para correr no README.md e script de arranque backend/infraestrutura/docker/arrancar.sh).
- Modelo de faltas: 04_Documentacao_Tecnica/Modelo_de_Faltas_BookIT.pdf.
- Resultados dos testes: 06_Dados_Investigacao.
- Slides da apresentação final: 05_Artefactos/Grupo06_BookIT_Apresentacao_Final.pdf.
