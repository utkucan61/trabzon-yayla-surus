/**
 * PRO MOBİL SÜRÜŞ KONTROLLERİ & HASSAS ANALOG PEDAL SİSTEMİ
 *
 * Özellikler:
 * - Otomatik Yatay Ekran (Landscape Gate): Mobilden dikey girilince şık "Telefonunu Yan Çevir" ekranı açılır,
 *   yatay çevirince (veya "Tam Ekran & Yatay Başlat"a basınca) oyun anında başlar.
 * - Gerçek Çoklu Dokunma (Multi-Touch PointerCapture): Aynı anda Direksiyon + Debriyaj + Gaz + Kamera!
 * - Hassas Analog Kaydırmalı Pedallar (Gaz, Fren, Debriyaj): %0–%100 dikey hassas kontrol + canlı yüzde göstergesi.
 * - Gerçekçi Kavrama Noktası (Bite-Point): Debriyaj pedalında ayarlanabilir KAVRAMA bölgesi işaret çizgisi,
 *   kavrama anında yeşil parıltı + ince telefon titreşimi!
 * - Otomatik Vites Modunda Debriyaj & Vites +/- Tamamen Gizlenir; Manuel+Debriyaj modunda otomatik görünür.
 * - 3 Direksiyon Tipi: Dönen Direksiyon Simidi, Sol/Sağ Ok Tuşları, Jiroskop (Eğim).
 */

export function detectTouchMobileDevice() {
  if (typeof window === 'undefined') return false;
  try {
    const params = new URLSearchParams(window.location.search);
    if (params.get('mobile') === '1') return true;
    if (params.get('mobile') === '0') return false;
  } catch {}
  const coarse = window.matchMedia && window.matchMedia('(pointer: coarse)').matches;
  const uaMobile = /Android|iPhone|iPad|iPod|Mobile|Tablet/i.test(navigator.userAgent || '');
  const hasTouch = (navigator.maxTouchPoints || 0) > 0;
  return Boolean(coarse || uaMobile || (hasTouch && Math.min(window.innerWidth, window.innerHeight) <= 920));
}

