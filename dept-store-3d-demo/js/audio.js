// WebAudio 효과음 — CC0 1.0 실녹음 효과음(assets/sfx/)을 우선 재생하고,
// 파일이 아직 로드되지 않았거나 재생이 실패하면 기존 합성음으로 폴백한다(무에러 보장).
export const SFX_BASE_URL = new URL('../assets/sfx/', import.meta.url).href;

/* CC0 1.0 효과음 매니페스트 — 파일 · 개별 gain(선형, master 0.75 앞단).
   gain 은 ffprobe volumedetect 실측 피크를 기준으로 정했다(마스터 0.75 = −2.5 dB 적용 후 최종 피크 목표: 발소리 −19 dBFS 은은하게, 그 외 −9~−14 dBFS):
   · footstep_leather_1/2/3/4 : 원본 피크 −26.3 / −26.0 / −26.6 / −26.3 dBFS → gain 3.09 / 2.99 / 3.20 / 3.09 (+9.8 / +9.5 / +10.1 / +9.8 dB) → 최종 ≈ −19.0 dBFS
   · scanner_beep      : −18.8 dBFS → gain 3.5 (+10.9 dB) → 최종 ≈ −10.4 dBFS
   · cash_register_fake: −4.2 dBFS  → gain 0.75 (−2.5 dB) → 최종 ≈ −9.2 dBFS
   · elevator_ding     : −4.3 dBFS (−13.6 LUFS) → gain 0.45 (−6.9 dB) → 최종 ≈ −13.7 dBFS
   · impact_02         : 0.0 dBFS   → gain 0.70 (−3.1 dB) → 최종 ≈ −5.6 dBFS
   · click_001         : −1.4 dBFS  → gain 0.35 (−9.1 dB) → 최종 ≈ −13.0 dBFS
   · point_bell        : −21.7 dBFS → gain 4.5 (+13.1 dB) → 최종 ≈ −11.1 dBFS */
export const SFX_MANIFEST = {
  step:     { files: [ { file: 'footstep_leather_1.ogg', gain: 3.09 }, { file: 'footstep_leather_2.ogg', gain: 2.99 }, { file: 'footstep_leather_3.ogg', gain: 3.20 }, { file: 'footstep_leather_4.ogg', gain: 3.09 } ] },
  beep:     { files: [ { file: 'scanner_beep.ogg', gain: 3.5 } ] },
  cash:     { files: [ { file: 'cash_register_fake.ogg', gain: 0.75 } ] },
  elevator: { files: [ { file: 'elevator_ding.ogg', gain: 0.45 } ] },
  thud:     { files: [ { file: 'impact_02.ogg', gain: 0.70 } ] },
  click:    { files: [ { file: 'click_001.ogg', gain: 0.35 } ] },
  bell:     { files: [ { file: 'point_bell.ogg', gain: 4.5 } ] },
};

export class GameAudio {
  constructor() {
    this.enabled = true;
    this.volume = 0.75;
    this.ctx = null;
    this.master = null;
    this.noiseBuf = null;
    this.hum = null;
    this.stepFlip = false;
    this.samples = {};                       // key → [{ buffer, gain } | null] (CC0 버퍼 캐시)
    this.sfxLoadState = { requested: 0, loaded: 0, failed: 0 };
    this._sfxPromise = null;
  }

  init() {
    if (this.ctx) {
      if (this.ctx.state === 'suspended') this.ctx.resume();
      return;
    }
    const scope = typeof window !== 'undefined' ? window : globalThis;
    const AC = scope.AudioContext || scope.webkitAudioContext;
    if (!AC) return;
    this.ctx = new AC();
    this.master = this.ctx.createGain();
    this.master.gain.value = this.enabled ? (this.volume ?? 0.75) : 0;
    this.master.connect(this.ctx.destination);
    // 노이즈 버퍼
    const len = this.ctx.sampleRate * 1.2;
    const buf = this.ctx.createBuffer(1, len, this.ctx.sampleRate);
    const d = buf.getChannelData(0);
    for (let i = 0; i < len; i++) d[i] = Math.random() * 2 - 1;
    this.noiseBuf = buf;
    this.startAmbience();
    this.preloadSfx();                       // CC0 효과음 버퍼 프리로드(실패해도 합성음 폴백 — 무에러)
  }

