# Машина генерации

Сайт работает на одной машине, кадры рисует другая. Здесь то, что запускается на второй. Нужен только Python 3.9+.

## Запуск

1. Придумайте общий ключ, например командой `openssl rand -hex 32`.
2. Скопируйте папку `generator` на машину генерации и запустите:

   ```bash
   GENERATOR_KEY=ключ python3 server.py
   ```

3. На машине с сайтом создайте `.env` по образцу [`.env.example`](../.env.example) и перезапустите сайт:

   ```
   GENERATOR_URL=http://адрес-машины-генерации:8090
   GENERATOR_KEY=ключ
   ```

В `/superadmin` на странице «Обзор» появится состояние генератора.

Порт задаёт `PORT`, длину очереди `QUEUE`. Рисуется один кадр за раз, остальные ждут.

## Своя модель

Сейчас вместо нейросети заглушка: она возвращает цветной градиент. Замените `load()` и `render()` в [`model.py`](model.py), остальное трогать не нужно. Набросок для [diffusers](https://huggingface.co/docs/diffusers), он не проверен на вашей машине:

```python
import io
import torch
from diffusers import AutoPipelineForText2Image

NAME = "название модели"

def load():
    return AutoPipelineForText2Image.from_pretrained("путь/к-модели", torch_dtype=torch.bfloat16).to("cuda")

def render(model, prompt, width, height, seed):
    generator = torch.Generator("cuda").manual_seed(seed)
    image = model(prompt, width=width, height=height, generator=generator).images[0]
    out = io.BytesIO()
    image.save(out, "PNG")
    return out.getvalue()
```

## Протокол

Если генератор уже есть, достаточно, чтобы он отвечал на два запроса с заголовком `Authorization: Bearer ключ`:

- `GET /health` → `{"model": "название", "queue": 0}`
- `POST /generate` с `{"prompt": "…", "original": "…", "width": 1024, "height": 1024, "seed": 1}` → байты PNG, JPEG или WebP. `prompt` на английском, `original` — как написал человек. Занят: `503` и `Retry-After` в секундах.

## Безопасность

Откройте порт только для машины с сайтом. Обычный HTTP не шифрует ни ключ, ни запросы: если машины не в одной закрытой сети, соедините их через VPN или поставьте перед генератором HTTPS.