export class MobileControls {
  constructor({
    input,
    onTransmissionCycle,
    onSteerModeCycle,
    onShiftUp,
    onShiftDown,
    onCameraToggle,
    onLightsToggle,
    onSignalLeft,
    onSignalRight,
    onHazardToggle,
    onResetToRoad,
    onOpenControls,
    onStarter,
    onToast,
    onLandscapeEnter,
  }) {
    this.input = input;
    this.cb = {
      onTransmissionCycle,
      onSteerModeCycle,
      onShiftUp,
      onShiftDown,
      onCameraToggle,
      onLightsToggle,
      onSignalLeft,
      onSignalRight,
      onHazardToggle,
      onResetToRoad,
      onOpenControls,
      onStarter,
      onToast,
      onLandscapeEnter,
    };

    this.isTouchDevice = detectTouchMobileDevice();
    this.uiActive = false;
    this.portraitBlocked = false;
    this._wasPortraitBlocked = false;

    // Anlık dokunmatik giriş değerleri
    this.throttle = 0;
    this.brake = 0;
    this.clutch = 0;
    this.steer = 0;
    this.handbrake = false;
    this.horn = false;
    this.highBeam = false;

    // Çoklu dokunma pointer ID'leri
    this._pedalPointers = { throttle: null, brake: null, clutch: null };
    this._wheelPointerId = null;
    this._wheelAngleDeg = 0;       // -210° .. +210° gerçek simit açısı
    this._wheelLastAngle = 0;
    this._wheelLastX = 0;
    this._btnLeftIds = new Set();
    this._btnRightIds = new Set();
    this._btnSteerRaw = 0;
    this._handbrakeIds = new Set();
    this._hornIds = new Set();
    this._tiltActive = false;
    this._tiltSteer = 0;
    this._wasInBiteZone = false;
    this._lastBiteVibeMs = 0;

    // DOM Referansları
    this.rotateOverlay = document.getElementById('mobileRotateOverlay');
    this.btnRotateFs = document.getElementById('btnMobileLandscapeFs');
    this.rotateHint = document.getElementById('mobileRotateHint');
    this.hudRoot = document.getElementById('mobileHud');

    this.wheelWrap = document.getElementById('mobWheelWrap');
    this.wheelSvg = document.getElementById('mobWheelSvg');
    this.steerBtnsWrap = document.getElementById('mobSteerBtns');
    this.btnSteerLeft = document.getElementById('mobSteerLeft');
    this.btnSteerRight = document.getElementById('mobSteerRight');
    this.tiltBadge = document.getElementById('mobTiltBadge');

    this.clutchSlotLeft = document.getElementById('mobClutchLeftSlot');
    this.clutchSlotRight = document.getElementById('mobClutchRightSlot');
    this.pedalClutch = document.getElementById('mobPedalClutch');
    this.pedalBrake = document.getElementById('mobPedalBrake');
    this.pedalGas = document.getElementById('mobPedalGas');

    this.clutchFill = document.getElementById('mobClutchFill');
    this.clutchPct = document.getElementById('mobClutchPct');
    this.clutchBiteZoneEl = document.getElementById('mobClutchBiteZone');
    this.clutchBiteLineEl = document.getElementById('mobClutchBiteLine');
    this.clutchBiteTag = document.getElementById('mobClutchBiteTag');

    this.brakeFill = document.getElementById('mobBrakeFill');
    this.brakePct = document.getElementById('mobBrakePct');
    this.gasFill = document.getElementById('mobGasFill');
    this.gasPct = document.getElementById('mobGasPct');

    this.gearCluster = document.getElementById('mobGearCluster');
    this.btnGearUp = document.getElementById('mobGearUp');
    this.btnGearDown = document.getElementById('mobGearDown');
    this.lblGearVal = document.getElementById('mobGearVal');
    this.btnHandbrake = document.getElementById('mobHandbrake');

    this.btnTransQuick = document.getElementById('mobBtnTrans');
    this.btnSteerQuick = document.getElementById('mobBtnSteerMode');
    this.btnCamQuick = document.getElementById('mobBtnCam');
    this.btnLightsQuick = document.getElementById('mobBtnLights');
    this.btnSigL = document.getElementById('mobBtnSigL');
    this.btnSigR = document.getElementById('mobBtnSigR');
    this.btnHazard = document.getElementById('mobBtnHazard');
    this.btnHorn = document.getElementById('mobBtnHorn');
    this.btnReset = document.getElementById('mobBtnReset');
    this.btnSettings = document.getElementById('mobBtnSettings');
    this.btnFullscreen = document.getElementById('mobBtnFs');

    this.stallBanner = document.getElementById('stallStarterBanner');
    this.btnStallStart = document.getElementById('btnEngineStart');

    this._bindEvents();
    this.applySettings();
    this._checkOrientation();
  }

