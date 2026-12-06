"""Application settings; private/loopback use by default."""
from pathlib import Path

ROOT = Path(__file__).resolve().parent.parent
STATIC_DIR = ROOT / 'static'
MODEL_DIR = ROOT / 'models'
MODEL_PATH = MODEL_DIR / 'hand_landmarker.task'
MODEL_URL = (
    'https://storage.googleapis.com/mediapipe-models/'
    'hand_landmarker/hand_landmarker/float16/1/hand_landmarker.task'
)
MAX_FRAME_BYTES = 350_000
MAX_IMAGE_PIXELS = 1280 * 720
