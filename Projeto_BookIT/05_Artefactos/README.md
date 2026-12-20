# Artefactos

## Repositório Git

O código completo (frontend, API, IA, base de dados, infraestrutura e testes) está em https://github.com/yxsin720/BookIT, com o histórico de commits e Pull Requests de todo o semestre. As instruções para o correr estão no `README.md` da raiz; o script `backend/infraestrutura/docker/arrancar.sh` arranca tudo de uma vez.

## Documentos

| Ficheiro | O que é |
|---|---|
| `Grupo06_BookIT_Relatorio_Final.pdf` | Relatório final (memória descritiva), submetido no Canvas |
| `Grupo06_BookIT_Apresentacao_Final.pdf` | Slides da apresentação final, submetidos no Canvas |
| `BookIT_Apresentacao.pdf`, `BookIT_Apresentacao.pptx` | Slides da apresentação da 1.ª entrega |

## Design

- Mockups da 1.ª entrega: imagens 7 a 9 em `02_Imagens`.
- Diagramas em formato vetorial: `04_Documentacao_Tecnica/diagramas_vetoriais`.
- Cores do site (`frontend/src/index.css`), também usadas nos slides e no relatório:

| Uso | Cor |
|---|---|
| Marca e texto | `#141414` |
| Fundo | `#f6f1e7` |
| Superfícies (cartões) | `#fffdf8` |
| Vermelho (ações e destaques) | `#d7261e` |
| Vermelho mais escuro (hover e texto) | `#b31d16` |
| Sucesso | `#2f6b3a` |
| Aviso | `#8a5a12` |

- Tipos de letra: o site usa a fonte do sistema (`system-ui`); os slides usam Rubik (títulos) e Inter (texto).

## Assets

| Ficheiro | O que é |
|---|---|
| `assets/logo_bookit.svg`, `assets/logo_bookit.png` | Logótipo do BookIT (o mesmo ícone do site, `frontend/public/favicon.svg`) |
| `assets/salas/` | Fotografias das salas usadas no site (`frontend/public/salas`) |

## Base de dados

| Ficheiro | O que é |
|---|---|
| `base_de_dados/bookit_exemplo.sql` | Cópia (pg_dump) de uma base de dados de exemplo: a estrutura final com 14 tabelas e os dados de exemplo (4 salas, 4 equipamentos, horários e 3 contas de teste com a password `bookit123`) |

Para restaurar numa base de dados vazia:

```bash
createdb bookit_exemplo
psql -d bookit_exemplo -f base_de_dados/bookit_exemplo.sql
```

A estrutura sozinha, comentada, está em `04_Documentacao_Tecnica/estrutura_base_dados.sql`.
