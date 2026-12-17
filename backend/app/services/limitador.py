"""Limite de tentativas de login, partilhado pelas duas APIs através do Redis.

Porque precisa do Redis: as APIs são stateless e correm em duas instâncias. Se
cada uma contasse as falhas na sua própria memória, um atacante teria o dobro das
tentativas (5 numa API + 5 na outra). Com o Redis, a conta é uma só, para as duas.

Se o Redis não estiver disponível, o login continua a funcionar — apenas sem
limite (fail-open). Preferimos disponibilidade a bloquear todos os logins por
causa da cache: a verificação da password continua a proteger a conta.
"""
import redis

from app.config import REDIS_URL

LIMITE = 5   # tentativas erradas permitidas...
JANELA = 60  # ...dentro desta janela, em segundos

# Cliente criado à primeira utilização, para a app arrancar mesmo sem Redis.
_cliente = None


def _ligacao():
    global _cliente
    if _cliente is None and REDIS_URL:
        _cliente = redis.from_url(REDIS_URL, socket_connect_timeout=0.2,
                                  socket_timeout=0.2, decode_responses=True)
    return _cliente


def _chave(email):
    return f"login:falhas:{email}"


def bloqueado(email):
    """True se o email já gastou as tentativas na janela atual."""
    cliente = _ligacao()
    if cliente is None:
        return False
    try:
        return int(cliente.get(_chave(email)) or 0) >= LIMITE
    except redis.RedisError:
        return False


def registar_falha(email):
    """Conta mais uma falha; na primeira, abre a janela de JANELA segundos."""
    cliente = _ligacao()
    if cliente is None:
        return
    try:
        chave = _chave(email)
        falhas = cliente.incr(chave)
        if falhas == 1:
            cliente.expire(chave, JANELA)
    except redis.RedisError:
        pass


def limpar(email):
    """Zera o contador: chamado depois de um login bem-sucedido."""
    cliente = _ligacao()
    if cliente is None:
        return
    try:
        cliente.delete(_chave(email))
    except redis.RedisError:
        pass
