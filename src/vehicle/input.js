/**
 * PRO SÜRÜŞ KONTROL MOTORU — Klavye + Xbox Kolu + Direksiyon Seti (G29 / G920 / T300 / Rampage / Snopy)
 *
 * ÇÖZÜLEN KRİTİK SORUNLAR:
 * 1. Otomatik Sıfır-Noktası Pedal Kalibrasyonu (_axisRest):
 *    - Gazı bırakınca geri gitme ve takılı kalan gaz/fren sorunu tamamen biter!
 *    - Ayrı pedallar (+1 -> -1 veya -1 -> +1) ve Birleşik Pedal (tek eksen) otomatik algılanır.
 * 2. Klavye Takılı Kalma Koruması:
 *    - Pencere odağı değişince, sağ tıklanınca veya butona tıklanınca takılı kalan tuşlar anında temizlenir.
 * 3. Manuel Vites + Debriyaj + H-Vites + Özel Tuş & Eksen Atama:
 *    - Her buton ("Tuşa Bas...") ve her pedal ekseni ("Pedala Bas...") tek tıkla atanıp kaydedilir.
 * 4. Dengeli & Abartısız Çift-Motorlu Titreşim (dual-rumble + hapticActuators):
 *    - Yüzey dokusu (toprak çakıl, çayır, yüksek hız beton) + olay darbeleri (vites, düşüş, drift).
 */

import { WheelHapticsController } from './wheelHaptics.js';

const SETTINGS_KEY = 'trabzon_yayla_controls_v3';

export const DEFAULT_BINDINGS = {
  handbrake: 0,    // A
  highBeam: 1,     // B — Selektör (Uzun Far)
  camera: 3,       // Y
  shiftDown: 4,    // LB / Sol Kulakçık
  shiftUp: 5,      // RB / Sağ Kulakçık
  reset: 8,        // View / Back
  horn: 10,        // L3
  lights: 12,      // D-Pad Yukarı
  hazard: 13,      // D-Pad Aşağı
  signalLeft: 14,  // D-Pad Sol
  signalRight: 15, // D-Pad Sağ
  clutchBtn: -1,   // İsteğe bağlı debriyaj tuşu
  hGear1: -1,
  hGear2: -1,
  hGear3: -1,
  hGear4: -1,
  hGear5: -1,
  hGearR: -1,
};

// Direksiyon Seti (Logitech G29/G920/G27 vb.) için güvenli varsayılanlar:
// Tuş 12-18 H-Vites 1-6/R için ayrıldığı için far/sinyal/dörtlü ASLA 12-18'e atanmaz!
export const DEFAULT_WHEEL_BINDINGS = {
  handbrake: 0,
  highBeam: 1,     // Selektör (Uzun Far)
  lights: 2,       // Farlar
  camera: 3,       // Kamera
  shiftUp: 4,      // Sağ Kulakçık
  shiftDown: 5,    // Sol Kulakçık
  reset: 8,
  horn: 10,
  hazard: -1,
  signalLeft: -1,
  signalRight: -1,
  clutchBtn: -1,
  hGear1: -1,
  hGear2: -1,
  hGear3: -1,
  hGear4: -1,
  hGear5: -1,
  hGearR: -1,
};

const H_GEAR_KEYS = ['hGear1', 'hGear2', 'hGear3', 'hGear4', 'hGear5', 'hGearR'];

export const DEFAULT_CONTROL_SETTINGS = {
  profile: 'gamepad',          // 'gamepad' (Xbox) | 'wheel' (Direksiyon Seti)
  transmissionMode: 'auto',    // 'auto' | 'manual' | 'manual_clutch'
  pedalMode: 'auto',           // 'auto' | 'separate' | 'combined'
  steerAxis: 0,
  throttleAxis: 2,
  brakeAxis: 3,
  clutchAxis: -1,              // -1 = kapalı / yok (ör: G29 debriyaj genelde Eksen 5 veya 1)
  invertPedals: true,
  deadzone: 0.08,
  steerSensitivity: 1.0,
  vibrationStrength: 0.55,     // Varsayılan %55 — hissedilir ama abartısız!
  mobileUiMode: 'auto',        // 'auto' | 'on' | 'off'
  mobileSteerMode: 'wheel',    // 'wheel' | 'buttons' | 'tilt'
  mobileClutchSide: 'left',    // 'left' | 'right'
  pedalSensitivity: 1.0,       // 0.50 .. 1.80 hassas analog pedal eğrisi
  clutchBitePoint: 0.52,       // 0.35 .. 0.70 kavrama noktası
  clutchStallEnabled: true,    // Manuel+Debriyaj modunda gerçekçi stop etme
  axisRest: {},                // Kalibre edilmiş serbest eksen değerleri { "0": 0, "2": 1, "3": 1, ... }
  axisDir: {},                 // Basma yönü { "throttle": -1, "brake": -1, "clutch": -1 }
  bindings: { ...DEFAULT_BINDINGS },
};

