"""FastAPI entry point: python -m uvicorn app.main:app --host 127.0.0.1 --port 8000"""
from __future__ import annotations

import asyncio
import logging
from importlib.util import find_spec
from pathlib import Path
from urllib.parse import urlsplit

from fastapi import FastAPI, WebSocket, WebSocketDisconnect, status
from fastapi.responses import FileResponse
from fastapi.staticfiles import StaticFiles

from .config import MAX_FRAME_BYTES, MODEL_PATH, STATIC_DIR
from .hand_tracker import BadFrame, HandTracker

log = logging.getLogger('airstrings')
app = FastAPI(title='AirStrings', version='1.1.0', docs_url='/docs')
app.mount('/static', StaticFiles(directory=STATIC_DIR), name='static')


@app.get('/')
async def index():
    return FileResponse(STATIC_DIR / 'index.html')


@app.get('/camera-test')
async def camera_test():
    return FileResponse(STATIC_DIR / 'camera-test.html')


@app.get('/api/health')
async def health():
    available = MODEL_PATH.is_file() and MODEL_PATH.stat().st_size > 100_000
    return {'status': 'ok', 'model_ready': available,
            'tracker_dependencies_ready': find_spec('mediapipe') is not None,
            'service': 'AirStrings',
            'details': 'No frames are persisted. Local-only by default.'}


def _valid_origin(websocket: WebSocket) -> bool:
    origin = websocket.headers.get('origin')
    if not origin:
        return False
    try:
        host = urlsplit(origin).hostname
        port = urlsplit(origin).port
        # The launcher binds to 127.0.0.1:8000. Keep websocket private to this UI.
        return host in {'localhost', '127.0.0.1'} and port == 8000
    except ValueError:
        return False


@app.websocket('/ws/hands')
async def websocket_hands(ws: WebSocket):
    if not _valid_origin(ws):
        await ws.close(code=status.WS_1008_POLICY_VIOLATION)
        return
    await ws.accept()
    if not MODEL_PATH.is_file():
        await ws.send_json({'type': 'error', 'message':
                            'مدل تشخیص دست پیدا نشد. python -m app.download_model را اجرا کنید.'})
        await ws.close(code=1011)
        return

    tracker = None
    try:
        tracker = await asyncio.to_thread(HandTracker)
        await ws.send_json({'type': 'ready'})
        while True:
            frame = await ws.receive_bytes()
            if len(frame) > MAX_FRAME_BYTES:
                await ws.send_json({'type': 'error', 'message': 'حجم فریم بیش از حد مجاز است.'})
                continue
            if not frame.startswith(b'\xff\xd8'):
                await ws.send_json({'type': 'error', 'message': 'فریم باید JPEG باشد.'})
                continue
            try:
                result = await asyncio.to_thread(tracker.process, frame)
            except BadFrame as exc:
                await ws.send_json({'type': 'error', 'message': str(exc)})
                continue
            await ws.send_json(result)
    except WebSocketDisconnect:
        pass
    except Exception as exc:
        log.exception('WebSocket hand tracking failed')
        try:
            await ws.send_json({'type': 'error', 'message':
                                f'خطا در تشخیص دست: {type(exc).__name__}. لاگ سرور را بررسی کنید.'})
        except Exception:
            pass
    finally:
        if tracker is not None:
            await asyncio.to_thread(tracker.close)