  _bindEvents() {
    // 1. Dikey → Yatay Tam Ekran Başlat butonu
    this.btnRotateFs?.addEventListener('click', async () => {
      try {
        const el = document.documentElement;
        if (el.requestFullscreen) {
          await el.requestFullscreen();
        } else if (el.webkitRequestFullscreen) {
          el.webkitRequestFullscreen();
        }
      } catch {}
      try {
        if (screen.orientation && typeof screen.orientation.lock === 'function') {
          await screen.orientation.lock('landscape');
        }
      } catch {
        if (this.rotateHint) {
          this.rotateHint.textContent = 'Telefonunu fiziksel olarak yan çevirince oyun otomatik açılacak!';
        }
      }
      this._checkOrientation();
    });

    // Tam ekran aç/kapa (yatay mod üst çubuğu)
    this.btnFullscreen?.addEventListener('click', async () => {
      try {
        if (document.fullscreenElement) {
          await document.exitFullscreen();
        } else if (document.documentElement.requestFullscreen) {
          await document.documentElement.requestFullscreen();
        }
      } catch {}
    });

    // 2. Ekran dönüşü & boyut değişikliği dinleyicileri
    const onResize = () => this._checkOrientation();
    window.addEventListener('resize', onResize);
    window.addEventListener('orientationchange', () => setTimeout(onResize, 120));

    // 3. Hassas Analog Dikey Kaydırmalı Pedallar (Gaz, Fren, Debriyaj)
    this._bindAnalogPedal(this.pedalGas, 'throttle');
    this._bindAnalogPedal(this.pedalBrake, 'brake');
    this._bindAnalogPedal(this.pedalClutch, 'clutch');

    // 4. Gerçekçi Açısal Dönen Dokunmatik Direksiyon Simidi (sıfır sıçrama, 1:1 parmak takibi!)
    if (this.wheelWrap) {
      this.wheelWrap.addEventListener('pointerdown', (e) => {
        e.preventDefault();
        e.stopPropagation();
        if (this._wheelPointerId !== null) return;
        const rect = this.wheelWrap.getBoundingClientRect();
        const cx = rect.left + rect.width * 0.5;
        const cy = rect.top + rect.height * 0.5;
        this._wheelPointerId = e.pointerId;
        this._wheelLastAngle = Math.atan2(e.clientY - cy, e.clientX - cx);
        this._wheelLastX = e.clientX;
        this.wheelWrap.setPointerCapture?.(e.pointerId);
        this.wheelWrap.classList.add('active');
      });
      this.wheelWrap.addEventListener('pointermove', (e) => {
        if (e.pointerId !== this._wheelPointerId) return;
        e.preventDefault();
        e.stopPropagation();
        this._updateWheelFromPointer(e.clientX, e.clientY);
      });
      const releaseWheel = (e) => {
        if (e.pointerId !== this._wheelPointerId) return;
        this._wheelPointerId = null;
        this.wheelWrap.classList.remove('active');
      };
      this.wheelWrap.addEventListener('pointerup', releaseWheel);
      this.wheelWrap.addEventListener('pointercancel', releaseWheel);
    }

    // 5. Sol / Sağ Ok Tuşu Direksiyonu (çoklu dokunma)
    this._bindHoldSet(this.btnSteerLeft, this._btnLeftIds);
    this._bindHoldSet(this.btnSteerRight, this._btnRightIds);

    // 6. El Freni & Korna (basılı tutmalı)
    this._bindHoldSet(this.btnHandbrake, this._handbrakeIds, () => {
      this.handbrake = this._handbrakeIds.size > 0;
      this.btnHandbrake?.classList.toggle('active', this.handbrake);
      this._pushTouchState();
    });
    this._bindHoldSet(this.btnHorn, this._hornIds, () => {
      this.horn = this._hornIds.size > 0;
      this.btnHorn?.classList.toggle('active', this.horn);
      this._pushTouchState();
    });

    // 7. Vites Büyüt (+) / Küçült (-)
    this.btnGearUp?.addEventListener('pointerdown', (e) => {
      e.preventDefault();
      e.stopPropagation();
      this.btnGearUp.classList.add('pressed');
      this.cb.onShiftUp?.();
      this.input.vibratePhone(14);
      setTimeout(() => this.btnGearUp?.classList.remove('pressed'), 120);
    });
    this.btnGearDown?.addEventListener('pointerdown', (e) => {
      e.preventDefault();
      e.stopPropagation();
      this.btnGearDown.classList.add('pressed');
      this.cb.onShiftDown?.();
      this.input.vibratePhone(14);
      setTimeout(() => this.btnGearDown?.classList.remove('pressed'), 120);
    });

    // 8. Motor Stop Ettiğinde MARŞ (START) Butonu (hem PC hem Mobil için!)
    this.btnStallStart?.addEventListener('click', (e) => {
      e.stopPropagation();
      this.cb.onStarter?.();
      this.input.vibratePhone(35);
    });

    // 9. Hızlı Araç Butonları (Vites Modu, Direksiyon Tipi, Kamera, Far, Korna, Yola Dön, Ayarlar)
    this.btnTransQuick?.addEventListener('click', () => this.cb.onTransmissionCycle?.());
    this.btnSteerQuick?.addEventListener('click', () => this.cb.onSteerModeCycle?.());
    this.btnCamQuick?.addEventListener('click', () => this.cb.onCameraToggle?.());
    this.btnLightsQuick?.addEventListener('click', () => this.cb.onLightsToggle?.());
    this.btnSigL?.addEventListener('click', () => this.cb.onSignalLeft?.());
    this.btnSigR?.addEventListener('click', () => this.cb.onSignalRight?.());
    this.btnHazard?.addEventListener('click', () => this.cb.onHazardToggle?.());
    this.btnReset?.addEventListener('click', () => this.cb.onResetToRoad?.());
    this.btnSettings?.addEventListener('click', () => this.cb.onOpenControls?.());

    // 10. Jiroskop (Eğimle Direksiyon) Dinleyicisi
    window.addEventListener('deviceorientation', (e) => {
      if (!this._tiltActive) return;
      const angle = (screen.orientation && typeof screen.orientation.angle === 'number')
        ? screen.orientation.angle
        : (typeof window.orientation === 'number' ? window.orientation : 90);
      // Yatay modda beta telefonu direksiyon gibi sağa/sola eğmeyi verir
      let tiltDeg = Number(e.beta) || 0;
      if (angle === 270 || angle === -90) tiltDeg = -tiltDeg;
      const dz = 3.5;
      const maxDeg = 32;
      let norm = 0;
      if (Math.abs(tiltDeg) > dz) {
        norm = Math.sign(tiltDeg) * Math.min(1, (Math.abs(tiltDeg) - dz) / (maxDeg - dz));
      }
      this._tiltSteer += (norm - this._tiltSteer) * 0.25;
    });

    // Sekme arka plana geçerse takılı dokunma bırakma
    document.addEventListener('visibilitychange', () => {
      if (document.hidden) this.releaseAll();
    });
    window.addEventListener('blur', () => this.releaseAll());
  }