export class VehicleInput {
  constructor(callbacks = {}) {
    this.keys = new Set();
    this.callbacks = callbacks;
    this.settings = this._loadSettings();

    this.gamepadConnected = false;
    this.gamepadName = '';
    this._prevBtnDown = {};
    this._autoCalibratedPadId = null;

    // Canlı yakalama modu (Tuş Atama / Pedal Eksen Algılama)
    this._captureButtonTarget = null;
    this._captureButtonCb = null;
    this._captureButtonBaseline = null;
    this._captureAxisTarget = null;
    this._captureAxisCb = null;
    this._captureAxisBaseline = null;

    // Titreşim zamanlayıcıları & WebHID Direksiyon Motor Sürücüsü
    this._lastSurfaceRumbleMs = 0;
    this._eventRumbleUntilMs = 0;
    this.wheelHaptics = new WheelHapticsController();

    // Dokunmatik Mobil Kontrol Giriş Kanalı (çoklu dokunma + hassas analog pedallar)
    this.touchState = {
      active: false,
      throttle: 0,
      brake: 0,
      clutch: 0,
      steer: 0,
      handbrake: false,
      horn: false,
      highBeam: false,
    };

    this._onKeyDown = (e) => {
      const tag = document.activeElement?.tagName;
      if (tag === 'INPUT' || tag === 'TEXTAREA' || tag === 'SELECT' || document.activeElement?.isContentEditable) {
        return;
      }
      if (['ArrowUp', 'ArrowDown', 'ArrowLeft', 'ArrowRight', 'Space', 'PageUp', 'PageDown'].includes(e.code)) {
        e.preventDefault();
      }
      if (!e.repeat) {
        if (e.code === 'KeyC') this.callbacks.onCameraToggle?.();
        if (e.code === 'KeyR') this.callbacks.onResetToRoad?.();
        if (e.code === 'KeyM') this.callbacks.onMinimapToggle?.();
        if (e.code === 'KeyL') this.callbacks.onLightsToggle?.();
        if (e.code === 'KeyT') this.callbacks.onTimeCycle?.();
        if (e.code === 'KeyF') this.callbacks.onFogCycle?.();
        if (e.code === 'KeyP') this.callbacks.onPhotoModeToggle?.();
        if (e.code === 'KeyQ') this.callbacks.onSignalLeft?.();
        if (e.code === 'KeyE') this.callbacks.onSignalRight?.();
        if (e.code === 'KeyX') this.callbacks.onHazardToggle?.();
        if (e.code === 'ShiftLeft' || e.code === 'PageUp') this.callbacks.onShiftUp?.();
        if (e.code === 'ControlLeft' || e.code === 'PageDown') this.callbacks.onShiftDown?.();
        if (e.code === 'Enter') this.callbacks.onStarter?.();
      }
      this.keys.add(e.code);
    };

    this._onKeyUp = (e) => {
      this.keys.delete(e.code);
    };

    this._clearKeys = () => {
      this.keys.clear();
    };

    this._onPointerDown = (e) => {
      const el = e.target;
      if (el && el.closest && el.closest('button, input, select, textarea, a, #convoyPanel, #yaylaPanel, #controlsPanel')) {
        // UI etkileşiminde basılı kalmış klavye gaz/yön tuşlarını temizle (takılı kalma biter!)
        this.keys.clear();
      }
    };

    this._onVisibility = () => {
      if (document.hidden) this.keys.clear();
    };

    this._onGamepadConnected = (e) => {
      const pad = e.gamepad;
      this.gamepadConnected = true;
      this.gamepadName = pad?.id || 'Oyun Kolu';
      if (/wheel|g29|g920|g27|g923|thrustmaster|fanatec|driving force|rampage|snopy|v900|v902|moza|hori/i.test(this.gamepadName)) {
        if (this.settings.profile !== 'wheel') {
          this.setProfile('wheel');
        }
      }
      if (pad) this._autoCalibrateRest(pad, false);
      this.callbacks.onGamepadChange?.(true, this.gamepadName);
    };

    this._onGamepadDisconnected = () => {
      const active = this._getActiveGamepad();
      this.gamepadConnected = Boolean(active);
      this.gamepadName = active?.id || '';
      this._autoCalibratedPadId = active ? active.id : null;
      this.callbacks.onGamepadChange?.(this.gamepadConnected, this.gamepadName);
    };

    window.addEventListener('keydown', this._onKeyDown);
    window.addEventListener('keyup', this._onKeyUp);
    window.addEventListener('blur', this._clearKeys);
    window.addEventListener('contextmenu', this._clearKeys);
    window.addEventListener('pointerdown', this._onPointerDown);
    document.addEventListener('visibilitychange', this._onVisibility);
    window.addEventListener('gamepadconnected', this._onGamepadConnected);
    window.addEventListener('gamepaddisconnected', this._onGamepadDisconnected);
  }

