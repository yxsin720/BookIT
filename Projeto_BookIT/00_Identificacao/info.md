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
| Francisco Silva | 20241293 | Licenciatura em Engenharia Informática | 3.º | Não aplicável |
| Lueji Covilhã | 20241725 | Licenciatura em Engenharia Informática | 3.º | Não aplicável |
| Yassin Latif | 20240626 | Licenciatura em Engenharia Informática | 3.º | Não aplicável |
| Yosvany Costa Nunes | 20230853 | Licenciatura em Engenharia Informática | 3.º | Não aplicável |

8. **Palavras-chave:** sistemas distribuídos; reservas; tolerância a faltas; replicação; failover; PostgreSQL; Problemas de Satisfação de Restrições (CSP); inteligência artificial; recomendação; Docker
9. **Tecnologias utilizadas:** React, Vite, Python, FastAPI, PostgreSQL 16, Redis, Nginx, Docker, Docker Compose, pytest, GitHub
10. **Resumo curto:** O BookIT é um sistema distribuído de reservas de salas, equipamentos e lugares de estudo para uma universidade. O utilizador diz o que precisa e um motor de Inteligência Artificial, baseado num Problema de Satisfação de Restrições (CSP), recomenda as cinco melhores combinações de sala e horário, com o motivo de cada uma, e reatribui as reservas quando uma sala fica indisponível. A IA sugere e a base de dados confirma: restrições no PostgreSQL impedem reservas sobrepostas ou duplicadas, mesmo com pedidos simultâneos. O sistema corre em 13 contentores Docker, com frontend, API e IA em duplicado atrás de dois Nginx com HTTPS, um Redis e uma base de dados primária com réplica e failover automático. Os testes mostraram que o serviço continua disponível quando falha uma das suas componentes.
