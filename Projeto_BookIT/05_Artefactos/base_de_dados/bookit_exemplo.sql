-- BookIT · base de dados de exemplo (PostgreSQL 16)
-- Estrutura final (14 tabelas) + dados de exemplo criados por backend/app/criar_dados.py:
-- 4 salas, 4 equipamentos de empréstimo, horários e 3 contas de teste (password bookit123).
-- Restaurar numa base de dados vazia:  createdb bookit_exemplo && psql -d bookit_exemplo -f bookit_exemplo.sql

--
-- PostgreSQL database dump
--


-- Dumped from database version 16.15 (Ubuntu 16.15-0ubuntu0.24.04.1)
-- Dumped by pg_dump version 16.15 (Ubuntu 16.15-0ubuntu0.24.04.1)

SET statement_timeout = 0;
SET lock_timeout = 0;
SET idle_in_transaction_session_timeout = 0;
SET client_encoding = 'UTF8';
SET standard_conforming_strings = on;
SELECT pg_catalog.set_config('search_path', '', false);
SET check_function_bodies = false;
SET xmloption = content;
SET client_min_messages = warning;
SET row_security = off;

--
-- Name: btree_gist; Type: EXTENSION; Schema: -; Owner: -
--

CREATE EXTENSION IF NOT EXISTS btree_gist WITH SCHEMA public;


--
-- Name: EXTENSION btree_gist; Type: COMMENT; Schema: -; Owner: -
--

COMMENT ON EXTENSION btree_gist IS 'support for indexing common datatypes in GiST';


--
-- Name: estado_reserva; Type: TYPE; Schema: public; Owner: -
--

CREATE TYPE public.estado_reserva AS ENUM (
    'confirmada',
    'cancelada',
    'reatribuida'
);


--
-- Name: origem_reserva; Type: TYPE; Schema: public; Owner: -
--

CREATE TYPE public.origem_reserva AS ENUM (
    'manual',
    'ia',
    'primeiro_livre',
    'reatribuicao'
);


--
-- Name: perfil_utilizador; Type: TYPE; Schema: public; Owner: -
--

CREATE TYPE public.perfil_utilizador AS ENUM (
    'utilizador',
    'gestor',
    'administrador'
);


--
-- Name: fn_validar_reserva(); Type: FUNCTION; Schema: public; Owner: -
--

CREATE FUNCTION public.fn_validar_reserva() RETURNS trigger
    LANGUAGE plpgsql
    AS $$
BEGIN
    IF NEW.estado = 'confirmada' THEN
        IF NOT EXISTS (SELECT 1 FROM recursos WHERE id = NEW.recurso_id AND ativo) THEN
            RAISE EXCEPTION 'Recurso % inativo', NEW.recurso_id;
        END IF;
        IF EXISTS (SELECT 1 FROM indisponibilidades
                   WHERE recurso_id = NEW.recurso_id AND periodo && NEW.periodo) THEN
            RAISE EXCEPTION 'Recurso % indisponível no período pedido', NEW.recurso_id;
        END IF;
        IF NEW.n_pessoas > (SELECT capacidade FROM recursos WHERE id = NEW.recurso_id) THEN
            RAISE EXCEPTION 'Capacidade do recurso % excedida', NEW.recurso_id;
        END IF;
    END IF;
    RETURN NEW;
END;
$$;


SET default_tablespace = '';

SET default_table_access_method = heap;

--
-- Name: auditoria; Type: TABLE; Schema: public; Owner: -
--

CREATE TABLE public.auditoria (
    id bigint NOT NULL,
    criado_em timestamp with time zone DEFAULT now() NOT NULL,
    utilizador_id bigint,
    email character varying(255),
    acao character varying(50) NOT NULL,
    detalhe jsonb,
    ip character varying(45)
);


--
-- Name: auditoria_id_seq; Type: SEQUENCE; Schema: public; Owner: -
--

CREATE SEQUENCE public.auditoria_id_seq
    START WITH 1
    INCREMENT BY 1
    NO MINVALUE
    NO MAXVALUE
    CACHE 1;


--
-- Name: auditoria_id_seq; Type: SEQUENCE OWNED BY; Schema: public; Owner: -
--

ALTER SEQUENCE public.auditoria_id_seq OWNED BY public.auditoria.id;


--
-- Name: equipamentos; Type: TABLE; Schema: public; Owner: -
--

CREATE TABLE public.equipamentos (
    id smallint NOT NULL,
    nome character varying(80) NOT NULL
);


--
-- Name: equipamentos_id_seq; Type: SEQUENCE; Schema: public; Owner: -
--

CREATE SEQUENCE public.equipamentos_id_seq
    AS smallint
    START WITH 1
    INCREMENT BY 1
    NO MINVALUE
    NO MAXVALUE
    CACHE 1;


