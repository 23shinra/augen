"""Единственное место, куда подключается нейросеть.

Сейчас здесь заглушка: цветной градиент без видеокарты и без библиотек.
Чтобы поставить настоящую модель, замените load() и render().
Пример для diffusers есть в generator/README.md.
"""
import colorsys
import random
import struct
import zlib

NAME = "stub"


def load():
    """Вызывается один раз при запуске. Возвращённое значение придёт в render() первым аргументом."""
    return None


def render(model, prompt, width, height, seed):
    """Возвращает картинку: байты PNG, JPEG или WebP. Одновременно выполняется только один вызов."""
    pick = random.Random(f"{prompt}|{seed}")
    hue = pick.random()
    top = colorsys.hls_to_rgb(hue, 0.72, 0.45)
    bottom = colorsys.hls_to_rgb((hue + 0.12) % 1, 0.16, 0.4)
    rows = bytearray()
    for y in range(height):
        part = y / max(1, height - 1)
        color = bytes(round(255 * (a + (b - a) * part)) for a, b in zip(top, bottom))
        rows += b"\0" + color * width
    return _png(width, height, bytes(rows))


def _png(width, height, rows):
    def chunk(kind, data):
        return struct.pack(">I", len(data)) + kind + data + struct.pack(">I", zlib.crc32(kind + data))

    head = struct.pack(">IIBBBBB", width, height, 8, 2, 0, 0, 0)
    return b"\x89PNG\r\n\x1a\n" + chunk(b"IHDR", head) + chunk(b"IDAT", zlib.compress(rows, 6)) + chunk(b"IEND", b"")