  _bindHoldSet(el, idSet, onChange = null) {
    if (!el) return;
    el.addEventListener('pointerdown', (e) => {
      e.preventDefault();
      e.stopPropagation();
      idSet.add(e.pointerId);
      el.setPointerCapture?.(e.pointerId);
      el.classList.add('active');
      onChange?.();
    });
    const end = (e) => {
      if (!idSet.has(e.pointerId)) return;
      idSet.delete(e.pointerId);
      if (idSet.size === 0) el.classList.remove('active');
      onChange?.();
    };
    el.addEventListener('pointerup', end);
    el.addEventListener('pointercancel', end);
  }

  _bindAnalogPedal(el, key) {
    if (!el) return;

    const computeVal = (clientY) => {
      const rect = el.getBoundingClientRect();
      if (rect.height <= 4) return 0;
      // Altta %0 (hafif başlangıç), üste doğru kaydırdıkça %100'e kadar milimetrik hassasiyet!
      const padY = 10;
      const usableH = Math.max(20, rect.height - padY * 2);
      const raw = (rect.bottom - padY - clientY) / usableH;
      const clamped = Math.max(0, Math.min(1, raw));
      if (key === 'clutch') {
        // Debriyaj her zaman 1:1 doğrusal ki KAVRAMA çizgisi fizikle birebir örtüşsün!
        return clamped;
      }
      const sens = Math.max(0.5, Math.min(1.8, this.input.getSettings().pedalSensitivity || 1.0));
      // sens < 1 => alt bölgede ekstra ince hassasiyet; sens > 1 => daha çabuk tepki
      return Math.max(0, Math.min(1, Math.pow(clamped, 1 / sens)));
    };

    el.addEventListener('pointerdown', (e) => {
      e.preventDefault();
      e.stopPropagation();
      this._pedalPointers[key] = e.pointerId;
      el.setPointerCapture?.(e.pointerId);
      el.classList.add('active');
      this[key] = computeVal(e.clientY);
      this._renderPedalBars();
      this._pushTouchState();
    });

    el.addEventListener('pointermove', (e) => {
      if (e.pointerId !== this._pedalPointers[key]) return;
      e.preventDefault();
      e.stopPropagation();
      this[key] = computeVal(e.clientY);
      this._renderPedalBars();
      this._pushTouchState();
    });

    const release = (e) => {
      if (e.pointerId !== this._pedalPointers[key]) return;
      this._pedalPointers[key] = null;
      el.classList.remove('active');
      this[key] = 0;
      this._renderPedalBars();
      this._pushTouchState();
    };
    el.addEventListener('pointerup', release);
    el.addEventListener('pointercancel', release);
  }