--
-- Name: equipamentos_id_seq; Type: SEQUENCE OWNED BY; Schema: public; Owner: -
--

ALTER SEQUENCE public.equipamentos_id_seq OWNED BY public.equipamentos.id;


--
-- Name: horario_funcionamento; Type: TABLE; Schema: public; Owner: -
--

CREATE TABLE public.horario_funcionamento (
    id bigint NOT NULL,
    recurso_id bigint NOT NULL,
    dia_semana smallint NOT NULL,
    abertura time without time zone NOT NULL,
    fecho time without time zone NOT NULL,
    CONSTRAINT horario_funcionamento_check CHECK ((abertura < fecho)),
    CONSTRAINT horario_funcionamento_dia_semana_check CHECK (((dia_semana >= 0) AND (dia_semana <= 6)))
);


--
-- Name: horario_funcionamento_id_seq; Type: SEQUENCE; Schema: public; Owner: -
--

CREATE SEQUENCE public.horario_funcionamento_id_seq
    START WITH 1
    INCREMENT BY 1
    NO MINVALUE
    NO MAXVALUE
    CACHE 1;


--
-- Name: horario_funcionamento_id_seq; Type: SEQUENCE OWNED BY; Schema: public; Owner: -
--

ALTER SEQUENCE public.horario_funcionamento_id_seq OWNED BY public.horario_funcionamento.id;


--
-- Name: indisponibilidades; Type: TABLE; Schema: public; Owner: -
--

CREATE TABLE public.indisponibilidades (
    id bigint NOT NULL,
    recurso_id bigint NOT NULL,
    periodo tstzrange NOT NULL,
    motivo text,
    criado_por bigint NOT NULL,
    criado_em timestamp with time zone DEFAULT now() NOT NULL,
    CONSTRAINT indisponibilidades_periodo_check CHECK ((NOT isempty(periodo)))
);


--
-- Name: indisponibilidades_id_seq; Type: SEQUENCE; Schema: public; Owner: -
--

CREATE SEQUENCE public.indisponibilidades_id_seq
    START WITH 1
    INCREMENT BY 1
    NO MINVALUE
    NO MAXVALUE
    CACHE 1;


--
-- Name: indisponibilidades_id_seq; Type: SEQUENCE OWNED BY; Schema: public; Owner: -
--

ALTER SEQUENCE public.indisponibilidades_id_seq OWNED BY public.indisponibilidades.id;


--
-- Name: preferencias_utilizador; Type: TABLE; Schema: public; Owner: -
--

CREATE TABLE public.preferencias_utilizador (
    utilizador_id bigint NOT NULL,
    local_preferido character varying(120),
    hora_preferida_ini time without time zone,
    hora_preferida_fim time without time zone,
    CONSTRAINT preferencias_utilizador_check CHECK (((hora_preferida_ini IS NULL) OR (hora_preferida_fim IS NULL) OR (hora_preferida_ini < hora_preferida_fim)))
);


--
-- Name: problemas; Type: TABLE; Schema: public; Owner: -
--

CREATE TABLE public.problemas (
    id bigint NOT NULL,
    utilizador_id bigint NOT NULL,
    recurso_id bigint NOT NULL,
    categoria character varying(20) NOT NULL,
    descricao character varying(500) NOT NULL,
    estado character varying(20) DEFAULT 'aberto'::character varying NOT NULL,
    criado_em timestamp with time zone DEFAULT now() NOT NULL,
    resolvido_em timestamp with time zone,
    CONSTRAINT problemas_categoria_check CHECK (((categoria)::text = ANY ((ARRAY['equipamento'::character varying, 'limpeza'::character varying, 'ruido'::character varying, 'temperatura'::character varying, 'outro'::character varying])::text[]))),
    CONSTRAINT problemas_descricao_check CHECK ((length(TRIM(BOTH FROM descricao)) >= 10)),
    CONSTRAINT problemas_estado_check CHECK (((estado)::text = ANY ((ARRAY['aberto'::character varying, 'em_analise'::character varying, 'resolvido'::character varying])::text[])))
);


--
-- Name: problemas_id_seq; Type: SEQUENCE; Schema: public; Owner: -
--

CREATE SEQUENCE public.problemas_id_seq
    START WITH 1
    INCREMENT BY 1
    NO MINVALUE
    NO MAXVALUE
    CACHE 1;


--
-- Name: problemas_id_seq; Type: SEQUENCE OWNED BY; Schema: public; Owner: -
--

ALTER SEQUENCE public.problemas_id_seq OWNED BY public.problemas.id;


--
-- Name: reatribuicoes; Type: TABLE; Schema: public; Owner: -
--

CREATE TABLE public.reatribuicoes (
    id bigint NOT NULL,
    reserva_antiga_id bigint NOT NULL,
    reserva_nova_id bigint,
    indisponibilidade_id bigint,
    feita_por bigint,
    criado_em timestamp with time zone DEFAULT now() NOT NULL
);