  _sanitizeBindings(bindings, profile) {
    const out = { ...(profile === 'wheel' ? DEFAULT_WHEEL_BINDINGS : DEFAULT_BINDINGS), ...(bindings || {}) };
    // Direksiyon profilinde eski Xbox D-Pad 12-15 (G29 H-Vites 1-4!) çakışmasını otomatik temizle
    if (profile === 'wheel') {
      if (out.lights >= 12 && out.lights <= 18) out.lights = 2;
      if (out.hazard >= 12 && out.hazard <= 18) out.hazard = -1;
      if (out.signalLeft >= 12 && out.signalLeft <= 18) out.signalLeft = -1;
      if (out.signalRight >= 12 && out.signalRight <= 18) out.signalRight = -1;
    }
    // H-Vites yuvalarına atanmış herhangi bir tuş başka bir işlevle (far vb.) çakışıyorsa diğerini temizle
    const usedByH = new Set();
    for (const hk of H_GEAR_KEYS) {
      if (out[hk] >= 0) usedByH.add(out[hk]);
    }
    for (const k of Object.keys(out)) {
      if (!H_GEAR_KEYS.includes(k) && out[k] >= 0 && usedByH.has(out[k])) {
        out[k] = -1;
      }
    }
    return out;
  }

  _loadSettings() {
    try {
      const saved = JSON.parse(localStorage.getItem(SETTINGS_KEY) || 'null');
      if (saved && typeof saved === 'object') {
        const profile = saved.profile || DEFAULT_CONTROL_SETTINGS.profile;
        return {
          ...DEFAULT_CONTROL_SETTINGS,
          ...saved,
          profile,
          axisRest: { ...(saved.axisRest || {}) },
          axisDir: { ...(saved.axisDir || {}) },
          bindings: this._sanitizeBindings(saved.bindings, profile),
        };
      }
    } catch {}
    return {
      ...DEFAULT_CONTROL_SETTINGS,
      axisRest: {},
      axisDir: {},
      bindings: { ...DEFAULT_BINDINGS },
    };
  }

  setProfile(profile) {
    const clean = profile === 'wheel' ? 'wheel' : 'gamepad';
    const nextBindings = this._sanitizeBindings(this.settings.bindings, clean);
    this.updateSettings({
      profile: clean,
      deadzone: clean === 'wheel' ? 0.03 : 0.08,
      bindings: nextBindings,
    });
  }

  updateSettings(partial) {
    this.settings = {
      ...this.settings,
      ...partial,
      axisRest: partial.axisRest ? { ...partial.axisRest } : this.settings.axisRest,
      axisDir: partial.axisDir ? { ...partial.axisDir } : this.settings.axisDir,
      bindings: partial.bindings ? { ...this.settings.bindings, ...partial.bindings } : this.settings.bindings,
    };
    try {
      localStorage.setItem(SETTINGS_KEY, JSON.stringify(this.settings));
    } catch {}
  }

