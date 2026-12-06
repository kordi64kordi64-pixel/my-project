"""MediaPipe Tasks adapter. One instance per browser connection.

No camera frames are stored on the server. The browser streams compressed JPEG
frames via WebSocket; results consist only of hand landmark coordinates.
"""
from __future__ import annotations

from io import BytesIO
from time import monotonic

from PIL import Image, UnidentifiedImageError

from .config import MAX_IMAGE_PIXELS, MODEL_PATH


class BadFrame(ValueError):
    """Rejected or undecodable frame."""


class HandTracker:
    def __init__(self):
        import mediapipe as mp
        self.mp = mp
        options = mp.tasks.vision.HandLandmarkerOptions(
            base_options=mp.tasks.BaseOptions(model_asset_path=str(MODEL_PATH)),
            running_mode=mp.tasks.vision.RunningMode.VIDEO,
            num_hands=2,
            min_hand_detection_confidence=0.55,
            min_hand_presence_confidence=0.55,
            min_tracking_confidence=0.50,
        )
        self.landmarker = mp.tasks.vision.HandLandmarker.create_from_options(options)
        self.last_ms = -1
        self.start_time = monotonic()

    def process(self, jpeg: bytes) -> dict:
        import numpy as np
        try:
            with Image.open(BytesIO(jpeg)) as im:
                width, height = im.size
                if width * height > MAX_IMAGE_PIXELS or width < 120 or height < 90:
                    raise BadFrame('Unsupported image dimensions')
                rgb = np.array(im.convert('RGB'), dtype=np.uint8, copy=True)
        except (UnidentifiedImageError, OSError, ValueError) as exc:
            if isinstance(exc, BadFrame):
                raise
            raise BadFrame('Cannot decode JPEG image') from exc

        ms = max(int((monotonic() - self.start_time) * 1000), self.last_ms + 1)
        self.last_ms = ms
        image = self.mp.Image(image_format=self.mp.ImageFormat.SRGB, data=rgb)
        result = self.landmarker.detect_for_video(image, ms)

        hands = []
        for i, landmarks in enumerate(result.hand_landmarks):
            cat = result.handedness[i][0] if i < len(result.handedness) and result.handedness[i] else None
            hands.append({
                'label': cat.category_name if cat else str(i),
                'score': round(float(cat.score), 3) if cat else 0.0,
                'landmarks': [
                    {'x': round(float(p.x), 5),
                     'y': round(float(p.y), 5),
                     'z': round(float(p.z), 5)} for p in landmarks
                ],
            })
        return {'type': 'hands', 'hands': hands, 'timestamp': ms}

    def close(self) -> None:
        self.landmarker.close()