--
-- Name: reatribuicoes_id_seq; Type: SEQUENCE; Schema: public; Owner: -
--

CREATE SEQUENCE public.reatribuicoes_id_seq
    START WITH 1
    INCREMENT BY 1
    NO MINVALUE
    NO MAXVALUE
    CACHE 1;


--
-- Name: reatribuicoes_id_seq; Type: SEQUENCE OWNED BY; Schema: public; Owner: -
--

ALTER SEQUENCE public.reatribuicoes_id_seq OWNED BY public.reatribuicoes.id;


--
-- Name: recomendacoes_log; Type: TABLE; Schema: public; Owner: -
--

CREATE TABLE public.recomendacoes_log (
    id bigint NOT NULL,
    utilizador_id bigint,
    metodo character varying(20) NOT NULL,
    pedido jsonb NOT NULL,
    n_opcoes integer DEFAULT 0 NOT NULL,
    tempo_resposta_ms integer,
    reserva_id bigint,
    criado_em timestamp with time zone DEFAULT now() NOT NULL,
    CONSTRAINT recomendacoes_log_metodo_check CHECK (((metodo)::text = ANY ((ARRAY['csp'::character varying, 'primeiro_livre'::character varying])::text[])))
);


--
-- Name: recomendacoes_log_id_seq; Type: SEQUENCE; Schema: public; Owner: -
--

CREATE SEQUENCE public.recomendacoes_log_id_seq
    START WITH 1
    INCREMENT BY 1
    NO MINVALUE
    NO MAXVALUE
    CACHE 1;


--
-- Name: recomendacoes_log_id_seq; Type: SEQUENCE OWNED BY; Schema: public; Owner: -
--

ALTER SEQUENCE public.recomendacoes_log_id_seq OWNED BY public.recomendacoes_log.id;


--
-- Name: recurso_equipamento; Type: TABLE; Schema: public; Owner: -
--

CREATE TABLE public.recurso_equipamento (
    recurso_id bigint NOT NULL,
    equipamento_id smallint NOT NULL
);


--
-- Name: recursos; Type: TABLE; Schema: public; Owner: -
--

CREATE TABLE public.recursos (
    id bigint NOT NULL,
    tipo_id smallint NOT NULL,
    nome character varying(120) NOT NULL,
    localizacao character varying(120),
    capacidade integer DEFAULT 1 NOT NULL,
    ativo boolean DEFAULT true NOT NULL,
    criado_em timestamp with time zone DEFAULT now() NOT NULL,
    CONSTRAINT recursos_capacidade_check CHECK ((capacidade > 0))
);


--
-- Name: recursos_id_seq; Type: SEQUENCE; Schema: public; Owner: -
--

CREATE SEQUENCE public.recursos_id_seq
    START WITH 1
    INCREMENT BY 1
    NO MINVALUE
    NO MAXVALUE
    CACHE 1;


--
-- Name: recursos_id_seq; Type: SEQUENCE OWNED BY; Schema: public; Owner: -
--

ALTER SEQUENCE public.recursos_id_seq OWNED BY public.recursos.id;


--
-- Name: reserva_equipamento; Type: TABLE; Schema: public; Owner: -
--

CREATE TABLE public.reserva_equipamento (
    reserva_id bigint NOT NULL,
    equipamento_id smallint NOT NULL
);


--
-- Name: reservas; Type: TABLE; Schema: public; Owner: -
--

CREATE TABLE public.reservas (
    id bigint NOT NULL,
    utilizador_id bigint NOT NULL,
    recurso_id bigint NOT NULL,
    periodo tstzrange NOT NULL,
    n_pessoas integer DEFAULT 1 NOT NULL,
    estado public.estado_reserva DEFAULT 'confirmada'::public.estado_reserva NOT NULL,
    origem public.origem_reserva DEFAULT 'manual'::public.origem_reserva NOT NULL,
    criado_em timestamp with time zone DEFAULT now() NOT NULL,
    cancelado_em timestamp with time zone,
    chave_idempotencia text,
    CONSTRAINT reservas_n_pessoas_check CHECK ((n_pessoas > 0)),
    CONSTRAINT reservas_periodo_check CHECK ((NOT isempty(periodo))),
    CONSTRAINT reservas_periodo_check1 CHECK (((NOT lower_inf(periodo)) AND (NOT upper_inf(periodo))))
);


--
-- Name: reservas_id_seq; Type: SEQUENCE; Schema: public; Owner: -
--

CREATE SEQUENCE public.reservas_id_seq
    START WITH 1
    INCREMENT BY 1
    NO MINVALUE
    NO MAXVALUE
    CACHE 1;


--
-- Name: reservas_id_seq; Type: SEQUENCE OWNED BY; Schema: public; Owner: -
--

ALTER SEQUENCE public.reservas_id_seq OWNED BY public.reservas.id;