  setBinding(actionKey, btnIndex) {
    const next = { ...this.settings.bindings };
    // Aynı tuş başka bir eylemde varsa otomatik temizle -> Vites 1 ile Far asla çakışmaz!
    if (btnIndex >= 0) {
      for (const k of Object.keys(next)) {
        if (k !== actionKey && next[k] === btnIndex) {
          next[k] = -1;
        }
      }
    }
    next[actionKey] = btnIndex;
    this.updateSettings({ bindings: next });
  }

  resetDefaultBindings() {
    const base = this.settings.profile === 'wheel' ? DEFAULT_WHEEL_BINDINGS : DEFAULT_BINDINGS;
    this.updateSettings({ bindings: { ...base } });
  }

  getSettings() {
    const base = this.settings.profile === 'wheel' ? DEFAULT_WHEEL_BINDINGS : DEFAULT_BINDINGS;
    return {
      ...this.settings,
      axisRest: { ...(this.settings.axisRest || {}) },
      axisDir: { ...(this.settings.axisDir || {}) },
      bindings: { ...base, ...(this.settings.bindings || {}) },
    };
  }

  _getActiveGamepad() {
    if (!navigator.getGamepads) return null;
    const pads = navigator.getGamepads();
    for (let i = 0; i < pads.length; i++) {
      if (pads[i] && pads[i].connected) return pads[i];
    }
    return null;
  }

  /**
   * Pedalların ve direksiyonun o anki serbest (basılı olmayan) sıfır noktasını kaydeder!
   * Gazı bırakınca geri gitme ve takılı kalma sorununu kökünden çözer.
   */
  _autoCalibrateRest(pad, forceOverwrite = false) {
    if (!pad || !pad.axes) return;
    if (!forceOverwrite && this._autoCalibratedPadId === pad.id && Object.keys(this.settings.axisRest || {}).length > 0) {
      return;
    }
    this._autoCalibratedPadId = pad.id;
    const rest = forceOverwrite ? {} : { ...(this.settings.axisRest || {}) };
    for (let i = 0; i < pad.axes.length; i++) {
      if (forceOverwrite || rest[String(i)] === undefined) {
        rest[String(i)] = Number((pad.axes[i] || 0).toFixed(3));
      }
    }
    this.updateSettings({ axisRest: rest });
  }

  calibratePedalsNow() {
    const pad = this._getActiveGamepad();
    if (!pad) return false;
    this._autoCalibrateRest(pad, true);
    return true;
  }

  /**
   * Bir sonraki basılan Gamepad/Direksiyon tuşunu yakalar ve ilgili işleve atar!
   */
  startCaptureButton(actionKey, onDone) {
    const pad = this._getActiveGamepad();
    this._captureAxisTarget = null;
    this._captureButtonTarget = actionKey;
    this._captureButtonCb = onDone;
    this._captureButtonBaseline = pad
      ? Array.from(pad.buttons || []).map((b) => Boolean(b?.pressed))
      : [];
  }

  cancelCapture() {
    this._captureButtonTarget = null;
    this._captureButtonCb = null;
    this._captureAxisTarget = null;
    this._captureAxisCb = null;
  }

  /**
   * Bir sonraki basılan Pedal / Direksiyon eksenini + yönünü otomatik algılar!
   */
  startCaptureAxis(targetKey, onDone) {
    const pad = this._getActiveGamepad();
    this._captureButtonTarget = null;
    this._captureAxisTarget = targetKey; // 'steer' | 'throttle' | 'brake' | 'clutch'
    this._captureAxisCb = onDone;
    this._captureAxisBaseline = pad
      ? Array.from(pad.axes || []).map((v) => Number(v) || 0)
      : [];
  }

  getGamepadDebugState() {
    const pad = this._getActiveGamepad();
    if (!pad) return { connected: false, name: '', axes: [], pressedButtons: [] };
    const pressedButtons = [];
    for (let i = 0; i < (pad.buttons?.length || 0); i++) {
      if (pad.buttons[i]?.pressed) pressedButtons.push(i);
    }
    return {
      connected: true,
      name: pad.id || 'Oyun Kolu',
      axes: Array.from(pad.axes || []).slice(0, 8).map((v) => Number((v || 0).toFixed(2))),
      pressedButtons,
    };
  }

