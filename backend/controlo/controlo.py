"""Contentor «controlo» do BookIT.

Deixa a API ver o estado dos contentores e pará-los, arrancá-los ou reiniciá-los
(é o que a página «Estado do sistema» usa).

Como funciona
  - Fala com o Docker pelo ficheiro /var/run/docker.sock.
  - Só mexe nos serviços da lista SERVICOS (nunca no nginx nem em si próprio).
  - Não tem porta aberta para fora: só a API lhe fala, dentro da rede do Docker,
    e tem de mandar o segredo CONTROLO_TOKEN.
  - Só usa a biblioteca padrão do Python, não precisa de instalar nada.

Pedidos que aceita
  GET  /estado                        -> estado de cada serviço
  GET  /logs/<servico>?linhas=30      -> últimas linhas do registo
  POST /acao/<servico>/<acao>         -> acao = parar | arrancar | reiniciar
"""
import hmac
import http.client
import json
import os
import socket
import sys
from http.server import BaseHTTPRequestHandler, ThreadingHTTPServer
from urllib.parse import parse_qs, quote, urlparse

SOCKET_DOCKER = os.environ.get("DOCKER_SOCKET", "/var/run/docker.sock")
PROJETO = os.environ.get("COMPOSE_PROJECT", "bookit-db")
TOKEN = os.environ.get("CONTROLO_TOKEN", "")
PORTA = int(os.environ.get("CONTROLO_PORTA", "8081"))

# Lista de serviços que se podem ver e controlar. O que não estiver aqui é recusado.
SERVICOS = ["frontend-1", "frontend-2", "api-1", "api-2", "ia-1", "ia-2", "db", "db-replica", "redis"]

# nome em português -> ação do Docker
ACOES = {"parar": "stop", "arrancar": "start", "reiniciar": "restart"}


# ---------- Conversa com o Docker ----------
class LigacaoDocker(http.client.HTTPConnection):
    """Ligação HTTP feita pelo ficheiro docker.sock em vez de por rede."""

    def __init__(self):
        super().__init__("docker", timeout=60)

    def connect(self):
        self.sock = socket.socket(socket.AF_UNIX, socket.SOCK_STREAM)
        self.sock.settimeout(self.timeout)
        self.sock.connect(SOCKET_DOCKER)


def docker(metodo, caminho):
    ligacao = LigacaoDocker()
    try:
        ligacao.request(metodo, caminho)
        resposta = ligacao.getresponse()
        return resposta.status, resposta.read()
    finally:
        ligacao.close()


def encontrar(servico):
    """Devolve o contentor do serviço (ou None se não existir)."""
    filtros = json.dumps({"label": [
        f"com.docker.compose.project={PROJETO}",
        f"com.docker.compose.service={servico}",
    ]})
    codigo, corpo = docker("GET", "/containers/json?all=1&filters=" + quote(filtros))
    if codigo != 200:
        raise RuntimeError(f"Docker respondeu {codigo}")
    contentores = json.loads(corpo)
    return contentores[0] if contentores else None


def descrever(servico, contentor):
    if contentor is None:
        return {"servico": servico, "estado": "inexistente", "saude": None, "detalhe": ""}
    detalhe = contentor.get("Status", "")
    if "(unhealthy)" in detalhe:
        saude = "unhealthy"
    elif "(healthy)" in detalhe:
        saude = "healthy"
    elif "starting" in detalhe:
        saude = "starting"
    else:
        saude = None
    return {
        "servico": servico,
        "estado": contentor.get("State", "desconhecido"),  # running, exited, restarting...
        "saude": saude,
        "detalhe": detalhe,
    }


def estado_de_todos():
    return [descrever(s, encontrar(s)) for s in SERVICOS]


def ler_logs(contentor_id, linhas):
    codigo, corpo = docker(
        "GET", f"/containers/{contentor_id}/logs?stdout=1&stderr=1&tail={linhas}")
    if codigo != 200:
        raise RuntimeError(f"Docker respondeu {codigo}")
    # O Docker manda cada linha com um cabeçalho de 8 bytes (tipo + tamanho).
    texto, i = [], 0
    while i + 8 <= len(corpo) and corpo[i] in (0, 1, 2) and corpo[i + 1:i + 4] == b"\x00\x00\x00":
        tamanho = int.from_bytes(corpo[i + 4:i + 8], "big")
        texto.append(corpo[i + 8:i + 8 + tamanho].decode("utf-8", "replace"))
        i += 8 + tamanho
    bruto = "".join(texto) if texto else corpo.decode("utf-8", "replace")
    return [l for l in bruto.splitlines() if l.strip()]


# ---------- Servidor ----------
class Pedido(BaseHTTPRequestHandler):
    server_version = "controlo"

    def responder(self, codigo, dados):
        corpo = json.dumps(dados).encode()
        self.send_response(codigo)
        self.send_header("Content-Type", "application/json")
        self.send_header("Content-Length", str(len(corpo)))
        self.end_headers()
        self.wfile.write(corpo)

    def autorizado(self):
        enviado = self.headers.get("X-Controlo-Token", "")
        return hmac.compare_digest(enviado.encode(), TOKEN.encode())

    def tratar(self, metodo):
        if not self.autorizado():
            return self.responder(401, {"erro": "Não autorizado"})
        url = urlparse(self.path)
        partes = [p for p in url.path.split("/") if p]
        try:
            if metodo == "GET" and partes == ["estado"]:
                return self.responder(200, {"servicos": estado_de_todos()})

            if metodo == "GET" and len(partes) == 2 and partes[0] == "logs":
                servico = partes[1]
                if servico not in SERVICOS:
                    return self.responder(404, {"erro": "Serviço desconhecido"})
                contentor = encontrar(servico)
                if contentor is None:
                    return self.responder(404, {"erro": "Contentor não existe"})
                try:
                    n = int(parse_qs(url.query).get("linhas", ["30"])[0])
                except ValueError:
                    n = 30
                n = max(1, min(n, 200))
                return self.responder(200, {"servico": servico, "linhas": ler_logs(contentor["Id"], n)})

            if metodo == "POST" and len(partes) == 3 and partes[0] == "acao":
                servico, acao = partes[1], partes[2]
                if servico not in SERVICOS:
                    return self.responder(404, {"erro": "Serviço desconhecido"})
                if acao not in ACOES:
                    return self.responder(400, {"erro": "Ação inválida"})
                contentor = encontrar(servico)
                if contentor is None:
                    return self.responder(404, {"erro": "Contentor não existe"})
                codigo, _ = docker("POST", f"/containers/{contentor['Id']}/{ACOES[acao]}")
                if codigo not in (204, 304):  # 304 = já estava nesse estado
                    return self.responder(502, {"erro": f"Docker respondeu {codigo}"})
                return self.responder(200, descrever(servico, encontrar(servico)))

            return self.responder(404, {"erro": "Não encontrado"})
        except (OSError, RuntimeError) as erro:
            return self.responder(502, {"erro": f"Não consegui falar com o Docker: {erro}"})

    def do_GET(self):
        self.tratar("GET")

    def do_POST(self):
        self.tratar("POST")

    def log_message(self, formato, *args):
        sys.stderr.write("[controlo] " + (formato % args) + "\n")


if __name__ == "__main__":
    if not TOKEN:
        sys.exit("CONTROLO_TOKEN não está definido. Recuso arrancar sem segredo.")
    print(f"[controlo] à escuta na porta {PORTA}, projeto '{PROJETO}'", flush=True)
    ThreadingHTTPServer(("0.0.0.0", PORTA), Pedido).serve_forever()