--
-- Name: tipos_recurso; Type: TABLE; Schema: public; Owner: -
--

CREATE TABLE public.tipos_recurso (
    id smallint NOT NULL,
    nome character varying(60) NOT NULL
);


--
-- Name: tipos_recurso_id_seq; Type: SEQUENCE; Schema: public; Owner: -
--

CREATE SEQUENCE public.tipos_recurso_id_seq
    AS smallint
    START WITH 1
    INCREMENT BY 1
    NO MINVALUE
    NO MAXVALUE
    CACHE 1;


--
-- Name: tipos_recurso_id_seq; Type: SEQUENCE OWNED BY; Schema: public; Owner: -
--

ALTER SEQUENCE public.tipos_recurso_id_seq OWNED BY public.tipos_recurso.id;


--
-- Name: utilizadores; Type: TABLE; Schema: public; Owner: -
--

CREATE TABLE public.utilizadores (
    id bigint NOT NULL,
    nome character varying(120) NOT NULL,
    email character varying(255) NOT NULL,
    password_hash text NOT NULL,
    perfil public.perfil_utilizador DEFAULT 'utilizador'::public.perfil_utilizador NOT NULL,
    ativo boolean DEFAULT true NOT NULL,
    criado_em timestamp with time zone DEFAULT now() NOT NULL
);


--
-- Name: utilizadores_id_seq; Type: SEQUENCE; Schema: public; Owner: -
--

CREATE SEQUENCE public.utilizadores_id_seq
    START WITH 1
    INCREMENT BY 1
    NO MINVALUE
    NO MAXVALUE
    CACHE 1;


--
-- Name: utilizadores_id_seq; Type: SEQUENCE OWNED BY; Schema: public; Owner: -
--

ALTER SEQUENCE public.utilizadores_id_seq OWNED BY public.utilizadores.id;


--
-- Name: auditoria id; Type: DEFAULT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.auditoria ALTER COLUMN id SET DEFAULT nextval('public.auditoria_id_seq'::regclass);


--
-- Name: equipamentos id; Type: DEFAULT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.equipamentos ALTER COLUMN id SET DEFAULT nextval('public.equipamentos_id_seq'::regclass);


--
-- Name: horario_funcionamento id; Type: DEFAULT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.horario_funcionamento ALTER COLUMN id SET DEFAULT nextval('public.horario_funcionamento_id_seq'::regclass);


--
-- Name: indisponibilidades id; Type: DEFAULT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.indisponibilidades ALTER COLUMN id SET DEFAULT nextval('public.indisponibilidades_id_seq'::regclass);


--
-- Name: problemas id; Type: DEFAULT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.problemas ALTER COLUMN id SET DEFAULT nextval('public.problemas_id_seq'::regclass);


--
-- Name: reatribuicoes id; Type: DEFAULT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.reatribuicoes ALTER COLUMN id SET DEFAULT nextval('public.reatribuicoes_id_seq'::regclass);


--
-- Name: recomendacoes_log id; Type: DEFAULT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.recomendacoes_log ALTER COLUMN id SET DEFAULT nextval('public.recomendacoes_log_id_seq'::regclass);


--
-- Name: recursos id; Type: DEFAULT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.recursos ALTER COLUMN id SET DEFAULT nextval('public.recursos_id_seq'::regclass);


--
-- Name: reservas id; Type: DEFAULT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.reservas ALTER COLUMN id SET DEFAULT nextval('public.reservas_id_seq'::regclass);


--
-- Name: tipos_recurso id; Type: DEFAULT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.tipos_recurso ALTER COLUMN id SET DEFAULT nextval('public.tipos_recurso_id_seq'::regclass);


--
-- Name: utilizadores id; Type: DEFAULT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.utilizadores ALTER COLUMN id SET DEFAULT nextval('public.utilizadores_id_seq'::regclass);


--
-- Data for Name: auditoria; Type: TABLE DATA; Schema: public; Owner: -
--

COPY public.auditoria (id, criado_em, utilizador_id, email, acao, detalhe, ip) FROM stdin;
\.


--
-- Data for Name: equipamentos; Type: TABLE DATA; Schema: public; Owner: -
--

COPY public.equipamentos (id, nome) FROM stdin;
1	projetor
2	quadro
3	videoconferência
4	computadores
\.


--
-- Data for Name: horario_funcionamento; Type: TABLE DATA; Schema: public; Owner: -
--

