/**
 * PRO Web Audio API Akustik & Kokpit Ses Motoru (Sıfır İndirme!):
 * - Gerçek Kabin Yalıtımı: Kokpitteyken motor tok & sıcak, dışarıdaki yağmur cama/tavana vuran yumuşak kabin sesi!
 * - Sinyal / Dörtlü mekanik "tik-tak" röle sesi, vites geçiş tıkı, silecek lastiği hışırtısı, çarpışma darbe sesi!
 * - Gerçek Karadeniz dere kenarında şırıl şırıl akan su sesi + toprak çakıl lastik sesi + yayla kuşları + korna!
 */

export class YaylaAudioEngine {
  constructor() {
    this.ctx = null;
    this.muted = false;
    this._initialized = false;

    this.hornActive = false;
    this._hOsc1 = null;
    this._hOsc2 = null;
    this._hGain = null;

    this._masterGain = null;
    this._engOsc1 = null;
    this._engOsc2 = null;
    this._engSub = null;
    this._engFilter = null;
    this._engGain = null;
    this._gravelGain = null;
    this._gravelFilter = null;
    this._rainGain = null;
    this._rainFilter = null;
    this._streamGain = null;
    this._streamFilter = null;
    this._windGain = null;
    this._windFilter = null;

    this._nextBirdTime = 0;
    this._lastBlinkState = false;
    this._lastWiperTickMs = 0;
    this._lastImpactMs = 0;
    this._inCockpit = false;
  }

  _ensureContext() {
    if (!this.ctx) {
      const AudioCtx = window.AudioContext || window.webkitAudioContext;
      if (!AudioCtx) return null;
      this.ctx = new AudioCtx();
    }
    if (this.ctx.state === 'suspended') {
      this.ctx.resume().catch(() => {});
    }
    if (!this._initialized) {
      this._setupContinuousNodes();
    }
    return this.ctx;
  }

  unlock() {
    this._ensureContext();
  }

  _setupContinuousNodes() {
    const ctx = this.ctx;
    if (!ctx || this._initialized) return;
    this._initialized = true;

    const now = ctx.currentTime;
    const master = ctx.createGain();
    master.gain.setValueAtTime(this.muted ? 0 : 1, now);
    master.connect(ctx.destination);
    this._masterGain = master;

    // 1. Çok katmanlı tok 4x4 motor (ana silindir + harmonik + kabin bas titreşimi)
    const engFilter = ctx.createBiquadFilter();
    engFilter.type = 'lowpass';
    engFilter.frequency.setValueAtTime(180, now);
    engFilter.Q.setValueAtTime(1.5, now);

    const engGain = ctx.createGain();
    engGain.gain.setValueAtTime(0.0001, now);

    const osc1 = ctx.createOscillator();
    osc1.type = 'triangle';
    osc1.frequency.setValueAtTime(42, now);

    const osc2 = ctx.createOscillator();
    osc2.type = 'sawtooth';
    osc2.frequency.setValueAtTime(84, now);
    const subGain2 = ctx.createGain();
    subGain2.gain.setValueAtTime(0.24, now);

    const oscSub = ctx.createOscillator();
    oscSub.type = 'sine';
    oscSub.frequency.setValueAtTime(28, now);
    const subGain3 = ctx.createGain();
    subGain3.gain.setValueAtTime(0.35, now);

    osc1.connect(engFilter);
    osc2.connect(subGain2);
    subGain2.connect(engFilter);
    oscSub.connect(subGain3);
    subGain3.connect(engFilter);
    engFilter.connect(engGain);
    engGain.connect(master);

    osc1.start(now);
    osc2.start(now);
    oscSub.start(now);

    this._engOsc1 = osc1;
    this._engOsc2 = osc2;
    this._engSub = oscSub;
    this._engFilter = engFilter;
    this._engGain = engGain;

    // Paylaşımlı prosedürel beyaz gürültü tamponu
    const bufLen = ctx.sampleRate * 2;
    const noiseBuf = ctx.createBuffer(1, bufLen, ctx.sampleRate);
    const data = noiseBuf.getChannelData(0);
    for (let i = 0; i < bufLen; i++) data[i] = Math.random() * 2 - 1;

    // 2. Toprak / Çakıl / Beton Lastik Yolu Sesi
    const noiseSrc = ctx.createBufferSource();
    noiseSrc.buffer = noiseBuf;
    noiseSrc.loop = true;
    const gravelFilter = ctx.createBiquadFilter();
    gravelFilter.type = 'bandpass';
    gravelFilter.frequency.setValueAtTime(1000, now);
    gravelFilter.Q.setValueAtTime(0.85, now);
    const gravelGain = ctx.createGain();
    gravelGain.gain.setValueAtTime(0.0001, now);
    noiseSrc.connect(gravelFilter);
    gravelFilter.connect(gravelGain);
    gravelGain.connect(master);
    noiseSrc.start(now);
    this._gravelFilter = gravelFilter;
    this._gravelGain = gravelGain;

    // 3. Yağmur Sesi (kokpitte cama/tavana vuran daha sıcak/boğuk filtreye geçer!)
    const rainSrc = ctx.createBufferSource();
    rainSrc.buffer = noiseBuf;
    rainSrc.loop = true;
    const rainFilter = ctx.createBiquadFilter();
    rainFilter.type = 'lowpass';
    rainFilter.frequency.setValueAtTime(1600, now);
    const rainGain = ctx.createGain();
    rainGain.gain.setValueAtTime(0.0001, now);
    rainSrc.connect(rainFilter);
    rainFilter.connect(rainGain);
    rainGain.connect(master);
    rainSrc.start(now);
    this._rainFilter = rainFilter;
    this._rainGain = rainGain;

    // 5. Yüksek Hız Rüzgâr & Kabin Hava Akışı Sesi
    const windSrc = ctx.createBufferSource();
    windSrc.buffer = noiseBuf;
    windSrc.loop = true;
    const windFilter = ctx.createBiquadFilter();
    windFilter.type = 'bandpass';
    windFilter.frequency.setValueAtTime(340, now);
    windFilter.Q.setValueAtTime(1.1, now);
    const windGain = ctx.createGain();
    windGain.gain.setValueAtTime(0.0001, now);
    windSrc.connect(windFilter);
    windFilter.connect(windGain);
    windGain.connect(master);
    windSrc.start(now);
    this._windFilter = windFilter;
    this._windGain = windGain;
  }

