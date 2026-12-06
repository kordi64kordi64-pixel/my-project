"""Download the official MediaPipe Hand Landmarker task bundle.

Run: python -m app.download_model
"""
from __future__ import annotations

import os
from urllib.request import Request, urlopen
from .config import MODEL_DIR, MODEL_PATH, MODEL_URL


def ensure_model() -> str:
    MODEL_DIR.mkdir(parents=True, exist_ok=True)
    if MODEL_PATH.exists() and MODEL_PATH.stat().st_size > 100_000:
        return str(MODEL_PATH)

    temporary = MODEL_PATH.with_suffix('.download')
    try:
        req = Request(MODEL_URL, headers={'User-Agent': 'AirStrings/1.0'})
        with urlopen(req, timeout=90) as response, open(temporary, 'wb') as output:
            total = 0
            while True:
                chunk = response.read(256 * 1024)
                if not chunk:
                    break
                total += len(chunk)
                if total > 80 * 1024 * 1024:
                    raise ValueError('Unexpectedly large model file')
                output.write(chunk)
        if total < 100_000:
            raise ValueError('Model download incomplete')
        os.replace(temporary, MODEL_PATH)
    except Exception:
        temporary.unlink(missing_ok=True)
        raise
    return str(MODEL_PATH)


if __name__ == '__main__':
    print('Downloading official MediaPipe hand model if needed...')
    print(ensure_model())
    print('Model is ready.')