COPY public.horario_funcionamento (id, recurso_id, dia_semana, abertura, fecho) FROM stdin;
1	1	1	08:00:00	20:00:00
2	1	2	08:00:00	20:00:00
3	1	3	08:00:00	20:00:00
4	1	4	08:00:00	20:00:00
5	1	5	08:00:00	20:00:00
6	2	1	08:00:00	20:00:00
7	2	2	08:00:00	20:00:00
8	2	3	08:00:00	20:00:00
9	2	4	08:00:00	20:00:00
10	2	5	08:00:00	20:00:00
11	3	1	09:00:00	18:00:00
12	3	2	09:00:00	18:00:00
13	3	3	09:00:00	18:00:00
14	3	4	09:00:00	18:00:00
15	3	5	09:00:00	18:00:00
16	4	1	08:00:00	22:00:00
17	4	2	08:00:00	22:00:00
18	4	3	08:00:00	22:00:00
19	4	4	08:00:00	22:00:00
20	4	5	08:00:00	22:00:00
21	5	1	08:00:00	20:00:00
22	5	2	08:00:00	20:00:00
23	5	3	08:00:00	20:00:00
24	5	4	08:00:00	20:00:00
25	5	5	08:00:00	20:00:00
26	6	1	08:00:00	20:00:00
27	6	2	08:00:00	20:00:00
28	6	3	08:00:00	20:00:00
29	6	4	08:00:00	20:00:00
30	6	5	08:00:00	20:00:00
31	7	1	08:00:00	20:00:00
32	7	2	08:00:00	20:00:00
33	7	3	08:00:00	20:00:00
34	7	4	08:00:00	20:00:00
35	7	5	08:00:00	20:00:00
36	8	1	08:00:00	20:00:00
37	8	2	08:00:00	20:00:00
38	8	3	08:00:00	20:00:00
39	8	4	08:00:00	20:00:00
40	8	5	08:00:00	20:00:00
\.


--
-- Data for Name: indisponibilidades; Type: TABLE DATA; Schema: public; Owner: -
--

COPY public.indisponibilidades (id, recurso_id, periodo, motivo, criado_por, criado_em) FROM stdin;
\.


--
-- Data for Name: preferencias_utilizador; Type: TABLE DATA; Schema: public; Owner: -
--

COPY public.preferencias_utilizador (utilizador_id, local_preferido, hora_preferida_ini, hora_preferida_fim) FROM stdin;
\.


--
-- Data for Name: problemas; Type: TABLE DATA; Schema: public; Owner: -
--

COPY public.problemas (id, utilizador_id, recurso_id, categoria, descricao, estado, criado_em, resolvido_em) FROM stdin;
\.


--
-- Data for Name: reatribuicoes; Type: TABLE DATA; Schema: public; Owner: -
--

COPY public.reatribuicoes (id, reserva_antiga_id, reserva_nova_id, indisponibilidade_id, feita_por, criado_em) FROM stdin;
\.


--
-- Data for Name: recomendacoes_log; Type: TABLE DATA; Schema: public; Owner: -
--

COPY public.recomendacoes_log (id, utilizador_id, metodo, pedido, n_opcoes, tempo_resposta_ms, reserva_id, criado_em) FROM stdin;
\.


--
-- Data for Name: recurso_equipamento; Type: TABLE DATA; Schema: public; Owner: -
--

COPY public.recurso_equipamento (recurso_id, equipamento_id) FROM stdin;
1	1
1	2
2	1
3	2
4	1
4	3
\.


--
-- Data for Name: recursos; Type: TABLE DATA; Schema: public; Owner: -
--

COPY public.recursos (id, tipo_id, nome, localizacao, capacidade, ativo, criado_em) FROM stdin;
1	1	Sala 1.01	A	20	t	2026-12-20 22:10:08.459705+00
2	1	Sala 1.02	A	30	t	2026-12-20 22:10:08.459705+00
3	1	Sala 2.05	B	15	t	2026-12-20 22:10:08.459705+00
4	1	Sala 0.10	Biblioteca	10	t	2026-12-20 22:10:08.459705+00
5	2	Cabo HDMI 1	Receção	1	t	2026-12-20 22:10:08.459705+00
6	2	Cabo HDMI 2	Receção	1	t	2026-12-20 22:10:08.459705+00
7	2	Projetor portátil	Receção	1	t	2026-12-20 22:10:08.459705+00
8	2	Portátil de empréstimo	Receção	1	t	2026-12-20 22:10:08.459705+00
\.


--
-- Data for Name: reserva_equipamento; Type: TABLE DATA; Schema: public; Owner: -
--

COPY public.reserva_equipamento (reserva_id, equipamento_id) FROM stdin;
\.


--
-- Data for Name: reservas; Type: TABLE DATA; Schema: public; Owner: -
--

COPY public.reservas (id, utilizador_id, recurso_id, periodo, n_pessoas, estado, origem, criado_em, cancelado_em, chave_idempotencia) FROM stdin;
\.


--
-- Data for Name: tipos_recurso; Type: TABLE DATA; Schema: public; Owner: -
--

COPY public.tipos_recurso (id, nome) FROM stdin;
1	sala
2	equipamento
3	lugar de estudo
\.