  _applySteerCurve(rawNorm) {
    // Merkezde %3 sakin ölü bölge + pürüzsüz progresif eğri (düz yolda ip gibi, virajda tam hakimiyet!)
    const clamped = Math.max(-1, Math.min(1, rawNorm));
    const mag = Math.abs(clamped);
    if (mag < 0.03) return 0;
    const adj = (mag - 0.03) / 0.97;
    return Math.sign(clamped) * Math.pow(adj, 1.38);
  }

  _updateWheelFromPointer(clientX, clientY) {
    if (!this.wheelWrap) return;
    const rect = this.wheelWrap.getBoundingClientRect();
    const cx = rect.left + rect.width * 0.5;
    const cy = rect.top + rect.height * 0.5;
    const sens = Math.max(0.4, Math.min(2.0, this.input.getSettings().steerSensitivity || 1.0));
    const MAX_LOCK_DEG = 210;

    const dx = clientX - cx;
    const dy = clientY - cy;
    const dist = Math.hypot(dx, dy);
    const curAngle = Math.atan2(dy, dx);

    let deltaDeg = 0;
    if (dist >= 18) {
      // Gerçek simit çevirme: parmağın simit etrafındaki açısal farkını (wrap-safe) takip et!
      const dRad = Math.atan2(
        Math.sin(curAngle - this._wheelLastAngle),
        Math.cos(curAngle - this._wheelLastAngle)
      );
      deltaDeg = (dRad * 180) / Math.PI;
    } else {
      // Göbek merkezine çok yakınsa yatay kaydırmayla pürüzsüz devam et
      deltaDeg = (clientX - this._wheelLastX) * 1.45;
    }

    this._wheelLastAngle = curAngle;
    this._wheelLastX = clientX;

    this._wheelAngleDeg = Math.max(
      -MAX_LOCK_DEG,
      Math.min(MAX_LOCK_DEG, this._wheelAngleDeg + deltaDeg * sens)
    );
    this.steer = this._applySteerCurve(this._wheelAngleDeg / MAX_LOCK_DEG);
  }

  async enableTiltIfSupported() {
    if (typeof DeviceOrientationEvent !== 'undefined' && typeof DeviceOrientationEvent.requestPermission === 'function') {
      try {
        const res = await DeviceOrientationEvent.requestPermission();
        if (res !== 'granted') {
          this.cb.onToast?.('Jiroskop izni verilmedi — Direksiyon Simidi kullanılıyor');
          return false;
        }
      } catch {
        return false;
      }
    }
    return true;
  }