  setMuted(muted) {
    this.muted = Boolean(muted);
    if (this._masterGain && this.ctx) {
      this._masterGain.gain.setTargetAtTime(this.muted ? 0 : 1, this.ctx.currentTime, 0.04);
    }
    if (this.muted && this.hornActive) this.stop();
  }

  isMuted() {
    return this.muted;
  }

  toggleMute() {
    this.setMuted(!this.muted);
    return this.muted;
  }

  updateDrive({
    rpm = 900,
    speed = 0,
    throttle = 0,
    surface = 'asphalt',
    rainIntensity = 0,
    isNight = false,
    inCockpit = false,
    signalMode = 0,
    wiperActive = false,
    streamProximity = 0,
    stalled = false,
    clutchLug = 0,
  }) {
    this._inCockpit = Boolean(inCockpit);
    if (!this._initialized || !this.ctx || this.ctx.state !== 'running') return;
    const now = this.ctx.currentTime;
    const rpmNorm = Math.max(0, Math.min(1, (rpm - 850) / 4600));
    const speedAbs = Math.abs(speed);

    // 1. Motor: Kokpitteyken yalıtımlı, daha derin ve sıcak kabin tınısı! Stop edince tam sessizlik!
    const lugFlutter = clutchLug > 0.05 ? Math.sin(now * 38) * 5.5 * clutchLug : 0;
    const baseFreq = stalled ? 22 : Math.max(24, 35 + rpmNorm * 90 - clutchLug * 11 + lugFlutter);
    this._engOsc1.frequency.setTargetAtTime(baseFreq, now, 0.05);
    this._engOsc2.frequency.setTargetAtTime(baseFreq * 2.01, now, 0.05);
    this._engSub?.frequency.setTargetAtTime(baseFreq * 0.5, now, 0.05);

    const engCutoff = stalled
      ? 60
      : inCockpit
        ? 118 + rpmNorm * 225 + throttle * 115
        : 165 + rpmNorm * 370 + throttle * 175;
    const engVol = stalled
      ? 0.0001
      : inCockpit
        ? 0.052 + rpmNorm * 0.042 + throttle * 0.025 + clutchLug * 0.015
        : 0.044 + rpmNorm * 0.048 + throttle * 0.028 + clutchLug * 0.015;
    this._engFilter.frequency.setTargetAtTime(engCutoff, now, 0.06);
    this._engGain.gain.setTargetAtTime(engVol, now, 0.07);

    // 2. Lastik / Yol Dokusu Sesi (beton yol dahil yüksek hızda gerçek yol uğultusu, kokpitte alt izolasyon!)
    let gravelVol = 0.0001;
    let gravelFreq = 900;
    if (surface === 'dirt' && speedAbs > 1.2) {
      gravelVol = Math.min(0.055, (speedAbs / 18) * 0.050) * (inCockpit ? 0.65 : 1.0);
      gravelFreq = (inCockpit ? 580 : 920) + speedAbs * 28;
    } else if (surface === 'offroad' && speedAbs > 1.0) {
      gravelVol = Math.min(0.040, (speedAbs / 14) * 0.036) * (inCockpit ? 0.62 : 1.0);
      gravelFreq = (inCockpit ? 360 : 520) + speedAbs * 22;
    } else if (surface === 'asphalt' && speedAbs > 6) {
      gravelVol = Math.min(0.018, ((speedAbs - 6) / 28) * 0.016) * (inCockpit ? 0.85 : 0.6);
      gravelFreq = (inCockpit ? 290 : 480) + speedAbs * 14;
    }
    this._gravelFilter.frequency.setTargetAtTime(gravelFreq, now, 0.08);
    this._gravelGain.gain.setTargetAtTime(gravelVol, now, 0.08);

    // 3. Yağmur Sesi: Kokpitte tavana/ön cama vuran sıcak yalıtımlı yağmur sesi!
    if (this._rainGain && this._rainFilter) {
      const targetRain = rainIntensity > 0.05 ? (0.022 + rainIntensity * 0.058) * (inCockpit ? 0.72 : 1.0) : 0.0001;
      this._rainFilter.frequency.setTargetAtTime(inCockpit ? 640 : 1750, now, 0.12);
      this._rainGain.gain.setTargetAtTime(targetRain, now, 0.14);
    }

    // 4. Rüzgâr Sesi (50+ km/s kabin kenarı hava akışı)
    if (this._windGain && this._windFilter) {
      const wVol = speedAbs > 11 ? Math.min(0.030, ((speedAbs - 11) / 26) * 0.026) * (inCockpit ? 0.55 : 0.85) : 0.0001;
      this._windFilter.frequency.setTargetAtTime(inCockpit ? 260 + speedAbs * 9 : 360 + speedAbs * 14, now, 0.1);
      this._windGain.gain.setTargetAtTime(wVol, now, 0.12);
    }

    // 6. Sinyal / Dörtlü Mekanik Röle "Tik-Tak" Sesi!
    if (signalMode > 0 && !this.muted) {
      const blinkOn = Math.floor(performance.now() / 420) % 2 === 0;
      if (blinkOn !== this._lastBlinkState) {
        this._lastBlinkState = blinkOn;
        this.playBlinkerTick(blinkOn, inCockpit);
      }
    } else {
      this._lastBlinkState = false;
    }

    // 7. Silecek Lastiği Hışırtısı (kokpitte yağmur/kar sileceği çalışırken!)
    if (wiperActive && inCockpit && !this.muted) {
      const nowMs = performance.now();
      if (nowMs - this._lastWiperTickMs > 1420) {
        this._lastWiperTickMs = nowMs;
        this.playWiperSwish();
      }
    }

    // 8. Gündüz sakin veya yavaş sürerken arada yayla kuşu cıvıltısı
    if (!this.muted && !isNight && rainIntensity < 0.3 && speedAbs < 16 && now > this._nextBirdTime) {
      this._nextBirdTime = now + 7 + Math.random() * 11;
      this._playBirdChirp(now, inCockpit ? 0.35 : 1.0);
    }
  }

