/* WebAudio synth. No microphone input or remote audio streaming. */
class StringSynth {
  constructor() {
    this.context = null;
    this.master = null;
    this.recordDest = null;
    this.recorder = null;
    this.chunks = [];
    this.volume = 0.58;
    this.instrument = 'guitar';
    this.isRecording = false;
  }

  async unlock() {
    if (!this.context) {
      const AudioCtx = window.AudioContext || window.webkitAudioContext;
      if (!AudioCtx) throw new Error('Web Audio API not supported');
      this.context = new AudioCtx();
      this.master = this.context.createGain();
      this.master.gain.value = this.volume;
      const compressor = this.context.createDynamicsCompressor();
      compressor.threshold.value = -14;
      compressor.knee.value = 15;
      compressor.ratio.value = 4;
      this.master.connect(compressor);
      compressor.connect(this.context.destination);
      this.recordDest = this.context.createMediaStreamDestination();
      compressor.connect(this.recordDest);
    }
    if (this.context.state !== 'running') await this.context.resume();
  }

  setVolume(volume) {
    this.volume = Math.max(0, Math.min(1, Number(volume)));
    if (this.master) this.master.gain.setTargetAtTime(this.volume, this.context.currentTime, 0.02);
  }

  setInstrument(instrument) {
    this.instrument = instrument;
  }

  // Karplus-Strong physical-model pluck; buffer synthesized locally at note onset.
  play(freq, intensity = 0.8) {
    if (!this.context || this.context.state !== 'running') return;
    const ac = this.context;
    const rate = ac.sampleRate;
    const duration = this.instrument === 'harp' ? 2.5 : this.instrument === 'synth' ? 1.1 : 1.8;
    const len = Math.floor(duration * rate);
    const buffer = ac.createBuffer(1, len, rate);
    const out = buffer.getChannelData(0);
    const period = Math.max(12, Math.round(rate / freq));
    const ring = new Float32Array(period);
    for (let i = 0; i < period; i++) ring[i] = Math.random() * 2 - 1;
    const damp = this.instrument === 'harp' ? 0.4985 : this.instrument === 'synth' ? 0.492 : 0.496;
    const decay = this.instrument === 'harp' ? 1.12 : this.instrument === 'synth' ? 4.0 : 1.65;
    const amplitude = 0.45 * Math.max(0.15, Math.min(1.0, intensity));
    for (let i = 0; i < len; i++) {
      const index = i % period;
      const next = (index + 1) % period;
      const value = ring[index];
      const t = i / rate;
      const attack = Math.min(1, t * 900);
      out[i] = value * amplitude * attack * Math.exp(-decay * t);
      ring[index] = (ring[index] + ring[next]) * damp;
    }
    const source = ac.createBufferSource();
    source.buffer = buffer;
    const filter = ac.createBiquadFilter();
    filter.type = 'lowpass';
    filter.frequency.value = this.instrument === 'harp' ? 4300 : this.instrument === 'synth' ? 2800 : 3600;
    source.connect(filter);
    filter.connect(this.master);
    source.start();
    source.onended = () => { try { source.disconnect(); filter.disconnect(); } catch (_) { /* noop */ } };
  }

  async toggleRecording() {
    await this.unlock();
    if (this.isRecording) {
      this.recorder.stop();
      this.isRecording = false;
      return false;
    }
    if (!window.MediaRecorder) throw new Error('این مرورگر از ضبط صدا پشتیبانی نمی‌کند.');
    const mimeCandidates = ['audio/webm;codecs=opus', 'audio/webm', 'audio/ogg;codecs=opus'];
    const mime = mimeCandidates.find(x => MediaRecorder.isTypeSupported(x));
    this.chunks = [];
    this.recorder = new MediaRecorder(this.recordDest.stream, mime ? { mimeType: mime } : undefined);
    this.recorder.ondataavailable = e => { if (e.data.size > 0) this.chunks.push(e.data); };
    this.recorder.onstop = () => {
      if (!this.chunks.length) return;
      const type = this.recorder.mimeType || 'audio/webm';
      const blob = new Blob(this.chunks, { type });
      const href = URL.createObjectURL(blob);
      const a = document.createElement('a');
      a.href = href;
      a.download = `airstrings-${new Date().toISOString().replace(/[:.]/g, '-')}.${type.includes('ogg') ? 'ogg' : 'webm'}`;
      document.body.appendChild(a); a.click(); a.remove();
      setTimeout(() => URL.revokeObjectURL(href), 30000);
    };
    this.recorder.start();
    this.isRecording = true;
    return true;
  }
}
window.StringSynth = StringSynth;
