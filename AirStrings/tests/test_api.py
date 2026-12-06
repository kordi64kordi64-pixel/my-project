from fastapi.testclient import TestClient
from app.main import app, _valid_origin


def test_index_and_health():
    client = TestClient(app)
    home = client.get('/')
    assert home.status_code == 200
    assert 'AirStrings' in home.text
    health = client.get('/api/health')
    assert health.status_code == 200
    assert health.json()['service'] == 'AirStrings'
    assert isinstance(health.json()['model_ready'], bool)


def test_js_assets():
    client = TestClient(app)
    for name in ['app.js','audio.js','geometry.js','style.css']:
        response = client.get('/static/' + name)
        assert response.status_code == 200
        assert len(response.content) > 100


def test_websocket_different_origin_rejected():
    client = TestClient(app)
    from starlette.websockets import WebSocketDisconnect
    import pytest
    with pytest.raises(WebSocketDisconnect):
        with client.websocket_connect('/ws/hands', headers={'origin': 'https://evil.example'}):
            pass


def test_missing_model_fails_with_actionable_message(monkeypatch, tmp_path):
    import app.main as main
    monkeypatch.setattr(main, 'MODEL_PATH', tmp_path / 'missing.task')
    client = TestClient(app)
    with client.websocket_connect('/ws/hands', headers={'origin': 'http://127.0.0.1:8000'}) as ws:
        packet = ws.receive_json()
        assert packet['type'] == 'error'
        assert 'python -m app.download_model' in packet['message']


def test_websocket_frame_roundtrip(monkeypatch, tmp_path):
    import app.main as main
    fake_model = tmp_path / 'hand_landmarker.task'
    fake_model.write_bytes(b'mock')
    monkeypatch.setattr(main, 'MODEL_PATH', fake_model)

    class FakeTracker:
        def process(self, jpeg):
            assert jpeg.startswith(b'\xff\xd8')
            return {'type': 'hands', 'hands': [{'label': 'Left', 'landmarks': []}], 'timestamp': 1}
        def close(self):
            pass

    monkeypatch.setattr(main, 'HandTracker', FakeTracker)
    client = TestClient(app)
    with client.websocket_connect('/ws/hands', headers={'origin': 'http://127.0.0.1:8000'}) as ws:
        assert ws.receive_json()['type'] == 'ready'
        ws.send_bytes(b'not jpeg')
        assert ws.receive_json()['type'] == 'error'
        ws.send_bytes(b'\xff\xd8mock')
        result = ws.receive_json()
        assert result['type'] == 'hands'
        assert result['hands'][0]['label'] == 'Left'


def test_camera_diagnostics_page():
    client = TestClient(app)
    response = client.get('/camera-test')
    assert response.status_code == 200
    assert 'آزمایش مستقل دوربین' in response.text
    assert 'getUserMedia' in response.text


def test_health_includes_tracker_dependency_diagnostics():
    client = TestClient(app)
    result = client.get('/api/health').json()
    assert isinstance(result['tracker_dependencies_ready'], bool)