  playBlinkerTick(isHighTick = true, inCockpit = false) {
    if (this.muted || !this.ctx || this.ctx.state !== 'running' || !this._masterGain) return;
    const now = this.ctx.currentTime;
    const osc = this.ctx.createOscillator();
    const g = this.ctx.createGain();
    osc.type = 'triangle';
    osc.frequency.setValueAtTime(isHighTick ? 1180 : 880, now);
    osc.frequency.exponentialRampToValueAtTime(isHighTick ? 420 : 320, now + 0.018);
    const vol = inCockpit ? 0.075 : 0.025;
    g.gain.setValueAtTime(0.0001, now);
    g.gain.exponentialRampToValueAtTime(vol, now + 0.003);
    g.gain.exponentialRampToValueAtTime(0.0001, now + 0.024);
    osc.connect(g);
    g.connect(this._masterGain);
    osc.start(now);
    osc.stop(now + 0.03);
  }

  playShiftClick() {
    if (this.muted || !this.ctx || this.ctx.state !== 'running' || !this._masterGain) return;
    const now = this.ctx.currentTime;
    const osc = this.ctx.createOscillator();
    const g = this.ctx.createGain();
    osc.type = 'sine';
    osc.frequency.setValueAtTime(210, now);
    osc.frequency.exponentialRampToValueAtTime(75, now + 0.055);
    const vol = this._inCockpit ? 0.095 : 0.04;
    g.gain.setValueAtTime(0.0001, now);
    g.gain.exponentialRampToValueAtTime(vol, now + 0.006);
    g.gain.exponentialRampToValueAtTime(0.0001, now + 0.065);
    osc.connect(g);
    g.connect(this._masterGain);
    osc.start(now);
    osc.stop(now + 0.075);
  }

