(() => {
  'use strict';
  const G = window.AirGeometry;
  const synth = new window.StringSynth();
  const $ = id => document.getElementById(id);
  const video = $('camera'), canvas = $('stageCanvas'), ctx = canvas.getContext('2d');
  const captureCanvas = document.createElement('canvas');
  const captureCtx = captureCanvas.getContext('2d', { willReadFrequently: true });
  const colors = ['#55f1d9', '#ffc37a', '#8bb9ff', '#f694b9', '#d29cf9', '#86ec98'];
  const NOTES = ['C', 'C#', 'D', 'D#', 'E', 'F', 'F#', 'G', 'G#', 'A', 'A#', 'B'];
  const scales = {
    pentatonic: { root: 0, steps: [0, 2, 4, 7, 9] },
    major: { root: 0, steps: [0, 2, 4, 5, 7, 9, 11] },
    minor: { root: 9, steps: [0, 2, 3, 5, 7, 8, 10] },
    blues: { root: 0, steps: [0, 3, 5, 6, 7, 10] },
  };
  const connections = [
    [0,1],[1,2],[2,3],[3,4],
    [0,5],[5,6],[6,7],[7,8],
    [5,9],[9,10],[10,11],[11,12],
    [9,13],[13,14],[14,15],[15,16],
    [13,17],[17,18],[18,19],[19,20],[0,17],
  ];
  const state = {
    cameraOn: false, ready: false, ws: null, interval: null, framePending: false,
    mode: 'draw', strings: [], hands: [], pending: new Map(),
    pinchStates: new Map(), previousFingers: new Map(), lastSeen: new Map(),
    lastStrumByString: new Map(), mouse: null, handResults: 0, fpsStart: Date.now(),
    stringSerial: 0, soundReady: false, lastDetectionAt: 0, trackingError: '',
  };

  const fa = n => String(n).replace(/[0-9]/g, d => '۰۱۲۳۴۵۶۷۸۹'[Number(d)]);
  function feedback(message) { $('feedback').textContent = message; }
  function badge(message, status = '') {
    const el = $('connectionBadge');
    el.className = `pill ${status}`;
    el.querySelector('span').textContent = message;
  }
  function setStageSize(width, height) {
    canvas.width = width; canvas.height = height;
    captureCanvas.width = 640; captureCanvas.height = Math.round(640 * height / width);
    $('videoArea').style.aspectRatio = `${width}/${height}`;
  }
  function point(p) { return { x: G.clamp(p.x, 0, 1), y: G.clamp(p.y, 0, 1) }; }
  function vpt(p) { return { x: p.x * canvas.width, y: p.y * canvas.height }; }
  function mirrored(lm) { return lm.map(p => ({ x: 1 - p.x, y: p.y, z: p.z })); }
  function pitch(index) {
    const s = scales[$('scale').value];
    const step = s.steps[index % s.steps.length];
    const oct = Number($('octave').value) + Math.floor(index / s.steps.length);
    const midi = 12 * (oct + 1) + s.root + step;
    const frequency = 440 * Math.pow(2, (midi - 69) / 12);
    return { name: NOTES[midi % 12] + Math.floor(midi / 12 - 1), freq: frequency };
  }
  function repaintNotes() {
    state.strings.forEach((s, i) => Object.assign(s, pitch(i)));
    updateStringsUI();
  }
  function setMode(mode) {
    state.mode = mode;
    state.pending.clear(); state.pinchStates.clear(); state.previousFingers.clear();
    $('drawBtn').classList.toggle('active', mode === 'draw');
    $('playBtn').classList.toggle('active', mode === 'play');
    $('modeHint').textContent = mode === 'draw'
      ? 'رسم: شست و اشاره را به هم بچسبان، بکش و رها کن (یا با ماوس بکش)'
      : 'نوازندگی: انگشت اشاره یا وسط را از یک سمت سیم به سمت دیگر عبور بده';
    feedback(mode === 'draw'
      ? 'با حرکت نیشگون (Pinch) یک سیم جدید در هوا بکشید، یا با ماوس Drag کنید.'
      : 'سیم‌ها را با انگشت اشاره یا وسط لمس و قطع کنید تا صدا تولید شود.');
  }
  function addString(a, b) {
    a = point(a); b = point(b);
    if (G.dist(a, b) < 0.075) { feedback('سیم خیلی کوتاه است؛ کمی بیشتر بکشید.'); return false; }
    if (state.strings.length >= 12) { feedback('حداکثر ۱۲ سیم می‌توانید بسازید.'); return false; }
    const i = state.strings.length;
    state.strings.push({ id: ++state.stringSerial, a, b, color: colors[i % colors.length],
      ...pitch(i), lastHit: 0, energy: 0 });
    updateStringsUI();
    feedback(`سیم ${fa(state.strings.length)} ساخته شد. برای نواختن، روی «نوازندگی» بزنید.`);
    return true;
  }
  function addPresets() {
    state.strings = [];
    const lines = [
      [{ x: 0.20, y: 0.24 }, { x: 0.83, y: 0.19 }],
      [{ x: 0.17, y: 0.36 }, { x: 0.86, y: 0.35 }],
      [{ x: 0.15, y: 0.49 }, { x: 0.84, y: 0.50 }],
      [{ x: 0.20, y: 0.63 }, { x: 0.81, y: 0.66 }],
      [{ x: 0.22, y: 0.77 }, { x: 0.80, y: 0.80 }],
    ];
    lines.forEach(([a,b]) => addString(a,b));
    setMode('play');
    feedback('۵ سیم آماده شدند. دست خود را جلوی دوربین بگیرید و با انگشت از روی سیم‌ها عبور کنید.');
  }
  function updateStringsUI() {
    const list = $('stringsList');
    list.textContent = '';
    $('stringCount').textContent = fa(state.strings.length);
    if (!state.cameraOn) $('emptyState').style.display = state.strings.length ? 'none' : 'flex';
    $('sidebarCount').textContent = `${fa(state.strings.length)} / ۱۲`;
    if (!state.strings.length) {
      const placeholder = document.createElement('p');
      placeholder.className = 'no-strings';
      placeholder.textContent = 'هنوز سیمی ساخته نشده است.';
      list.append(placeholder);
      return;
    }
    state.strings.forEach(s => {
      const row = document.createElement('div'); row.className = 'string-row';
      const dot = document.createElement('span'); dot.className = 'string-dot'; dot.style.background = s.color;
      const info = document.createElement('div'); info.className = 'string-info';
      const name = document.createElement('b'); name.textContent = `سیم ${fa(state.strings.indexOf(s)+1)} • ${s.name}`;
      const freq = document.createElement('small'); freq.textContent = `${Math.round(s.freq)} Hz • برای شنیدن ضربه بزنید`;
      const preview = document.createElement('button'); preview.textContent = '♪'; preview.title = 'پیش‌نمایش صدا';
      preview.addEventListener('click', async () => { try { await synth.unlock(); strike(s); } catch (e) { feedback(e.message); } });
      const del = document.createElement('button'); del.textContent = '×'; del.title = 'حذف سیم';
      del.addEventListener('click', () => {
        state.strings = state.strings.filter(x => x.id !== s.id);
        repaintNotes();
      });
      info.append(name, freq); row.append(dot, info, preview, del); list.append(row);
    });
  }
  function strike(s, at = null, force = 0.8) {
    const now = performance.now();
    if (now - (state.lastStrumByString.get(s.id) || 0) < 125) return;
    state.lastStrumByString.set(s.id, now);
    s.lastHit = now; s.energy = 1;
    synth.play(s.freq, force);
    if (at) s.hitPoint = at;
  }

  // Only real line crossings cause a note: avoids sounds from idle jitter.
  function processStrum(key, tip) {
    const old = state.previousFingers.get(key);
    state.previousFingers.set(key, tip);
    if (!old) return;
    const travel = G.dist(old, tip);
    if (travel < 0.013 || travel > 0.30) return;
    for (const s of state.strings) {
      const hit = G.lineIntersection(old, tip, s.a, s.b);
      if (hit) strike(s, hit, G.clamp(travel * 8, 0.35, 1.0));
    }
  }

  function handleHands(incoming) {
    const now = performance.now();
    const tracked = new Set();
    state.hands = incoming.map((hand, i) => ({
      label: hand.label || String(i), score: hand.score,
      landmarks: mirrored(hand.landmarks),
    }));
    $('handCount').textContent = fa(state.hands.length);
    for (const hand of state.hands) {
      const key = hand.label;
      tracked.add(key);
      state.lastSeen.set(key, now);
      const lm = hand.landmarks;
      const pinched = G.isPinched(lm, state.pinchStates.get(key) || false);
      const anchor = point({ x: (lm[4].x + lm[8].x)/2, y: (lm[4].y + lm[8].y)/2 });
      const previous = state.pinchStates.get(key) || false;
      if (state.mode === 'draw') {
        if (pinched && !previous) state.pending.set(key, { a: anchor, b: anchor });
        else if (pinched && state.pending.has(key)) state.pending.get(key).b = anchor;
        else if (!pinched && previous && state.pending.has(key)) {
          const draft = state.pending.get(key);
          // End at last sampled location, before fingers separate.
          addString(draft.a, draft.b);
          state.pending.delete(key);
        }
      } else if (state.mode === 'play') {
        processStrum(`${key}-8`, point(lm[8]));
        processStrum(`${key}-12`, point(lm[12]));
      }
      state.pinchStates.set(key, pinched);
    }
    for (const [key, lastSeen] of state.lastSeen) {
      if (!tracked.has(key) && now - lastSeen > 350) {
        state.lastSeen.delete(key); state.pending.delete(key); state.pinchStates.delete(key);
        state.previousFingers.delete(`${key}-8`); state.previousFingers.delete(`${key}-12`);
      }
    }
  }

  function cameraErrorMessage(err) {
    const name = err?.name || 'UnknownError';
    const detail = err?.message ? ` (${err.message})` : '';
    switch (name) {
      case 'NotAllowedError':
      case 'PermissionDeniedError':
      case 'SecurityError':
        return `دسترسی به دوربین رد شده است. در Chrome/Edge روی علامت قفل یا تنظیمات کنار آدرس کلیک کنید و Camera را روی Allow بگذارید؛ سپس صفحه را بازخوانی کنید. ${name}${detail}`;
      case 'NotFoundError':
      case 'DevicesNotFoundError':
        return `دوربین پیدا نشد. در Windows Settings > Bluetooth & devices > Cameras مطمئن شوید وب‌کم شناسایی شده است. ${name}${detail}`;
      case 'NotReadableError':
      case 'TrackStartError':
        return `دوربین قابل خواندن نیست؛ معمولاً برنامه دیگری آن را در اختیار دارد. Teams، Zoom و Camera ویندوز را ببندید و دوباره امتحان کنید. ${name}${detail}`;
      case 'OverconstrainedError':
        return `تنظیمات انتخاب‌شده برای دوربین پشتیبانی نمی‌شود. از «دوربین پیش‌فرض» استفاده کنید. ${name}${detail}`;
      case 'AbortError':
        return `سیستم شروع تصویربرداری را متوقف کرد؛ دوربین را دوباره فعال کنید. ${name}${detail}`;
      default:
        return `خطا در راه‌اندازی دوربین: ${name}${detail}. صفحه «آزمایش دوربین» را برای عیب‌یابی باز کنید.`;
    }
  }

  async function refreshCameraList() {
    const selector = $('cameraSelect');
    if (!navigator.mediaDevices?.enumerateDevices) return;
    const previous = selector.value || state.cameraDeviceId;
    try {
      const devices = (await navigator.mediaDevices.enumerateDevices()).filter(d => d.kind === 'videoinput');
      selector.textContent = '';
      selector.add(new Option('دوربین پیش‌فرض', ''));
      devices.forEach((device, idx) => selector.add(new Option(device.label || `دوربین ${fa(idx + 1)}`, device.deviceId)));
      if (Array.from(selector.options).some(o => o.value === previous)) selector.value = previous;
      state.cameraDeviceId = selector.value;
      $('cameraDiagnostics').textContent = devices.length
        ? `${fa(devices.length)} دوربین شناسایی شد. آدرس: ${location.origin}`
        : 'مرورگر هنوز دوربینی فهرست نکرده است؛ برای دریافت نام دوربین‌ها ابتدا اجازه دسترسی بدهید.';
    } catch (err) {
      $('cameraDiagnostics').textContent = `خواندن فهرست دوربین‌ها ممکن نشد: ${err.name || err.message}`;
    }
  }

  async function startCamera() {
    if (state.cameraOn) { stopCamera(); return; }
    const cameraButton = $('cameraBtn');
    cameraButton.disabled = true;
    state.trackingError = '';
    let stream = null;
    try {
      if (!navigator.mediaDevices?.getUserMedia) {
        throw new Error('وب‌کم در این آدرس در دسترس نیست. برنامه را در Chrome/Edge با http://127.0.0.1:8000 باز کنید (نه با file:// یا آدرس IP شبکه).');
      }
      feedback('در حال درخواست دسترسی به وب‌کم از مرورگر...');
      // Audio must not prevent camera startup. Audio permission/errors are handled separately.
      synth.unlock().then(() => { state.soundReady = true; }).catch(err => {
        state.soundReady = false;
        $('soundDiagnostics').textContent = `هشدار صدا: ${err?.message || err}؛ تصویر دوربین مستقل کار می‌کند.`;
      });
      const chosen = $('cameraSelect').value;
      const videoConstraints = chosen
        ? { deviceId: { exact: chosen }, width: { ideal: 640 }, height: { ideal: 480 }, frameRate: { ideal: 20 } }
        : { width: { ideal: 640 }, height: { ideal: 480 }, frameRate: { ideal: 20 }, facingMode: 'user' };
      stream = await navigator.mediaDevices.getUserMedia({ video: videoConstraints, audio: false });
      video.srcObject = stream;
      await video.play();
      const track = stream.getVideoTracks()[0];
      if (track) track.onended = () => {
        if (state.cameraOn) {
          stopCamera();
          badge('اتصال وب‌کم قطع شد', 'error');
          feedback('دوربین توسط ویندوز یا برنامه دیگری متوقف شد؛ اتصال را بررسی کنید.');
        }
      };
      const w = video.videoWidth || 640, h = video.videoHeight || 480;
      setStageSize(w, h);
      state.cameraOn = true;
      $('emptyState').style.display = 'none';
      $('liveText').textContent = '● CAMERA LIVE';
      cameraButton.textContent = '◼ خاموش‌کردن دوربین';
      badge('تصویر دوربین فعال', 'online');
      feedback('تصویر دوربین فعال است. اتصال به موتور تشخیص دست بررسی می‌شود...');
      await refreshCameraList();
      checkTrackingAndConnect();
    } catch (err) {
      if (stream) stream.getTracks().forEach(track => { track.onended = null; track.stop(); });
      video.srcObject = null;
      const message = err?.message?.includes('وب‌کم در این آدرس') ? err.message : cameraErrorMessage(err);
      stopCamera();
      badge('دوربین روشن نشد', 'error');
      feedback(message);
      $('cameraDiagnostics').textContent = `جزئیات خطا: ${err?.name || 'Error'} — ${err?.message || 'بدون جزئیات'}`;
    } finally { cameraButton.disabled = false; }
  }

  async function checkTrackingAndConnect() {
    if (!state.cameraOn) return;
    try {
      const response = await fetch('/api/health', { cache: 'no-store' });
      if (!response.ok) throw new Error(`HTTP ${response.status}`);
      const info = await response.json();
      if (!info.model_ready) {
        state.trackingError = 'مدل تشخیص دست نصب نشده است. setup_windows.bat را اجرا کنید. تصویر دوربین روشن می‌ماند.';
      } else if (!info.tracker_dependencies_ready) {
        state.trackingError = 'کتابخانه MediaPipe نصب نشده است. setup_windows.bat را اجرا کنید. تصویر دوربین روشن می‌ماند.';
      } else {
        connectWebSocket();
        return;
      }
    } catch (err) {
      state.trackingError = `FastAPI برای تشخیص دست در دسترس نیست: ${err.message}`;
    }
    badge('تصویر فعال، تشخیص دست غیرفعال', 'error');
    feedback(state.trackingError);
    $('liveText').textContent = '● CAMERA ONLY';
  }

  function connectWebSocket() {
    if (!state.cameraOn) return;
    clearInterval(state.interval); state.interval = null;
    state.ready = false;
    state.framePending = false;
    state.trackingError = '';
    if (state.ws) { const old = state.ws; old.onclose = null; old.close(); state.ws = null; }
    const wsProtocol = location.protocol === 'https:' ? 'wss:' : 'ws:';
    let socket;
    try {
      socket = new WebSocket(`${wsProtocol}//${location.host}/ws/hands`);
    } catch (err) {
      feedback(`خطا در ساخت اتصال تشخیص دست: ${err.message}`);
      badge('تصویر فعال، اتصال قطع', 'error');
      return;
    }
    state.ws = socket;
    socket.onopen = () => badge('تصویر فعال؛ در انتظار مدل دست', 'online');
    socket.onmessage = event => {
      let msg;
      try { msg = JSON.parse(event.data); } catch (_) { return; }
      if (msg.type === 'ready') {
        state.ready = true; state.framePending = false;
        badge('دوربین و تشخیص دست فعال', 'online');
        $('liveText').textContent = '● HAND TRACKING LIVE';
        feedback('دوربین و تشخیص دست فعال شدند. سیم بکشید یا سیم‌های آماده را انتخاب کنید.');
        clearInterval(state.interval);
        state.interval = setInterval(sendFrame, 78);
      } else if (msg.type === 'hands') {
        state.framePending = false;
        state.lastDetectionAt = performance.now();
        handleHands(msg.hands || []);
        state.handResults++;
        if (Date.now() - state.fpsStart > 1000) {
          $('fpsLabel').textContent = fa(Math.round(state.handResults * 1000 / (Date.now() - state.fpsStart)));
          state.handResults = 0; state.fpsStart = Date.now();
        }
      } else if (msg.type === 'error') {
        state.framePending = false;
        state.trackingError = msg.message || 'خطای تشخیص دست';
        feedback(state.trackingError);
      }
    };
    socket.onerror = () => {
      state.trackingError = 'ارتباط WebSocket تشخیص دست برقرار نشد. لاگ پنجره FastAPI را بررسی کنید.';
      badge('تصویر فعال، اتصال قطع', 'error');
      feedback(state.trackingError);
    };
    socket.onclose = () => {
      if (state.ws !== socket) return;
      state.ws = null;
      state.ready = false; state.framePending = false;
      clearInterval(state.interval); state.interval = null;
      state.hands = [];
      $('handCount').textContent = fa(0);
      $('fpsLabel').textContent = fa(0);
      if (state.cameraOn) {
        $('liveText').textContent = '● CAMERA ONLY';
        badge('تصویر فعال، تشخیص دست قطع', 'error');
        feedback(state.trackingError || 'تشخیص دست قطع شد؛ تصویر دوربین روشن است. روی «اتصال مجدد تشخیص دست» بزنید.');
      }
    };
  }
  function sendFrame() {
    if (!state.ready || state.framePending || !state.ws || state.ws.readyState !== WebSocket.OPEN || video.readyState < 2) return;
    state.framePending = true;
    captureCtx.drawImage(video, 0, 0, captureCanvas.width, captureCanvas.height);
    captureCanvas.toBlob(blob => {
      if (!blob || !state.cameraOn || !state.ready || state.ws?.readyState !== WebSocket.OPEN) {
        state.framePending = false; return;
      }
      try { state.ws.send(blob); } catch (_) { state.framePending = false; }
    }, 'image/jpeg', 0.62);
  }
  function stopCamera() {
    clearInterval(state.interval); state.interval = null;
    state.cameraOn = false; state.ready = false; state.framePending = false;
    if (state.ws) { const ws = state.ws; state.ws = null; ws.onclose = null; ws.close(); }
    if (video.srcObject) { video.srcObject.getTracks().forEach(track => { track.onended = null; track.stop(); }); video.srcObject = null; }
    $('emptyState').style.display = state.strings.length ? 'none' : 'flex';
    $('liveText').textContent = 'CAMERA OFF';
    $('cameraBtn').textContent = '◉ فعال‌سازی دوربین و صدا';
    $('handCount').textContent = fa(0); $('fpsLabel').textContent = fa(0);
    state.hands = []; state.pending.clear(); state.pinchStates.clear(); state.previousFingers.clear();
    badge('دوربین خاموش است');
  }

  function drawLine(a, b, color, width, alpha = 1) {
    const p = vpt(a), q = vpt(b);
    ctx.save(); ctx.globalAlpha = alpha;
    ctx.lineCap = 'round'; ctx.shadowBlur = 24; ctx.shadowColor = color;
    ctx.lineWidth = width + 7; ctx.strokeStyle = color + '22';
    ctx.beginPath(); ctx.moveTo(p.x,p.y); ctx.lineTo(q.x,q.y); ctx.stroke();
    ctx.shadowBlur = 17; ctx.lineWidth = width; ctx.strokeStyle = color;
    ctx.beginPath(); ctx.moveTo(p.x,p.y); ctx.lineTo(q.x,q.y); ctx.stroke();
    ctx.shadowBlur = 0;
    for (const r of [p, q]) {
      ctx.fillStyle = '#d7fffa'; ctx.beginPath(); ctx.arc(r.x,r.y,width+1.8,0,Math.PI*2); ctx.fill();
      ctx.fillStyle = color; ctx.beginPath(); ctx.arc(r.x,r.y,width*.7,0,Math.PI*2); ctx.fill();
    }
    ctx.restore();
  }
  function drawVibration(s, now) {
    const dt = (now - s.lastHit) / 1000;
    if (dt > 1.25) { s.energy = 0; return; }
    const p = vpt(s.a), q = vpt(s.b);
    const dx = q.x - p.x, dy = q.y - p.y, len = Math.hypot(dx, dy) || 1;
    const nx = -dy / len, ny = dx / len;
    const amp = 13 * Math.exp(-4 * dt) * s.energy;
    ctx.save(); ctx.strokeStyle = s.color; ctx.lineWidth = 2; ctx.shadowBlur = 20; ctx.shadowColor = s.color;
    ctx.beginPath();
    for (let i = 0; i <= 34; i++) {
      const t = i/34, pulse = Math.sin(t * Math.PI) * Math.sin(t * Math.PI * 7 + dt * 35) * amp;
      const x = p.x + dx*t + nx*pulse, y = p.y + dy*t + ny*pulse;
      if (i === 0) ctx.moveTo(x,y); else ctx.lineTo(x,y);
    }
    ctx.stroke(); ctx.restore();
  }
  function drawHands() {
    for (const hand of state.hands) {
      const lm = hand.landmarks, color = '#8affd9';
      ctx.save(); ctx.strokeStyle = '#63ffb9c4'; ctx.lineWidth = 2.0;
      ctx.shadowColor = '#00bda9'; ctx.shadowBlur = 7;
      for (const [i,j] of connections) {
        const a=vpt(lm[i]), b=vpt(lm[j]);
        ctx.beginPath(); ctx.moveTo(a.x,a.y); ctx.lineTo(b.x,b.y); ctx.stroke();
      }
      lm.forEach((v,i) => {
        const p=vpt(v), radius = [4,8,12].includes(i) ? 5.5 : 3.2;
        ctx.fillStyle = [4,8,12].includes(i) ? '#ffd387' : color;
        ctx.beginPath(); ctx.arc(p.x,p.y,radius,0,Math.PI*2); ctx.fill();
      });
      if (state.pinchStates.get(hand.label)) {
        const tip=vpt(lm[8]);
        ctx.strokeStyle = '#ffcb7e'; ctx.lineWidth=2;
        ctx.beginPath(); ctx.arc(tip.x, tip.y, 13,0,Math.PI*2); ctx.stroke();
      }
      ctx.restore();
    }
  }
  function render(now) {
    ctx.clearRect(0,0,canvas.width,canvas.height);
    // The guide grid and strings remain visible even when camera is off.
    ctx.save(); ctx.strokeStyle='#ffffff08'; ctx.lineWidth=1;
    for(let i=1;i<8;i++){const x=canvas.width*i/8;ctx.beginPath();ctx.moveTo(x,0);ctx.lineTo(x,canvas.height);ctx.stroke();}
    for(let i=1;i<6;i++){const y=canvas.height*i/6;ctx.beginPath();ctx.moveTo(0,y);ctx.lineTo(canvas.width,y);ctx.stroke();}
    ctx.restore();
    for (const s of state.strings) {
      drawLine(s.a,s.b,s.color,3.4);
      if (s.energy > 0) drawVibration(s, now);
      const mid = vpt({x:(s.a.x+s.b.x)/2,y:(s.a.y+s.b.y)/2});
      ctx.save();ctx.font='bold 13px Segoe UI, sans-serif';ctx.textAlign='center';
      ctx.fillStyle=s.color;ctx.fillText(s.name,mid.x,mid.y-14);ctx.restore();
    }
    for (const draft of state.pending.values()) {
      drawLine(draft.a,draft.b,'#ffe19a',3,0.87);
    }
    if (state.mouse && state.mode === 'draw') {
      drawLine(state.mouse.a,state.mouse.b,'#ffdfac',3,0.9);
    }
    drawHands();
    requestAnimationFrame(render);
  }

  function pointerPos(e) {
    const r=canvas.getBoundingClientRect();
    return {x:G.clamp((e.clientX-r.left)/r.width,0,1), y:G.clamp((e.clientY-r.top)/r.height,0,1)};
  }
  canvas.addEventListener('pointerdown', e => {
    e.preventDefault();
    // In manual mode even a laptop without a webcam can demonstrate the instrument.
    synth.unlock().catch(err => feedback(err.message));
    canvas.setPointerCapture(e.pointerId);
    const p=pointerPos(e);
    state.mouse = {id:e.pointerId,a:p,b:p};
    if (state.mode === 'play') {
      for (const s of state.strings) {
        if (G.pointSegmentDistance(p,s.a,s.b)<0.025) strike(s,p);
      }
    }
  });
  canvas.addEventListener('pointermove', e => {
    if (!state.mouse || state.mouse.id !== e.pointerId) return;
    const p=pointerPos(e);
    if (state.mode === 'play') processStrum('mouse',p);
    state.mouse.b=p;
  });
  function endPointer(e) {
    if (!state.mouse || state.mouse.id !== e.pointerId) return;
    if (state.mode === 'draw') addString(state.mouse.a,pointerPos(e));
    state.mouse=null;state.previousFingers.delete('mouse');
  }
  canvas.addEventListener('pointerup',endPointer);
  canvas.addEventListener('pointercancel',()=>{state.mouse=null;state.previousFingers.delete('mouse');});

  $('cameraBtn').addEventListener('click',startCamera);
  $('retryTrackingBtn').addEventListener('click', () => {
    if (!state.cameraOn) { feedback('ابتدا دوربین را فعال کنید.'); return; }
    checkTrackingAndConnect();
  });
  $('cameraSelect').addEventListener('change', async e => {
    state.cameraDeviceId = e.target.value;
    if (state.cameraOn) { stopCamera(); await startCamera(); }
  });
  $('refreshDevicesBtn').addEventListener('click', refreshCameraList);
  $('drawBtn').addEventListener('click',()=>setMode('draw'));
  $('playBtn').addEventListener('click',()=>setMode('play'));
  $('presetBtn').addEventListener('click',addPresets);
  $('clearBtn').addEventListener('click',()=>{
    state.strings=[];state.lastStrumByString.clear();updateStringsUI();
    feedback('تمام سیم‌ها پاک شدند.');
  });
  $('instrument').addEventListener('change',e=>synth.setInstrument(e.target.value));
  $('scale').addEventListener('change',repaintNotes);
  $('volume').addEventListener('input',e=>{
    $('volumeValue').textContent=`${fa(e.target.value)}٪`;
    synth.setVolume(Number(e.target.value)/100);
  });
  $('octave').addEventListener('input',e=>{
    $('octaveValue').textContent=fa(e.target.value);repaintNotes();
  });
  $('recordBtn').addEventListener('click',async()=>{
    try {
      const recording=await synth.toggleRecording();
      $('recordBtn').classList.toggle('recording',recording);
      $('recordBtn').textContent=recording?'■ توقف و دریافت فایل':'◉ شروع ضبط صدا';
      feedback(recording?'ضبط خروجی ساز شروع شد.':'ضبط تمام شد؛ فایل صوتی در مرورگر دریافت می‌شود.');
    }catch(err){feedback(`خطای ضبط: ${err.message}`);}
  });
  window.addEventListener('beforeunload',stopCamera);
  updateStringsUI();
  setStageSize(640,480);
  requestAnimationFrame(render);
  refreshCameraList();
  fetch('/api/health').then(r=>r.json()).then(info=>{
    if (!info.model_ready) feedback('مدل تشخیص دست دریافت نشده؛ ابتدا setup_windows.bat را اجرا کنید. دوربین مستقل روشن می‌شود.');
    else if (!info.tracker_dependencies_ready) feedback('MediaPipe نصب نشده؛ setup_windows.bat را اجرا کنید. دوربین مستقل روشن می‌شود.');
  }).catch(()=>{});
})();
