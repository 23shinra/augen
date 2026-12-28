"""Приёмник для машины генерации. Python 3.9+, без зависимостей.

GENERATOR_KEY=длинный-ключ python3 server.py
"""
import hmac
import json
import os
import select
import socket
import sys
import threading
import time
from http.server import BaseHTTPRequestHandler, ThreadingHTTPServer

import model

KEY = os.environ.get("GENERATOR_KEY", "")
HOST = os.environ.get("HOST", "0.0.0.0")
PORT = int(os.environ.get("PORT", "8090"))
# Сколько запросов держать вместе с тем, что рисуется сейчас. Остальным ответ «занято»
QUEUE = int(os.environ.get("QUEUE", "8"))
MAX_BODY = 64 * 1024
KINDS = {b"\x89PNG": "image/png", b"\xff\xd8\xff": "image/jpeg", b"RIFF": "image/webp"}

places = threading.Semaphore(QUEUE)
turn = threading.Lock()
count_lock = threading.Lock()
waiting = 0
loaded = None


def add(value):
    global waiting
    with count_lock:
        waiting += value


class Handler(BaseHTTPRequestHandler):
    server_version = "AugenGenerator"
    sys_version = ""
    timeout = 30

    def reply(self, status, body, kind="application/json", **headers):
        data = body if isinstance(body, bytes) else json.dumps(body).encode()
        try:
            self.send_response(status)
            self.send_header("Content-Type", kind)
            self.send_header("Content-Length", str(len(data)))
            for name, value in headers.items():
                self.send_header(name.replace("_", "-"), value)
            self.end_headers()
            self.wfile.write(data)
        except OSError:
            pass  # сайт уже не ждёт

    def allowed(self):
        given = self.headers.get("Authorization", "").encode()
        if hmac.compare_digest(given, f"Bearer {KEY}".encode()):
            return True
        self.reply(401, {"error": "key"})
        return False

    def gone(self):
        """Сайт отключился, пока запрос стоял в очереди."""
        try:
            ready, _, _ = select.select([self.connection], [], [], 0)
            return bool(ready) and self.connection.recv(1, socket.MSG_PEEK) == b""
        except (OSError, ValueError):
            return True

    def do_GET(self):
        if not self.allowed():
            return
        if self.path != "/health":
            return self.reply(404, {"error": "missing"})
        self.reply(200, {"model": model.NAME, "queue": waiting})

    def do_POST(self):
        if not self.allowed():
            return
        if self.path != "/generate":
            return self.reply(404, {"error": "missing"})
        try:
            size = int(self.headers.get("Content-Length", "0"))
            if not 0 < size <= MAX_BODY:
                raise ValueError("size")
            body = json.loads(self.rfile.read(size))
            prompt = str(body["prompt"]).strip()[:2000]
            width, height, seed = int(body["width"]), int(body["height"]), int(body["seed"])
            if not prompt or not (256 <= width <= 2048 and 256 <= height <= 2048 and 0 <= seed < 2**31):
                raise ValueError("range")
        except (KeyError, TypeError, ValueError):
            return self.reply(400, {"error": "request"})

        if not places.acquire(blocking=False):
            return self.reply(503, {"error": "busy"}, Retry_After="5")
        add(1)
        try:
            with turn:
                if self.gone():
                    return
                started = time.monotonic()
                image = model.render(loaded, prompt, width, height, seed)
            kind = next((name for start, name in KINDS.items() if image.startswith(start)), None)
            if not kind:
                raise ValueError("model.render() вернул не PNG, JPEG или WebP")
            print(f"{width}x{height}, {time.monotonic() - started:.1f} с", flush=True)
            self.reply(200, image, kind)
        except Exception as error:  # сбой модели не должен ронять сервер
            print(f"Ошибка модели: {error!r}", file=sys.stderr, flush=True)
            self.reply(500, {"error": "model"})
        finally:
            add(-1)
            places.release()

    def log_message(self, *args):
        pass


if __name__ == "__main__":
    if len(KEY) < 16:
        sys.exit("Задайте GENERATOR_KEY не короче 16 знаков, такой же, как на машине с сайтом.")
    print(f"Загружаю модель: {model.NAME}", flush=True)
    loaded = model.load()
    print(f"Готов: http://{HOST}:{PORT}", flush=True)
    ThreadingHTTPServer((HOST, PORT), Handler).serve_forever()