  playStallClunk() {
    if (this.muted || !this.ctx || this.ctx.state !== 'running' || !this._masterGain) return;
    const now = this.ctx.currentTime;
    const osc = this.ctx.createOscillator();
    const g = this.ctx.createGain();
    osc.type = 'triangle';
    osc.frequency.setValueAtTime(74, now);
    osc.frequency.exponentialRampToValueAtTime(24, now + 0.24);
    g.gain.setValueAtTime(0.0001, now);
    g.gain.exponentialRampToValueAtTime(this._inCockpit ? 0.14 : 0.09, now + 0.02);
    g.gain.exponentialRampToValueAtTime(0.0001, now + 0.26);
    osc.connect(g);
    g.connect(this._masterGain);
    osc.start(now);
    osc.stop(now + 0.28);
  }

  playStarterCrank() {
    if (this.muted) return;
    const ctx = this._ensureContext();
    if (!ctx || !this._masterGain) return;
    const now = ctx.currentTime;
    // 3 marş darbesi + motor ateşleme sesi
    for (let i = 0; i < 3; i++) {
      const t0 = now + i * 0.11;
      const osc = ctx.createOscillator();
      const g = ctx.createGain();
      osc.type = 'sawtooth';
      osc.frequency.setValueAtTime(115 + i * 16, t0);
      osc.frequency.exponentialRampToValueAtTime(82 + i * 12, t0 + 0.085);
      g.gain.setValueAtTime(0.0001, t0);
      g.gain.exponentialRampToValueAtTime(0.075, t0 + 0.015);
      g.gain.exponentialRampToValueAtTime(0.0001, t0 + 0.095);
      osc.connect(g);
      g.connect(this._masterGain);
      osc.start(t0);
      osc.stop(t0 + 0.105);
    }
    const rev = ctx.createOscillator();
    const rg = ctx.createGain();
    rev.type = 'triangle';
    rev.frequency.setValueAtTime(52, now + 0.30);
    rev.frequency.exponentialRampToValueAtTime(92, now + 0.44);
    rev.frequency.exponentialRampToValueAtTime(42, now + 0.62);
    rg.gain.setValueAtTime(0.0001, now + 0.30);
    rg.gain.exponentialRampToValueAtTime(0.11, now + 0.38);
    rg.gain.exponentialRampToValueAtTime(0.0001, now + 0.64);
    rev.connect(rg);
    rg.connect(this._masterGain);
    rev.start(now + 0.30);
    rev.stop(now + 0.66);
  }

  playWiperSwish() {
    if (this.muted || !this.ctx || this.ctx.state !== 'running' || !this._masterGain) return;
    const now = this.ctx.currentTime;
    const osc = this.ctx.createOscillator();
    const filt = this.ctx.createBiquadFilter();
    const g = this.ctx.createGain();
    osc.type = 'sawtooth';
    osc.frequency.setValueAtTime(140, now);
    osc.frequency.linearRampToValueAtTime(220, now + 0.14);
    filt.type = 'bandpass';
    filt.frequency.setValueAtTime(420, now);
    filt.Q.setValueAtTime(2.0, now);
    g.gain.setValueAtTime(0.0001, now);
    g.gain.exponentialRampToValueAtTime(0.016, now + 0.06);
    g.gain.exponentialRampToValueAtTime(0.0001, now + 0.19);
    osc.connect(filt);
    filt.connect(g);
    g.connect(this._masterGain);
    osc.start(now);
    osc.stop(now + 0.21);
  }

  playImpactThud(strength = 0.5) {
    if (this.muted || !this.ctx || this.ctx.state !== 'running' || !this._masterGain) return;
    const nowMs = performance.now();
    if (nowMs - this._lastImpactMs < 180) return;
    this._lastImpactMs = nowMs;

    const now = this.ctx.currentTime;
    const s = Math.max(0.15, Math.min(1, strength));
    const osc = this.ctx.createOscillator();
    const g = this.ctx.createGain();
    osc.type = 'triangle';
    osc.frequency.setValueAtTime(125 + s * 45, now);
    osc.frequency.exponentialRampToValueAtTime(34, now + 0.16);
    g.gain.setValueAtTime(0.0001, now);
    g.gain.exponentialRampToValueAtTime(0.14 + s * 0.18, now + 0.008);
    g.gain.exponentialRampToValueAtTime(0.0001, now + 0.18);
    osc.connect(g);
    g.connect(this._masterGain);
    osc.start(now);
    osc.stop(now + 0.20);
  }