  setTouchState(patch) {
    if (!patch) return;
    Object.assign(this.touchState, patch);
  }

  vibratePhone(ms = 14) {
    const scale = this.settings.vibrationStrength ?? 0.55;
    if (scale <= 0.01) return;
    try {
      if (typeof navigator !== 'undefined' && typeof navigator.vibrate === 'function') {
        navigator.vibrate(Math.max(6, Math.round(ms * Math.max(0.45, scale))));
      }
    } catch {}
  }

  async connectWheelHaptics() {
    return this.wheelHaptics.requestConnect();
  }

  getWheelHapticsStatus() {
    return this.wheelHaptics.getStatus();
  }

  _playHaptic(weak, strong, durationMs) {
    const w = Math.max(0, Math.min(1, weak));
    const s = Math.max(0, Math.min(1, strong));
    // 1. WebHID Direksiyon Seti Gerçek Motor Titreşimi / FFB
    if (this.wheelHaptics?.connected) {
      this.wheelHaptics.pulse(w, s, durationMs);
    }
    // 2. Standart Gamepad dual-rumble (Xbox / PS kolları + destekleyen direksiyonlar)
    if (!navigator.getGamepads) return;
    const pads = navigator.getGamepads();
    for (let i = 0; i < pads.length; i++) {
      const pad = pads[i];
      if (!pad || !pad.connected) continue;
      const act = pad.vibrationActuator;
      if (act && typeof act.playEffect === 'function') {
        act
          .playEffect('dual-rumble', {
            startDelay: 0,
            duration: durationMs,
            weakMagnitude: w,
            strongMagnitude: s,
          })
          .catch(() => {});
        continue;
      }
      const hap = pad.hapticActuators?.[0];
      if (hap && typeof hap.pulse === 'function') {
        hap.pulse(Math.max(w, s), durationMs).catch(() => {});
      }
    }
  }

  /**
   * Kısa, temiz olay darbesi (vites tıkı, yoldan düşüş, el freni drift, test).
   */
  rumble(strength = 0.28, durationMs = 80) {
    const scale = this.settings.vibrationStrength ?? 0.55;
    if (scale <= 0.01) return;
    const now = performance.now();
    this._eventRumbleUntilMs = Math.max(this._eventRumbleUntilMs, now + durationMs + 40);
    const weak = Math.min(0.85, strength * scale);
    const strong = Math.min(0.65, strength * scale * 0.65);
    this._playHaptic(weak, strong, durationMs);
  }

  /**
   * Yüzey dokusuna göre abartısız, doğal yol hissi (toprak çakıl, çayır, hızlı beton; durunca 0!).
   */
  rumbleSurface(weakBase = 0, strongBase = 0) {
    const scale = this.settings.vibrationStrength ?? 0.55;
    if (scale <= 0.01) return;
    if (weakBase < 0.015 && strongBase < 0.015) return;
    const now = performance.now();
    if (now < this._eventRumbleUntilMs) return;
    if (now - this._lastSurfaceRumbleMs < 115) return;
    this._lastSurfaceRumbleMs = now;
    this._playHaptic(
      Math.min(0.55, weakBase * scale),
      Math.min(0.38, strongBase * scale),
      125
    );
  }

  /**
   * Sıfır-noktasına göre akıllı pedal okuma:
   * - Eksen serbest konumdaysa (rest ± 0.055) KESİNLİKLE 0 döndürür!
   * - Hem +1->-1, hem -1->+1, hem de 0->±1 eksenlerde kusursuz 0..1 verir.
   */
  _readSinglePedal(pad, axisIdx, dirKey) {
    if (axisIdx < 0 || axisIdx >= pad.axes.length) return 0;
    const raw = Number(pad.axes[axisIdx]) || 0;
    const restMap = this.settings.axisRest || {};
    const hasRest = restMap[String(axisIdx)] !== undefined;
    const rest = hasRest ? restMap[String(axisIdx)] : this.settings.invertPedals ? 1.0 : -1.0;

    // Serbest konumda takılma veya yanlış geri vites sıfır!
    const delta = raw - rest;
    if (Math.abs(delta) < 0.055) return 0;

    let expectedDir = this.settings.axisDir?.[dirKey];
    if (!expectedDir) {
      if (rest > 0.45) expectedDir = -1;
      else if (rest < -0.45) expectedDir = 1;
      else expectedDir = this.settings.invertPedals ? -1 : 1;
    }

    // Sadece pedalın basılma yönündeki hareketi say!
    const moved = delta * expectedDir;
    if (moved <= 0.05) return 0;

    const fullTravel = Math.max(0.55, expectedDir < 0 ? rest - -1.0 : 1.0 - rest);
    const norm = (moved - 0.05) / Math.max(0.4, fullTravel - 0.05);
    return Math.max(0, Math.min(1, norm));
  }