  releaseAll() {
    this._pedalPointers.throttle = null;
    this._pedalPointers.brake = null;
    this._pedalPointers.clutch = null;
    this._wheelPointerId = null;
    this._wheelAngleDeg = 0;
    this._btnSteerRaw = 0;
    this._btnLeftIds.clear();
    this._btnRightIds.clear();
    this._handbrakeIds.clear();
    this._hornIds.clear();
    this.throttle = 0;
    this.brake = 0;
    this.clutch = 0;
    this.steer = 0;
    this.handbrake = false;
    this.horn = false;
    this.highBeam = false;
    this.pedalGas?.classList.remove('active');
    this.pedalBrake?.classList.remove('active');
    this.pedalClutch?.classList.remove('active');
    this.wheelWrap?.classList.remove('active');
    this.btnSteerLeft?.classList.remove('active');
    this.btnSteerRight?.classList.remove('active');
    this.btnHandbrake?.classList.remove('active');
    this.btnHorn?.classList.remove('active');
    this._renderPedalBars();
    this._pushTouchState();
  }

  _checkOrientation() {
    const cfg = this.input.getSettings();
    const mode = cfg.mobileUiMode || 'auto';
    const wantMobileUi = mode === 'on' || (mode === 'auto' && this.isTouchDevice);
    const isPortrait = window.innerHeight > window.innerWidth;

    // Yatay ekran zorunluluğu: mobil/dokunmatik cihazlarda (veya PC test modunda) dikey ekranda oyunu açmaz, yan çevir ekranını gösterir!
    this.portraitBlocked = Boolean((this.isTouchDevice || mode === 'on') && mode !== 'off' && isPortrait);
    this.uiActive = wantMobileUi && !this.portraitBlocked;

    document.body.classList.toggle('mobile-ui-active', this.uiActive);
    document.body.classList.toggle('mobile-portrait-blocked', this.portraitBlocked);

    if (this.rotateOverlay) {
      this.rotateOverlay.classList.toggle('visible', this.portraitBlocked);
    }
    if (this.hudRoot) {
      this.hudRoot.style.display = this.uiActive ? 'block' : 'none';
    }

    if (this.portraitBlocked) {
      this.releaseAll();
    } else if (this._wasPortraitBlocked && !this.portraitBlocked) {
      this.cb.onLandscapeEnter?.();
    }
    this._wasPortraitBlocked = this.portraitBlocked;
    this._pushTouchState();
  }

  isPortraitBlocked() {
    return this.portraitBlocked;
  }

  isUiActive() {
    return this.uiActive;
  }

  applySettings() {
    const s = this.input.getSettings();
    const steerMode = s.mobileSteerMode || 'wheel';
    const clutchSide = s.mobileClutchSide || 'left';
    const transMode = s.transmissionMode || 'auto';
    const bitePoint = Math.max(0.35, Math.min(0.70, Number(s.clutchBitePoint) || 0.52));

    this._tiltActive = steerMode === 'tilt';
    if (this.wheelWrap) this.wheelWrap.style.display = steerMode === 'wheel' ? 'flex' : 'none';
    if (this.steerBtnsWrap) this.steerBtnsWrap.style.display = steerMode === 'buttons' ? 'flex' : 'none';
    if (this.tiltBadge) this.tiltBadge.style.display = steerMode === 'tilt' ? 'flex' : 'none';
    if (this.btnSteerQuick) {
      const sLabels = { wheel: 'Simit', buttons: 'Tuşlu', tilt: 'Eğim' };
      this.btnSteerQuick.textContent = sLabels[steerMode] || 'Simit';
      this.btnSteerQuick.classList.toggle('active', steerMode === 'buttons');
    }

    // Debriyaj pedalını kullanıcının seçtiği tarafa (Sol veya Sağ 3'lü) taşı
    if (this.pedalClutch) {
      const targetSlot = clutchSide === 'right' ? this.clutchSlotRight : this.clutchSlotLeft;
      if (targetSlot && this.pedalClutch.parentElement !== targetSlot) {
        targetSlot.appendChild(this.pedalClutch);
      }
    }

    // Kavrama noktası çizgisini ve bölgesini pedal üzerinde birebir hizala!
    const bpPct = Math.round(bitePoint * 100);
    const lowPct = Math.max(8, Math.round((bitePoint - 0.16) * 100));
    const highPct = Math.min(92, Math.round((bitePoint + 0.16) * 100));
    if (this.clutchBiteZoneEl) {
      this.clutchBiteZoneEl.style.bottom = `${lowPct}%`;
      this.clutchBiteZoneEl.style.height = `${Math.max(12, highPct - lowPct)}%`;
    }
    if (this.clutchBiteLineEl) {
      this.clutchBiteLineEl.style.bottom = `${bpPct}%`;
    }

    this.syncTransmissionMode(transMode);
    this._checkOrientation();
    this._renderPedalBars();
  }