  _playBirdChirp(startTime, scale = 1.0) {
    if (!this.ctx || !this._masterGain) return;
    const osc = this.ctx.createOscillator();
    const g = this.ctx.createGain();
    osc.type = 'sine';
    const base = 2400 + Math.random() * 900;
    osc.frequency.setValueAtTime(base, startTime);
    osc.frequency.exponentialRampToValueAtTime(base * 1.38, startTime + 0.07);
    osc.frequency.exponentialRampToValueAtTime(base * 0.92, startTime + 0.16);
    g.gain.setValueAtTime(0.0001, startTime);
    g.gain.exponentialRampToValueAtTime(0.018 * scale, startTime + 0.03);
    g.gain.exponentialRampToValueAtTime(0.0001, startTime + 0.18);
    osc.connect(g);
    g.connect(this._masterGain);
    osc.start(startTime);
    osc.stop(startTime + 0.2);
  }

  start() {
    if (this.hornActive || this.muted) return;
    const ctx = this._ensureContext();
    if (!ctx) return;

    const now = ctx.currentTime;
    const filter = ctx.createBiquadFilter();
    filter.type = 'bandpass';
    filter.frequency.setValueAtTime(this._inCockpit ? 580 : 760, now);
    filter.Q.setValueAtTime(1.1, now);

    const gain = ctx.createGain();
    gain.gain.setValueAtTime(0.0001, now);
    gain.gain.exponentialRampToValueAtTime(this._inCockpit ? 0.11 : 0.15, now + 0.035);

    const osc1 = ctx.createOscillator();
    osc1.type = 'sawtooth';
    osc1.frequency.setValueAtTime(410, now);
    const osc2 = ctx.createOscillator();
    osc2.type = 'sawtooth';
    osc2.frequency.setValueAtTime(515, now);

    osc1.connect(filter);
    osc2.connect(filter);
    filter.connect(gain);
    gain.connect(this._masterGain || ctx.destination);

    osc1.start(now);
    osc2.start(now);

    this._hOsc1 = osc1;
    this._hOsc2 = osc2;
    this._hGain = gain;
    this.hornActive = true;
  }

  stop() {
    if (!this.hornActive || !this.ctx) return;
    const now = this.ctx.currentTime;
    const gain = this._hGain;
    const osc1 = this._hOsc1;
    const osc2 = this._hOsc2;

    this.hornActive = false;
    this._hOsc1 = null;
    this._hOsc2 = null;
    this._hGain = null;

    try {
      gain.gain.cancelScheduledValues(now);
      gain.gain.setValueAtTime(Math.max(0.0001, gain.gain.value), now);
      gain.gain.exponentialRampToValueAtTime(0.0001, now + 0.07);
      osc1.stop(now + 0.08);
      osc2.stop(now + 0.08);
    } catch {}
  }

  beep(distanceMeters = 0, durationSec = 0.24) {
    if (this.muted) return;
    const ctx = this._ensureContext();
    if (!ctx || distanceMeters > 450) return;

    const vol = Math.max(0.015, (this._inCockpit ? 0.10 : 0.14) * (1 - distanceMeters / 480));
    const now = ctx.currentTime;
    const filter = ctx.createBiquadFilter();
    filter.type = 'bandpass';
    filter.frequency.setValueAtTime(this._inCockpit ? 580 : 740, now);
    filter.Q.setValueAtTime(1.2, now);

    const gain = ctx.createGain();
    gain.gain.setValueAtTime(0.0001, now);
    gain.gain.exponentialRampToValueAtTime(vol, now + 0.03);
    gain.gain.setValueAtTime(vol, now + durationSec);
    gain.gain.exponentialRampToValueAtTime(0.0001, now + durationSec + 0.07);

    const osc1 = ctx.createOscillator();
    osc1.type = 'sawtooth';
    osc1.frequency.setValueAtTime(430, now);
    const osc2 = ctx.createOscillator();
    osc2.type = 'sawtooth';
    osc2.frequency.setValueAtTime(540, now);

    osc1.connect(filter);
    osc2.connect(filter);
    filter.connect(gain);
    gain.connect(this._masterGain || ctx.destination);

    osc1.start(now);
    osc2.start(now);
    osc1.stop(now + durationSec + 0.08);
    osc2.stop(now + durationSec + 0.08);
  }
}

export { YaylaAudioEngine as HornAudio };