--
-- Data for Name: utilizadores; Type: TABLE DATA; Schema: public; Owner: -
--

COPY public.utilizadores (id, nome, email, password_hash, perfil, ativo, criado_em) FROM stdin;
1	Ana Estudante	ana@bookit.pt	$argon2id$v=19$m=65536,t=3,p=4$zHxTH/ysv7fHyaZKwHG7aA$9pcxZ/LA8HPcnwAHOuNDPSUS39mSeG/0YY23qU+cYEI	utilizador	t	2026-12-20 22:10:08.459705+00
2	Gil Gestor	gestor@bookit.pt	$argon2id$v=19$m=65536,t=3,p=4$DQW1xoGs33OzGmonj3dfFQ$XBpmyxL1KK9/xqbBd80T0E+8Y8iWZ+0tyS58pLGwBr0	gestor	t	2026-12-20 22:10:08.459705+00
3	Alice Admin	admin@bookit.pt	$argon2id$v=19$m=65536,t=3,p=4$pj9QhvyKd6SdSorFRrVUmw$W/qhgGN02T1K5X5UUScXp1A51QVaomK0PBMSTrmaGIw	administrador	t	2026-12-20 22:10:08.459705+00
\.


--
-- Name: auditoria_id_seq; Type: SEQUENCE SET; Schema: public; Owner: -
--

SELECT pg_catalog.setval('public.auditoria_id_seq', 1, false);


--
-- Name: equipamentos_id_seq; Type: SEQUENCE SET; Schema: public; Owner: -
--

SELECT pg_catalog.setval('public.equipamentos_id_seq', 4, true);


--
-- Name: horario_funcionamento_id_seq; Type: SEQUENCE SET; Schema: public; Owner: -
--

SELECT pg_catalog.setval('public.horario_funcionamento_id_seq', 40, true);


--
-- Name: indisponibilidades_id_seq; Type: SEQUENCE SET; Schema: public; Owner: -
--

SELECT pg_catalog.setval('public.indisponibilidades_id_seq', 1, false);


--
-- Name: problemas_id_seq; Type: SEQUENCE SET; Schema: public; Owner: -
--

SELECT pg_catalog.setval('public.problemas_id_seq', 1, false);


--
-- Name: reatribuicoes_id_seq; Type: SEQUENCE SET; Schema: public; Owner: -
--

SELECT pg_catalog.setval('public.reatribuicoes_id_seq', 1, false);


--
-- Name: recomendacoes_log_id_seq; Type: SEQUENCE SET; Schema: public; Owner: -
--

SELECT pg_catalog.setval('public.recomendacoes_log_id_seq', 1, false);


--
-- Name: recursos_id_seq; Type: SEQUENCE SET; Schema: public; Owner: -
--

SELECT pg_catalog.setval('public.recursos_id_seq', 8, true);


--
-- Name: reservas_id_seq; Type: SEQUENCE SET; Schema: public; Owner: -
--

SELECT pg_catalog.setval('public.reservas_id_seq', 1, false);


--
-- Name: tipos_recurso_id_seq; Type: SEQUENCE SET; Schema: public; Owner: -
--

SELECT pg_catalog.setval('public.tipos_recurso_id_seq', 3, true);


--
-- Name: utilizadores_id_seq; Type: SEQUENCE SET; Schema: public; Owner: -
--

SELECT pg_catalog.setval('public.utilizadores_id_seq', 3, true);


--
-- Name: auditoria auditoria_pkey; Type: CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.auditoria
    ADD CONSTRAINT auditoria_pkey PRIMARY KEY (id);


--
-- Name: equipamentos equipamentos_nome_key; Type: CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.equipamentos
    ADD CONSTRAINT equipamentos_nome_key UNIQUE (nome);


--
-- Name: equipamentos equipamentos_pkey; Type: CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.equipamentos
    ADD CONSTRAINT equipamentos_pkey PRIMARY KEY (id);


--
-- Name: horario_funcionamento horario_funcionamento_pkey; Type: CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.horario_funcionamento
    ADD CONSTRAINT horario_funcionamento_pkey PRIMARY KEY (id);


--
-- Name: horario_funcionamento horario_funcionamento_recurso_id_dia_semana_key; Type: CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.horario_funcionamento
    ADD CONSTRAINT horario_funcionamento_recurso_id_dia_semana_key UNIQUE (recurso_id, dia_semana);


--
-- Name: indisponibilidades indisponibilidades_pkey; Type: CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.indisponibilidades
    ADD CONSTRAINT indisponibilidades_pkey PRIMARY KEY (id);


--
-- Name: preferencias_utilizador preferencias_utilizador_pkey; Type: CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.preferencias_utilizador
    ADD CONSTRAINT preferencias_utilizador_pkey PRIMARY KEY (utilizador_id);


--
-- Name: problemas problemas_pkey; Type: CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.problemas
    ADD CONSTRAINT problemas_pkey PRIMARY KEY (id);