  _readWheelPedals(pad) {
    const cfg = this.settings;
    const restMap = cfg.axisRest || {};
    const sameAxis = cfg.throttleAxis === cfg.brakeAxis;
    const thRest = restMap[String(cfg.throttleAxis)];
    const isCombined =
      cfg.pedalMode === 'combined' ||
      (cfg.pedalMode === 'auto' && (sameAxis || (thRest !== undefined && Math.abs(thRest) < 0.35 && cfg.brakeAxis === cfg.throttleAxis)));

    let throttle = 0;
    let brake = 0;
    let clutch = 0;

    if (isCombined && cfg.throttleAxis >= 0 && cfg.throttleAxis < pad.axes.length) {
      const raw = Number(pad.axes[cfg.throttleAxis]) || 0;
      const rest = thRest !== undefined ? thRest : 0;
      const d = raw - rest;
      const gasSign = cfg.invertPedals ? -1 : 1;
      if (d * gasSign > 0.06) {
        throttle = Math.min(1, (d * gasSign - 0.06) / 0.90);
      } else if (d * -gasSign > 0.06) {
        brake = Math.min(1, (d * -gasSign - 0.06) / 0.90);
      }
    } else {
      throttle = this._readSinglePedal(pad, cfg.throttleAxis, 'throttle');
      brake = this._readSinglePedal(pad, cfg.brakeAxis, 'brake');
    }

    if (cfg.clutchAxis >= 0 && cfg.clutchAxis < pad.axes.length) {
      clutch = this._readSinglePedal(pad, cfg.clutchAxis, 'clutch');
    }

    return { throttle, brake, clutch };
  }

  _isBoundPressed(pad, actionKey) {
    const idx = this.settings.bindings?.[actionKey];
    if (idx === undefined || idx < 0 || idx >= (pad.buttons?.length || 0)) return false;
    return Boolean(pad.buttons[idx]?.pressed);
  }

  _checkRisingEdge(pad, actionKey, callback) {
    const down = this._isBoundPressed(pad, actionKey);
    if (down && !this._prevBtnDown[actionKey]) {
      callback?.();
    }
    this._prevBtnDown[actionKey] = down;
  }

  getDroneMove() {
    let fwd = 0;
    let right = 0;
    let up = 0;
    if (this.keys.has('KeyW') || this.keys.has('ArrowUp')) fwd += 1;
    if (this.keys.has('KeyS') || this.keys.has('ArrowDown')) fwd -= 1;
    if (this.keys.has('KeyD') || this.keys.has('ArrowRight')) right += 1;
    if (this.keys.has('KeyA') || this.keys.has('ArrowLeft')) right -= 1;
    if (this.keys.has('Space')) up += 1;
    if (this.keys.has('ShiftLeft') || this.keys.has('ShiftRight')) up -= 1;
    return { fwd, right, up };
  }

