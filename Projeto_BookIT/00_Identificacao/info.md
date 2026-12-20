# BookIT

1. **Título do projeto:** BookIT: sistema distribuído de reservas com recomendação inteligente
2. **Ano letivo:** 2026/2027
3. **Semestre:** 5.º semestre
4. **Curso(s) envolvidos:** Licenciatura em Engenharia Informática (L-EI)
5. **Unidade(s) curricular(es):** Projeto de Desenvolvimento de Software; Engenharia de Software; Segurança Informática; Sistemas Distribuídos; Inteligência Artificial
6. **Docente(s):** Rui Pascoal e Miguel Boavida (Projeto de Desenvolvimento de Software); Rui Ramos (Engenharia de Software); Sérgio Nunes e Pedro Brandão (Segurança Informática); Pedro Rosa (Sistemas Distribuídos); Samuel Gomes (Inteligência Artificial)
7. **Estudantes participantes (Grupo 6):**

| Nome completo | N.º de estudante | Curso | Ano curricular | Contacto institucional |
|---|---|---|---|---|
| Yassin Latif | 20240626 | Licenciatura em Engenharia Informática | 3.º | Não aplicável |
| Yosvany Costa Nunes | 20230853 | Licenciatura em Engenharia Informática | 3.º | Não aplicável |
| Francisco Silva | 20241293 | Licenciatura em Engenharia Informática | 3.º | Não aplicável |
| Lueji Covilhã | 20241725 | Licenciatura em Engenharia Informática | 3.º | Não aplicável |

8. **Palavras-chave:** sistemas distribuídos; reservas; tolerância a faltas; replicação; failover; PostgreSQL; Problemas de Satisfação de Restrições (CSP); inteligência artificial; recomendação; Docker
9. **Tecnologias utilizadas:** React, Vite, Python, FastAPI, PostgreSQL 16, Redis, Nginx, Docker, Docker Compose, pytest, GitHub
10. **Resumo curto:** O BookIT é um sistema distribuído de reservas de salas, equipamentos e lugares de estudo, pensado para uma universidade. O utilizador diz o que precisa e um motor de IA, baseado num Problema de Satisfação de Restrições (CSP) resolvido com backtracking, MRV e forward checking, recomenda as 5 melhores combinações de recurso e horário, com o motivo de cada uma; quando uma sala fica indisponível, reatribui só as reservas afetadas. A IA sugere e a base de dados confirma: uma restrição de exclusão, uma chave de idempotência e um trigger garantem que não há reservas sobrepostas nem duplicadas. O sistema corre em 13 contentores Docker: um Nginx com HTTPS reparte as páginas por dois frontends e passa a API a um segundo Nginx, que a reparte por duas instâncias; há duas instâncias da IA, um Redis para o limite de tentativas de login, um PostgreSQL primário com uma réplica assíncrona e um vigia que a promove se o primário cair. Os testes mostraram que o sistema continua a funcionar quando falha uma IA, as duas IAs, uma API, a rede de uma IA ou a base de dados primária; que, de 20 pedidos simultâneos para a mesma sala e hora, só 1 é confirmado; e que o CSP escolhe melhor do que o primeiro horário livre (custo médio 0,62 contra 3,62 em 7 cenários), com tempos de 9 a 11 ms por pedido.
11. **Repositório:** https://github.com/yxsin720/BookIT