  /* 첫 클릭·터치·키 입력에서 안전하게 깨우기 — iOS·크롬 자동재생 정책 대응 */
  unlock() {
    if (!this.ctx) { this.init(); return; }
    if (this.ctx.state === 'suspended') {
      const p = this.ctx.resume();
      if (p && p.catch) p.catch(() => {});
    }
  }

  /* ── CC0 효과음 프리로드 · 재생 (미로드/실패 시 false → 호출부가 합성음 폴백) ── */
  preloadSfx() {
    if (this._sfxPromise) return this._sfxPromise;
    if (!this.ctx || typeof fetch !== 'function') return Promise.resolve(this.sfxLoadState);
    const jobs = [];
    for (const [key, def] of Object.entries(SFX_MANIFEST)) {
      const slots = new Array(def.files.length).fill(null);
      this.samples[key] = slots;
      def.files.forEach((entry, i) => {
        this.sfxLoadState.requested++;
        jobs.push(this._loadSample(entry, i, slots));
      });
    }
    this._sfxPromise = Promise.all(jobs).then(() => this.sfxLoadState);
    return this._sfxPromise;
  }

  async _loadSample(entry, index, slots) {
    try {
      const res = await fetch(new URL(entry.file, SFX_BASE_URL).href);
      if (!res || !res.ok) { this.sfxLoadState.failed++; return false; }
      const data = await res.arrayBuffer();
      const buffer = await this._decodeSample(data);
      if (!buffer) { this.sfxLoadState.failed++; return false; }
      slots[index] = { buffer, gain: entry.gain };
      this.sfxLoadState.loaded++;
      return true;
    } catch (e) {
      this.sfxLoadState.failed++;            // 실패한 파일은 조용히 합성음으로 폴백
      return false;
    }
  }

  _decodeSample(data) {
    return new Promise((resolve, reject) => {
      try {
        if (typeof this.ctx.decodeAudioData !== 'function') { reject(new Error('decodeAudioData 없음')); return; }
        let settled = false;
        const ok = (b) => { if (!settled) { settled = true; resolve(b); } };
        const no = (e) => { if (!settled) { settled = true; reject(e || new Error('decode 실패')); } };
        const ret = this.ctx.decodeAudioData(data, ok, no);
        if (ret && typeof ret.then === 'function') ret.then(ok, no);
      } catch (e) { reject(e); }
    });
  }

  _playSample(key) {
    if (!this._ok()) return false;
    const slots = this.samples[key];
    if (!slots || !slots.length) return false;
    const ready = slots.filter(Boolean);
    if (!ready.length) return false;
    try {
      const pick = ready.length === 1 ? ready[0] : ready[(Math.random() * ready.length) | 0];
      const t = this._now();
      const src = this.ctx.createBufferSource();
      src.buffer = pick.buffer;
      const g = this.ctx.createGain();
      g.gain.setValueAtTime(pick.gain, t);
      src.connect(g); g.connect(this.master);
      src.onended = () => { try { src.disconnect(); g.disconnect(); } catch (e) { /* noop */ } };
      src.start(t);
      return true;                           // 샘플 재생 성공 → 합성음 생략
    } catch (e) {
      return false;                          // 재생 실패 → 합성음 폴백
    }
  }

  click() {
    if (this._playSample('click')) return;
    if (!this._ok()) return;
    this._tone(880, 0.05, 0.05, 'triangle');
    this._tone(1320, 0.04, 0.03, 'triangle', null, 0.03);
  }
  setEnabled(on) {
    this.enabled = on;
    if (this.master) this.master.gain.setTargetAtTime(on ? this.volume ?? 0.75 : 0, this.ctx.currentTime, 0.05);
  }
  setVolume(v) {
    this.volume = Math.max(0, Math.min(1, v));
    if (this.master && this.enabled) this.master.gain.setTargetAtTime(this.volume, this.ctx.currentTime, 0.05);
  }