  poll() {
    let throttle = 0;
    let brake = 0;
    let clutch = 0;
    let steer = 0;
    let handbrake = false;
    let horn = false;
    let highBeam = false;
    let lookX = 0;
    let lookY = 0;
    let hShifterGear = null; // null = H-vites bağlı/aktif değil, 0='N', -1='R', 1..5='1'..'5'

    // 1. Klavye
    if (this.keys.has('KeyW') || this.keys.has('ArrowUp')) throttle = 1;
    if (this.keys.has('KeyS') || this.keys.has('ArrowDown')) brake = 1;
    if (this.keys.has('KeyA') || this.keys.has('ArrowLeft')) steer -= 1;
    if (this.keys.has('KeyD') || this.keys.has('ArrowRight')) steer += 1;
    if (this.keys.has('Space')) handbrake = true;
    if (this.keys.has('KeyH')) horn = true;
    if (this.keys.has('KeyG')) highBeam = true;
    if (this.keys.has('KeyV')) clutch = 1;

    // 2. Xbox Kolu veya Direksiyon Seti
    const pad = this._getActiveGamepad();
    if (pad) {
      if (!this.gamepadConnected) {
        this.gamepadConnected = true;
        this.gamepadName = pad.id || 'Oyun Kolu';
        this.callbacks.onGamepadChange?.(true, this.gamepadName);
      }
      this._autoCalibrateRest(pad, false);

      // A) Tuş Atama Yakalama Modu
      if (this._captureButtonTarget) {
        for (let i = 0; i < (pad.buttons?.length || 0); i++) {
          const isDown = Boolean(pad.buttons[i]?.pressed);
          const wasDown = Boolean(this._captureButtonBaseline?.[i]);
          if (isDown && !wasDown) {
            const key = this._captureButtonTarget;
            const cb = this._captureButtonCb;
            this._captureButtonTarget = null;
            this._captureButtonCb = null;
            this.setBinding(key, i);
            this._prevBtnDown[key] = true;
            cb?.(key, i);
            break;
          }
        }
        return { throttle: 0, brake: 0, clutch: 0, steer: 0, handbrake: false, horn: false, lookX: 0, lookY: 0, hShifterGear: null };
      }

      // B) Pedal / Direksiyon Ekseni Algılama Modu
      if (this._captureAxisTarget) {
        let bestIdx = -1;
        let bestDelta = 0.34;
        let bestDir = 0;
        for (let i = 0; i < (pad.axes?.length || 0); i++) {
          const base = this._captureAxisBaseline?.[i] ?? 0;
          const cur = Number(pad.axes[i]) || 0;
          const d = cur - base;
          if (Math.abs(d) > bestDelta) {
            bestDelta = Math.abs(d);
            bestIdx = i;
            bestDir = Math.sign(d);
          }
        }
        if (bestIdx >= 0) {
          const target = this._captureAxisTarget;
          const cb = this._captureAxisCb;
          const baseVal = Number((this._captureAxisBaseline?.[bestIdx] ?? 0).toFixed(3));
          this._captureAxisTarget = null;
          this._captureAxisCb = null;
          const nextRest = { ...(this.settings.axisRest || {}), [String(bestIdx)]: baseVal };
          const nextDir = { ...(this.settings.axisDir || {}), [target]: bestDir };
          const patch = { axisRest: nextRest, axisDir: nextDir };
          if (target === 'steer') patch.steerAxis = bestIdx;
          if (target === 'throttle') patch.throttleAxis = bestIdx;
          if (target === 'brake') patch.brakeAxis = bestIdx;
          if (target === 'clutch') patch.clutchAxis = bestIdx;
          this.updateSettings(patch);
          cb?.(target, bestIdx, baseVal, bestDir);
        }
        return { throttle: 0, brake: 0, clutch: 0, steer: 0, handbrake: false, horn: false, lookX: 0, lookY: 0, hShifterGear: null };
      }

      const cfg = this.settings;
      const dz = Math.max(0, Math.min(0.3, cfg.deadzone));

      // Direksiyon Ekseni (sıfır merkezine göre)
      const steerRest = cfg.profile === 'wheel' ? (cfg.axisRest?.[String(cfg.steerAxis)] ?? 0) : 0;
      const rawSteer = (Number(pad.axes[cfg.steerAxis]) || 0) - steerRest;
      if (Math.abs(rawSteer) > dz) {
        const norm = (Math.abs(rawSteer) - dz) / Math.max(0.2, 1 - dz);
        const curveExp = cfg.profile === 'wheel' ? 1.0 : 1.45;
        const scaled = Math.sign(rawSteer) * Math.min(1, Math.pow(norm, curveExp) * cfg.steerSensitivity);
        if (Math.abs(scaled) > Math.abs(steer)) steer = scaled;
      }

      if (cfg.profile === 'wheel') {
        const ped = this._readWheelPedals(pad);
        throttle = Math.max(throttle, ped.throttle);
        brake = Math.max(brake, ped.brake);
        clutch = Math.max(clutch, ped.clutch);
      } else {
        // Xbox Kolu: RT (7) = Gaz, LT (6) = Fren/Geri (ölü bölge %6 ile takılma sıfır!)
        const rt = Number(pad.buttons[7]?.value) || 0;
        const lt = Number(pad.buttons[6]?.value) || 0;
        if (rt > 0.06) throttle = Math.max(throttle, (rt - 0.06) / 0.94);
        if (lt > 0.06) brake = Math.max(brake, (lt - 0.06) / 0.94);

        // Sağ Analog Çubuk (Axis 2 & 3) = 360° Etrafa Bakma
        const rx = Number(pad.axes[2]) || 0;
        const ry = Number(pad.axes[3]) || 0;
        if (Math.abs(rx) > 0.14) lookX = Math.sign(rx) * ((Math.abs(rx) - 0.14) / 0.86);
        if (Math.abs(ry) > 0.14) lookY = Math.sign(ry) * ((Math.abs(ry) - 0.14) / 0.86);
      }

      // Özelleştirilebilir Atanmış Tuşlar (hem Xbox kolu hem Direksiyon Seti!)
      if (this._isBoundPressed(pad, 'handbrake')) handbrake = true;
      if (this._isBoundPressed(pad, 'horn')) horn = true;
      if (this._isBoundPressed(pad, 'highBeam')) highBeam = true;
      if (this._isBoundPressed(pad, 'clutchBtn')) clutch = 1;

      this._checkRisingEdge(pad, 'camera', this.callbacks.onCameraToggle);
      this._checkRisingEdge(pad, 'reset', this.callbacks.onResetToRoad);
      this._checkRisingEdge(pad, 'lights', this.callbacks.onLightsToggle);
      this._checkRisingEdge(pad, 'signalLeft', this.callbacks.onSignalLeft);
      this._checkRisingEdge(pad, 'signalRight', this.callbacks.onSignalRight);
      this._checkRisingEdge(pad, 'hazard', this.callbacks.onHazardToggle);
      this._checkRisingEdge(pad, 'shiftUp', this.callbacks.onShiftUp);
      this._checkRisingEdge(pad, 'shiftDown', this.callbacks.onShiftDown);

      // H-Vites (H-Shifter) desteği: herhangi bir vites yuvası atanmışsa doğrudan o vitesi oku!
      const bnd = cfg.bindings || {};
      const hasHShifter = [bnd.hGear1, bnd.hGear2, bnd.hGear3, bnd.hGear4, bnd.hGear5, bnd.hGearR].some((x) => x >= 0);
      if (hasHShifter) {
        if (this._isBoundPressed(pad, 'hGearR')) hShifterGear = -1;
        else if (this._isBoundPressed(pad, 'hGear1')) hShifterGear = 1;
        else if (this._isBoundPressed(pad, 'hGear2')) hShifterGear = 2;
        else if (this._isBoundPressed(pad, 'hGear3')) hShifterGear = 3;
        else if (this._isBoundPressed(pad, 'hGear4')) hShifterGear = 4;
        else if (this._isBoundPressed(pad, 'hGear5')) hShifterGear = 5;
        else hShifterGear = 0; // Boşta (N)
      }
    }

    // 3. Mobil Dokunmatik Analog Pedallar & Direksiyon (varsa birleştir!)
    const ts = this.touchState;
    if (ts && ts.active) {
      throttle = Math.max(throttle, Math.max(0, Math.min(1, Number(ts.throttle) || 0)));
      brake = Math.max(brake, Math.max(0, Math.min(1, Number(ts.brake) || 0)));
      clutch = Math.max(clutch, Math.max(0, Math.min(1, Number(ts.clutch) || 0)));
      const tSteer = Math.max(-1, Math.min(1, Number(ts.steer) || 0));
      if (Math.abs(tSteer) > Math.abs(steer)) steer = tSteer;
      if (ts.handbrake) handbrake = true;
      if (ts.horn) horn = true;
      if (ts.highBeam) highBeam = true;
    }

    return {
      throttle: Math.max(0, Math.min(1, throttle)),
      brake: Math.max(0, Math.min(1, brake)),
      clutch: Math.max(0, Math.min(1, clutch)),
      steer: Math.max(-1, Math.min(1, steer)),
      handbrake,
      horn,
      highBeam,
      lookX,
      lookY,
      hShifterGear,
    };
  }
}