--
-- Name: reatribuicoes reatribuicoes_pkey; Type: CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.reatribuicoes
    ADD CONSTRAINT reatribuicoes_pkey PRIMARY KEY (id);


--
-- Name: recomendacoes_log recomendacoes_log_pkey; Type: CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.recomendacoes_log
    ADD CONSTRAINT recomendacoes_log_pkey PRIMARY KEY (id);


--
-- Name: recurso_equipamento recurso_equipamento_pkey; Type: CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.recurso_equipamento
    ADD CONSTRAINT recurso_equipamento_pkey PRIMARY KEY (recurso_id, equipamento_id);


--
-- Name: recursos recursos_nome_key; Type: CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.recursos
    ADD CONSTRAINT recursos_nome_key UNIQUE (nome);


--
-- Name: recursos recursos_pkey; Type: CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.recursos
    ADD CONSTRAINT recursos_pkey PRIMARY KEY (id);


--
-- Name: reserva_equipamento reserva_equipamento_pkey; Type: CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.reserva_equipamento
    ADD CONSTRAINT reserva_equipamento_pkey PRIMARY KEY (reserva_id, equipamento_id);


--
-- Name: reservas reservas_chave_idempotencia_key; Type: CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.reservas
    ADD CONSTRAINT reservas_chave_idempotencia_key UNIQUE (chave_idempotencia);


--
-- Name: reservas reservas_pkey; Type: CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.reservas
    ADD CONSTRAINT reservas_pkey PRIMARY KEY (id);


--
-- Name: reservas reservas_sem_sobreposicao; Type: CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.reservas
    ADD CONSTRAINT reservas_sem_sobreposicao EXCLUDE USING gist (recurso_id WITH =, periodo WITH &&) WHERE ((estado = 'confirmada'::public.estado_reserva));


--
-- Name: tipos_recurso tipos_recurso_nome_key; Type: CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.tipos_recurso
    ADD CONSTRAINT tipos_recurso_nome_key UNIQUE (nome);


--
-- Name: tipos_recurso tipos_recurso_pkey; Type: CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.tipos_recurso
    ADD CONSTRAINT tipos_recurso_pkey PRIMARY KEY (id);


--
-- Name: utilizadores utilizadores_email_key; Type: CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.utilizadores
    ADD CONSTRAINT utilizadores_email_key UNIQUE (email);


--
-- Name: utilizadores utilizadores_pkey; Type: CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.utilizadores
    ADD CONSTRAINT utilizadores_pkey PRIMARY KEY (id);


--
-- Name: idx_indisp_recurso; Type: INDEX; Schema: public; Owner: -
--

CREATE INDEX idx_indisp_recurso ON public.indisponibilidades USING gist (recurso_id, periodo);


--
-- Name: idx_reco_log_criado; Type: INDEX; Schema: public; Owner: -
--

CREATE INDEX idx_reco_log_criado ON public.recomendacoes_log USING btree (criado_em);


--
-- Name: idx_recursos_tipo; Type: INDEX; Schema: public; Owner: -
--

CREATE INDEX idx_recursos_tipo ON public.recursos USING btree (tipo_id) WHERE ativo;


--
-- Name: idx_reservas_recurso; Type: INDEX; Schema: public; Owner: -
--

CREATE INDEX idx_reservas_recurso ON public.reservas USING gist (recurso_id, periodo);


--
-- Name: idx_reservas_utilizador; Type: INDEX; Schema: public; Owner: -
--

CREATE INDEX idx_reservas_utilizador ON public.reservas USING btree (utilizador_id, estado);


--
-- Name: reservas trg_validar_reserva; Type: TRIGGER; Schema: public; Owner: -
--

CREATE TRIGGER trg_validar_reserva BEFORE INSERT OR UPDATE OF recurso_id, periodo, n_pessoas, estado ON public.reservas FOR EACH ROW EXECUTE FUNCTION public.fn_validar_reserva();


--
-- Name: auditoria auditoria_utilizador_id_fkey; Type: FK CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.auditoria
    ADD CONSTRAINT auditoria_utilizador_id_fkey FOREIGN KEY (utilizador_id) REFERENCES public.utilizadores(id) ON DELETE SET NULL;


--
-- Name: horario_funcionamento horario_funcionamento_recurso_id_fkey; Type: FK CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.horario_funcionamento
    ADD CONSTRAINT horario_funcionamento_recurso_id_fkey FOREIGN KEY (recurso_id) REFERENCES public.recursos(id) ON DELETE CASCADE;


--
-- Name: indisponibilidades indisponibilidades_criado_por_fkey; Type: FK CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.indisponibilidades
    ADD CONSTRAINT indisponibilidades_criado_por_fkey FOREIGN KEY (criado_por) REFERENCES public.utilizadores(id);


