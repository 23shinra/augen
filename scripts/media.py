"""Готовит фотографии для сайта: WebP под разные экраны и крошечные заглушки.

Запуск из корня проекта, нужен Pillow:  python3 scripts/media.py
Исходники: public/media/*.jpg, gallery/ и pairs/. Результат: public/media/web/ и src/previews.ts
"""
import base64, io, json
from concurrent.futures import ThreadPoolExecutor
from pathlib import Path
from PIL import Image, ImageOps

SRC, OUT = Path("public/media"), Path("public/media/web")
# имя: (сторона, пиксели, качество). short — короткая сторона: фото часто обрезаны под блок других пропорций
SIZES = {"row": ("h", 560, 74), "row2": ("h", 760, 72), "m": ("short", 1080, 78), "l": ("short", 1800, 82)}


def one(path: Path):
    image = ImageOps.exif_transpose(Image.open(path)).convert("RGB")
    pair = path.parent.name == "pairs"
    for name, (side, size, quality) in SIZES.items():
        if pair and name.startswith("row"):
            continue
        scale = min(1, size / (image.height if side == "h" else min(image.size)))
        box = (round(image.width * scale), round(image.height * scale))
        # Небо первого экрана: при сильном сжатии на нём видны полосы
        quality = 90 if path.stem == "dune" and side == "short" else quality
        image.resize(box, Image.LANCZOS).save(OUT / f"{path.stem}-{name}.webp", quality=quality, method=6)
    tiny = image.copy()
    tiny.thumbnail((14, 14))
    data = io.BytesIO()
    tiny.save(data, "WEBP", quality=30)
    return path.stem, [image.width, image.height, "data:image/webp;base64," + base64.b64encode(data.getvalue()).decode()]


if __name__ == "__main__":
    OUT.mkdir(exist_ok=True)
    files = sorted(p for folder in (SRC, SRC / "gallery", SRC / "pairs") for p in folder.glob("*.jpg"))
    with ThreadPoolExecutor(4) as pool:
        previews = dict(pool.map(one, files))
    body = json.dumps(previews, indent=2, ensure_ascii=False)
    Path("src/previews.ts").write_text(
        "/* Собрано scripts/media.py: ширина и высота исходника и фото 14 px, видное, пока грузится настоящее. */\n"
        f"export const previews: Record<string, [number, number, string]> = {body};\n"
    )