  syncTransmissionMode(mode) {
    const showClutch = mode === 'manual_clutch';
    const showGears = mode === 'manual' || mode === 'manual_clutch';

    // KRİTİK KULLANICI İSTEĞİ: Otomatik modda debriyaj KESİNLİKLE gözükmez!
    if (this.pedalClutch) {
      this.pedalClutch.style.display = showClutch ? 'flex' : 'none';
    }
    if (!showClutch && this.clutch !== 0) {
      this.clutch = 0;
      this._pedalPointers.clutch = null;
    }
    if (this.gearCluster) {
      this.gearCluster.style.display = showGears ? 'flex' : 'none';
    }
    if (this.btnTransQuick) {
      const labels = { auto: 'Vites: Oto', manual: 'Vites: Man', manual_clutch: 'Debriyajlı' };
      this.btnTransQuick.textContent = labels[mode] || 'Vites: Oto';
      this.btnTransQuick.classList.toggle('active', mode === 'manual_clutch');
    }
    this._pushTouchState();
  }

  _renderPedalBars() {
    if (this.gasFill) this.gasFill.style.height = `${Math.round(this.throttle * 100)}%`;
    if (this.gasPct) this.gasPct.textContent = `%${Math.round(this.throttle * 100)}`;

    if (this.brakeFill) this.brakeFill.style.height = `${Math.round(this.brake * 100)}%`;
    if (this.brakePct) this.brakePct.textContent = `%${Math.round(this.brake * 100)}`;

    if (this.clutchFill) this.clutchFill.style.height = `${Math.round(this.clutch * 100)}%`;
    if (this.clutchPct) this.clutchPct.textContent = `%${Math.round(this.clutch * 100)}`;
  }

  _pushTouchState() {
    this.input.setTouchState({
      active: this.uiActive,
      throttle: this.throttle,
      brake: this.brake,
      clutch: this.clutch,
      steer: this.steer,
      handbrake: this.handbrake,
      horn: this.horn,
      highBeam: this.highBeam,
    });
  }