  _now() { return this.ctx ? this.ctx.currentTime : 0; }
  _ok() { return this.ctx && this.ctx.state === 'running' && this.enabled; }

  _noise(dur, freq, q, gain, type = 'bandpass') {
    if (!this._ok()) return;
    const t = this._now();
    const src = this.ctx.createBufferSource(); src.buffer = this.noiseBuf;
    const f = this.ctx.createBiquadFilter(); f.type = type; f.frequency.value = freq; f.Q.value = q;
    const g = this.ctx.createGain();
    g.gain.setValueAtTime(0.0001, t);
    g.gain.exponentialRampToValueAtTime(gain, t + 0.008);
    g.gain.exponentialRampToValueAtTime(0.0001, t + dur);
    src.connect(f).connect(g).connect(this.master);
    src.start(t); src.stop(t + dur + 0.05);
  }

  _tone(freq, dur, gain, type = 'sine', slideTo = null, delay = 0) {
    if (!this._ok()) return;
    const t = this._now() + delay;
    const o = this.ctx.createOscillator(); o.type = type; o.frequency.setValueAtTime(freq, t);
    if (slideTo) o.frequency.exponentialRampToValueAtTime(slideTo, t + dur * 0.9);
    const g = this.ctx.createGain();
    g.gain.setValueAtTime(0.0001, t);
    g.gain.exponentialRampToValueAtTime(gain, t + 0.012);
    g.gain.exponentialRampToValueAtTime(0.0001, t + dur);
    o.connect(g).connect(this.master);
    o.start(t); o.stop(t + dur + 0.03);
  }

  /* 발소리 — CC0 랜덤 4종(footstep_leather_1~4 · 은은한 가죽 구두 발소리), 미로드 시 합성 폴백 */
  step() {
    if (this._playSample('step')) return;
    this.stepFlip = !this.stepFlip;
    this._noise(0.13, this.stepFlip ? 620 : 480, 1.6, 0.055);
    this._tone(92, 0.07, 0.035, 'sine');
  }
  /* 상자 내려놓기 '툭' — CC0 impact_02, 미로드 시 합성 폴백 */
  thud() {
    if (this._playSample('thud')) return;
    this._tone(120, 0.14, 0.16, 'sine', 62);
    this._noise(0.12, 300, 1.0, 0.07);
  }
  fill() {
    this._tone(430, 0.05, 0.05, 'triangle', 360);
    this._noise(0.035, 2600, 2.2, 0.035);
  }
  /* 상자 집기 '툭' — CC0 impact_02, 미로드 시 합성 폴백 */
  pick() {
    if (this._playSample('thud')) return;
    this._noise(0.09, 900, 1.2, 0.05);
    this._tone(240, 0.07, 0.03, 'sine');
  }
  /* 바코드 스캔 '띠링!' — CC0 scanner_beep, 미로드 시 합성 폴백 */
  beep() {
    if (this._playSample('beep')) return;
    this._tone(2680, 0.055, 0.09, 'square');
    this._tone(1900, 0.05, 0.05, 'square', null, 0.06);
  }
  register() {
    this._tone(880, 0.10, 0.10, 'sine');
    this._tone(1320, 0.20, 0.09, 'sine', null, 0.09);
    this._tone(1760, 0.30, 0.05, 'sine', null, 0.18);
    this._noise(0.25, 4200, 1.4, 0.02, 'highpass');
  }
  /* 계산대 결제 '찰칵!' — CC0 cash_register_fake, 미로드 시 합성 폴백 */
  cash() {
    if (this._playSample('cash')) return;
    this._noise(0.18, 5200, 1.2, 0.07, 'highpass');
    this._tone(1800, 0.06, 0.03, 'triangle');
    this._tone(1200, 0.06, 0.03, 'triangle', null, 0.07);
  }
  card() {
    this._tone(1560, 0.08, 0.06, 'square');
    this._tone(2100, 0.08, 0.05, 'square', null, 0.11);
  }
  door() {
    this._tone(660, 0.22, 0.05, 'sine');
    this._tone(990, 0.30, 0.04, 'sine', null, 0.16);
    this._noise(0.5, 700, 0.8, 0.018);
  }
  /* 엘리베이터 도착 '딩!' — CC0 elevator_ding, 미로드 시 door 합성음 폴백 */
  elevator() {
    if (this._playSample('elevator')) return;
    this.door();
  }
  /* 영업 오픈 벨 — CC0 point_bell, 미로드 시 door 합성음 폴백 */
  bell() {
    if (this._playSample('bell')) return;
    this.door();
  }
  error() {
    this._tone(180, 0.14, 0.07, 'sawtooth', 120);
  }
  pop() {
    this._tone(720, 0.07, 0.04, 'sine', 980);
  }
  coin() {
    this._tone(1400, 0.06, 0.05, 'triangle');
    this._tone(2100, 0.10, 0.04, 'triangle', null, 0.05);
  }
  delivery() {
    this._tone(520, 0.18, 0.06, 'sine');
    this._tone(780, 0.22, 0.05, 'sine', null, 0.14);
    this._noise(0.3, 500, 0.9, 0.03);
  }