--
-- Name: indisponibilidades indisponibilidades_recurso_id_fkey; Type: FK CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.indisponibilidades
    ADD CONSTRAINT indisponibilidades_recurso_id_fkey FOREIGN KEY (recurso_id) REFERENCES public.recursos(id) ON DELETE CASCADE;


--
-- Name: preferencias_utilizador preferencias_utilizador_utilizador_id_fkey; Type: FK CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.preferencias_utilizador
    ADD CONSTRAINT preferencias_utilizador_utilizador_id_fkey FOREIGN KEY (utilizador_id) REFERENCES public.utilizadores(id) ON DELETE CASCADE;


--
-- Name: problemas problemas_recurso_id_fkey; Type: FK CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.problemas
    ADD CONSTRAINT problemas_recurso_id_fkey FOREIGN KEY (recurso_id) REFERENCES public.recursos(id);


--
-- Name: problemas problemas_utilizador_id_fkey; Type: FK CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.problemas
    ADD CONSTRAINT problemas_utilizador_id_fkey FOREIGN KEY (utilizador_id) REFERENCES public.utilizadores(id);


--
-- Name: reatribuicoes reatribuicoes_feita_por_fkey; Type: FK CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.reatribuicoes
    ADD CONSTRAINT reatribuicoes_feita_por_fkey FOREIGN KEY (feita_por) REFERENCES public.utilizadores(id);


--
-- Name: reatribuicoes reatribuicoes_indisponibilidade_id_fkey; Type: FK CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.reatribuicoes
    ADD CONSTRAINT reatribuicoes_indisponibilidade_id_fkey FOREIGN KEY (indisponibilidade_id) REFERENCES public.indisponibilidades(id);


--
-- Name: reatribuicoes reatribuicoes_reserva_antiga_id_fkey; Type: FK CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.reatribuicoes
    ADD CONSTRAINT reatribuicoes_reserva_antiga_id_fkey FOREIGN KEY (reserva_antiga_id) REFERENCES public.reservas(id);


--
-- Name: reatribuicoes reatribuicoes_reserva_nova_id_fkey; Type: FK CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.reatribuicoes
    ADD CONSTRAINT reatribuicoes_reserva_nova_id_fkey FOREIGN KEY (reserva_nova_id) REFERENCES public.reservas(id);


--
-- Name: recomendacoes_log recomendacoes_log_reserva_id_fkey; Type: FK CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.recomendacoes_log
    ADD CONSTRAINT recomendacoes_log_reserva_id_fkey FOREIGN KEY (reserva_id) REFERENCES public.reservas(id);


--
-- Name: recomendacoes_log recomendacoes_log_utilizador_id_fkey; Type: FK CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.recomendacoes_log
    ADD CONSTRAINT recomendacoes_log_utilizador_id_fkey FOREIGN KEY (utilizador_id) REFERENCES public.utilizadores(id);


--
-- Name: recurso_equipamento recurso_equipamento_equipamento_id_fkey; Type: FK CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.recurso_equipamento
    ADD CONSTRAINT recurso_equipamento_equipamento_id_fkey FOREIGN KEY (equipamento_id) REFERENCES public.equipamentos(id) ON DELETE CASCADE;


--
-- Name: recurso_equipamento recurso_equipamento_recurso_id_fkey; Type: FK CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.recurso_equipamento
    ADD CONSTRAINT recurso_equipamento_recurso_id_fkey FOREIGN KEY (recurso_id) REFERENCES public.recursos(id) ON DELETE CASCADE;


--
-- Name: recursos recursos_tipo_id_fkey; Type: FK CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.recursos
    ADD CONSTRAINT recursos_tipo_id_fkey FOREIGN KEY (tipo_id) REFERENCES public.tipos_recurso(id);


--
-- Name: reserva_equipamento reserva_equipamento_equipamento_id_fkey; Type: FK CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.reserva_equipamento
    ADD CONSTRAINT reserva_equipamento_equipamento_id_fkey FOREIGN KEY (equipamento_id) REFERENCES public.equipamentos(id);


--
-- Name: reserva_equipamento reserva_equipamento_reserva_id_fkey; Type: FK CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.reserva_equipamento
    ADD CONSTRAINT reserva_equipamento_reserva_id_fkey FOREIGN KEY (reserva_id) REFERENCES public.reservas(id) ON DELETE CASCADE;


--
-- Name: reservas reservas_recurso_id_fkey; Type: FK CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.reservas
    ADD CONSTRAINT reservas_recurso_id_fkey FOREIGN KEY (recurso_id) REFERENCES public.recursos(id);


--
-- Name: reservas reservas_utilizador_id_fkey; Type: FK CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.reservas
    ADD CONSTRAINT reservas_utilizador_id_fkey FOREIGN KEY (utilizador_id) REFERENCES public.utilizadores(id);


--
-- PostgreSQL database dump complete
--