  update(dt, car, { lightsOn = false, signalMode = 0 } = {}) {
    // 1. Motor Stop / Marş Uyarısı (hem Masaüstü hem Mobil için!)
    if (this.stallBanner) {
      const showStall = Boolean(car && car.stalled && car.transmissionMode === 'manual_clutch');
      this.stallBanner.classList.toggle('visible', showStall);
    }

    if (!this.uiActive) return;

    const steerMode = this.input.getSettings().mobileSteerMode || 'wheel';
    const speedAbs = Math.abs(car?.speed || 0);

    // 2. Direksiyon güncelleme (Açısal Simit / Hıza Duyarlı Progresif Tuşlar / Jiroskop)
    const sens = Math.max(0.4, Math.min(2.0, this.input.getSettings().steerSensitivity || 1.0));
    if (steerMode === 'buttons') {
      const target = (this._btnRightIds.size > 0 ? 1 : 0) - (this._btnLeftIds.size > 0 ? 1 : 0);
      const speedNorm = Math.min(1, speedAbs / 24);
      // Düşük hızda rahat viraj, yüksek hızda sakin & sarsıntısız şerit kontrolü!
      const inRate = (2.15 - speedNorm * 0.95) * Math.min(1.5, Math.max(0.55, sens));
      const returnRate = 5.4;
      const rate = target !== 0 ? (Math.sign(target) === -Math.sign(this._btnSteerRaw) ? inRate * 2.1 : inRate) : returnRate;
      const step = rate * dt;
      const diff = target - this._btnSteerRaw;
      this._btnSteerRaw += Math.abs(diff) <= step ? diff : Math.sign(diff) * step;
      this.steer = this._applySteerCurve(this._btnSteerRaw);
    } else if (steerMode === 'tilt') {
      this.steer = this._applySteerCurve(this._tiltSteer * sens);
      if (this.tiltBadge) {
        const deg = Math.round(this.steer * 45);
        this.tiltBadge.textContent = `Eğim: ${deg > 0 ? '+' : ''}${deg}°`;
      }
    } else {
      const MAX_LOCK_DEG = 210;
      // Simit bırakılınca hızla orantılı doğal geri toplama (yumuşak, sarsıntısız!)
      if (this._wheelPointerId === null && Math.abs(this._wheelAngleDeg) > 0.25) {
        const retRate = 3.8 + Math.min(5.2, speedAbs * 0.32);
        this._wheelAngleDeg *= Math.exp(-retRate * dt);
        if (Math.abs(this._wheelAngleDeg) < 0.4) this._wheelAngleDeg = 0;
        this.steer = this._applySteerCurve(this._wheelAngleDeg / MAX_LOCK_DEG);
      }
      if (this.wheelSvg) {
        this.wheelSvg.style.transform = `rotate(${this._wheelAngleDeg.toFixed(1)}deg)`;
      }
    }

    // 3. Canlı Vites & Kavrama Noktası Geri Bildirimi
    if (this.lblGearVal && car) {
      this.lblGearVal.textContent = car.gear;
      this.lblGearVal.classList.toggle('rev', car.gear === 'R');
      this.lblGearVal.classList.toggle('neutral', car.gear === 'N');
    }

    if (car && car.transmissionMode === 'manual_clutch') {
      const bite = car.clutchBiteIntensity || 0;
      const lug = car.clutchLugIntensity || 0;
      const inBite = bite > 0.52 && this.clutch > 0.08 && !car.stalled;
      this.pedalClutch?.classList.toggle('in-bite', inBite);
      this.pedalClutch?.classList.toggle('lugging', lug > 0.25);
      if (this.clutchBiteTag) {
        if (car.stalled) {
          this.clutchBiteTag.textContent = 'STOP!';
        } else if (lug > 0.35) {
          this.clutchBiteTag.textContent = 'GAZ VER!';
        } else if (inBite) {
          this.clutchBiteTag.textContent = 'KAVRAMA!';
        } else if (this.clutch > 0.78) {
          this.clutchBiteTag.textContent = 'AYRIK';
        } else {
          this.clutchBiteTag.textContent = 'DEBRİYAJ';
        }
      }
      // Kavrama çizgisine tam girildiği an ince telefon dokunsal tıklaması!
      if (inBite && !this._wasInBiteZone) {
        const now = performance.now();
        if (now - this._lastBiteVibeMs > 320) {
          this._lastBiteVibeMs = now;
          this.input.vibratePhone(12);
        }
      }
      this._wasInBiteZone = inBite;
    }

    // 4. Hızlı buton durum parlamaları
    this.btnLightsQuick?.classList.toggle('active', Boolean(lightsOn));
    this.btnSigL?.classList.toggle('active', signalMode === 1 || signalMode === 3);
    this.btnSigR?.classList.toggle('active', signalMode === 2 || signalMode === 3);
    this.btnHazard?.classList.toggle('active', signalMode === 3);

    this._pushTouchState();
  }
}