  /* ── 손맛 패치: 계산 완료 차임 · 콤보 피치 상승 · 진열 톡 · 확인음 ── */
  _bell(freq, dur, gain, delay = 0) {
    this._tone(freq, dur, gain, 'sine', null, delay);
    this._tone(freq * 2.76, dur * 0.45, gain * 0.32, 'sine', null, delay);   // 종소리 배음
  }
  /* 계산 완료 — 경쾌한 '띠링!'. step 0~4(콤보 단계)만큼 음이 올라간다 */
  checkout(step = 0) {
    if (!this._ok()) return;
    const s = Math.max(0, Math.min(4, step | 0));
    const p = Math.pow(2, (s * 2) / 12);   // 단계마다 온음(2반음) 상승
    this._bell(1318.5 * p, 0.24, 0.085, 0);          // E6
    this._bell(1975.5 * p, 0.34, 0.065, 0.075);      // B6
    if (s > 0) this._bell(2637 * p, 0.26, 0.028, 0.145);
    this._noise(0.16, 5600, 1.6, 0.022, 'highpass');
  }
  /* 진열(매대 배치) — 짧고 경쾌한 '톡/착' */
  place() {
    if (!this._ok()) return;
    this._tone(588, 0.055, 0.055, 'triangle', 430);
    this._noise(0.05, 1900, 1.4, 0.045);
    this._tone(1210, 0.05, 0.02, 'sine', null, 0.035);
  }
  /* 매대 정리·발주 완료 — 짧은 2음 확인 */
  confirm() {
    if (!this._ok()) return;
    this._tone(784, 0.09, 0.055, 'triangle');
    this._tone(1046.5, 0.15, 0.045, 'triangle', null, 0.075);
  }

  startAmbience() {
    if (!this.ctx) return;
    // 냉장고 · 형광등 험
    const t = this.ctx.currentTime;
    const src = this.ctx.createBufferSource();
    src.buffer = this.noiseBuf; src.loop = true;
    const f = this.ctx.createBiquadFilter(); f.type = 'lowpass'; f.frequency.value = 420; f.Q.value = 0.6;
    const g = this.ctx.createGain(); g.gain.value = 0.0;
    g.gain.setTargetAtTime(0.022, t, 1.2);
    src.connect(f).connect(g).connect(this.master);
    src.start(t);
    this.hum = { src, g };
    // 낮은 지속음
    const o = this.ctx.createOscillator(); o.type = 'sine'; o.frequency.value = 58;
    const og = this.ctx.createGain(); og.gain.value = 0.0;
    og.gain.setTargetAtTime(0.012, t, 1.5);
    o.connect(og).connect(this.master); o.start(t);
  }
}
