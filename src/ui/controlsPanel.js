/**
 * PRO Xbox Kolu & Direksiyon Seti Ayar Paneli:
 * - Vites Modu: Otomatik / Manuel (Kulakçık) / Manuel + Debriyaj (H-Vites)
 * - Pedalları Sıfırla (Kalibre Et) + Basarak Eksen Algılama (Gaz / Fren / Debriyaj / Direksiyon)
 * - Özel Tuş Atama ("Tuşa Bas..." ile kol & direksiyon butonlarına + H-Vites 1-5/R'ye atama)
 * - Dengeli Titreşim Şiddeti + "Titreşimi Test Et" + Canlı Eksen & Buton Monitörü
 */

const BINDING_ROWS = [
  { key: 'shiftUp', label: 'Vites Büyüt (+)' },
  { key: 'shiftDown', label: 'Vites Küçült (-)' },
  { key: 'clutchBtn', label: 'Debriyaj (Tuş)' },
  { key: 'handbrake', label: 'El Freni' },
  { key: 'camera', label: 'Kamera Değiştir' },
  { key: 'lights', label: 'Farlar (Aç/Kapa)' },
  { key: 'highBeam', label: 'Selektör (Uzun Far)' },
  { key: 'horn', label: 'Korna' },
  { key: 'signalLeft', label: 'Sol Sinyal' },
  { key: 'signalRight', label: 'Sağ Sinyal' },
  { key: 'hazard', label: 'Dörtlü' },
  { key: 'reset', label: 'Yola Dön' },
  { key: 'hGear1', label: 'H-Vites 1' },
  { key: 'hGear2', label: 'H-Vites 2' },
  { key: 'hGear3', label: 'H-Vites 3' },
  { key: 'hGear4', label: 'H-Vites 4' },
  { key: 'hGear5', label: 'H-Vites 5' },
  { key: 'hGearR', label: 'H-Vites Geri (R)' },
];

function formatBtnLabel(idx) {
  if (idx === undefined || idx < 0) return 'Atanmadı';
  const xboxNames = {
    0: 'Tuş 0 (A)',
    1: 'Tuş 1 (B)',
    2: 'Tuş 2 (X)',
    3: 'Tuş 3 (Y)',
    4: 'Tuş 4 (LB)',
    5: 'Tuş 5 (RB)',
    6: 'Tuş 6 (LT)',
    7: 'Tuş 7 (RT)',
    8: 'Tuş 8 (View)',
    9: 'Tuş 9 (Menu)',
    10: 'Tuş 10 (L3)',
    11: 'Tuş 11 (R3)',
    12: 'Tuş 12 (↑)',
    13: 'Tuş 13 (↓)',
    14: 'Tuş 14 (←)',
    15: 'Tuş 15 (→)',
  };
  return xboxNames[idx] || `Tuş ${idx}`;
}

export class ControlsPanel {
  constructor({ input, onTransmissionChange, onMobileSettingsChange, onClutchTuningChange, onToast }) {
    this.input = input;
    this.onTransmissionChange = onTransmissionChange;
    this.onMobileSettingsChange = onMobileSettingsChange;
    this.onClutchTuningChange = onClutchTuningChange;
    this.onToast = onToast;

    this.btnOpen = document.getElementById('btnControlsOpen');
    this.panel = document.getElementById('controlsPanel');
    this.btnClose = document.getElementById('btnControlsClose');

    this.profileBtns = [...document.querySelectorAll('[data-ctrl-profile]')];
    this.transBtns = [...document.querySelectorAll('[data-trans-mode]')];
    this.wheelSection = document.getElementById('wheelAxisSettings');
    this.xboxLegend = document.getElementById('xboxStandardLegend');

    this.selPedalMode = document.getElementById('selPedalMode');
    this.selSteerAxis = document.getElementById('selSteerAxis');
    this.selGasAxis = document.getElementById('selGasAxis');
    this.selBrakeAxis = document.getElementById('selBrakeAxis');
    this.selClutchAxis = document.getElementById('selClutchAxis');
    this.chkInvert = document.getElementById('chkInvertPedals');
    this.btnCalibratePedals = document.getElementById('btnCalibratePedals');
    this.detectAxisBtns = [...document.querySelectorAll('[data-detect-axis]')];

    this.rngVibe = document.getElementById('rngVibration');
    this.lblVibe = document.getElementById('lblVibration');
    this.btnTestVibe = document.getElementById('btnTestVibration');
    this.btnWheelHid = document.getElementById('btnConnectWheelHid');
    this.lblWheelHid = document.getElementById('wheelHidStatus');
    this.rngDeadzone = document.getElementById('rngDeadzone');
    this.lblDeadzone = document.getElementById('lblDeadzone');
    this.rngSens = document.getElementById('rngSensitivity');
    this.lblSens = document.getElementById('lblSensitivity');

    // Mobil Dokunmatik & Gerçekçi Kavrama Noktası Ayarları
    this.selMobileUiMode = document.getElementById('selMobileUiMode');
    this.selMobileSteerMode = document.getElementById('selMobileSteerMode');
    this.selMobileClutchSide = document.getElementById('selMobileClutchSide');
    this.rngPedalSens = document.getElementById('rngPedalSens');
    this.lblPedalSens = document.getElementById('lblPedalSens');
    this.rngBitePoint = document.getElementById('rngBitePoint');
    this.lblBitePoint = document.getElementById('lblBitePoint');
    this.chkClutchStall = document.getElementById('chkClutchStall');

    this.bindingsList = document.getElementById('ctrlBindingsList');
    this.btnResetBindings = document.getElementById('btnResetBindings');
    this.deviceStatus = document.getElementById('ctrlDeviceStatus');
    this.axisMonitor = document.getElementById('ctrlAxisMonitor');

    this._listeningKey = null;
    this._listeningAxis = null;

    this._bindEvents();
    this._syncFromSettings();
  }

  _bindEvents() {
    this.btnOpen?.addEventListener('click', () => {
      document.getElementById('convoyPanel')?.classList.remove('open');
      document.getElementById('yaylaPanel')?.classList.remove('open');
      this.panel?.classList.toggle('open');
      this.input.cancelCapture();
      this._listeningKey = null;
      this._listeningAxis = null;
      this._renderBindings();
    });
    this.btnClose?.addEventListener('click', () => {
      this.panel?.classList.remove('open');
      this.input.cancelCapture();
      this._listeningKey = null;
      this._listeningAxis = null;
    });

    for (const btn of this.profileBtns) {
      btn.addEventListener('click', () => {
        const profile = btn.dataset.ctrlProfile;
        this.input.setProfile(profile);
        this.input.calibratePedalsNow();
        this._syncFromSettings();
        this.onToast?.(profile === 'wheel' ? 'Direksiyon Seti profili aktif (pedallar sıfırlandı, H-vites çakışması kapalı)' : 'Xbox Kolu profili aktif');
      });
    }

    for (const btn of this.transBtns) {
      btn.addEventListener('click', () => {
        const mode = btn.dataset.transMode;
        this.input.updateSettings({ transmissionMode: mode });
        this.onTransmissionChange?.(mode);
        this._syncFromSettings();
      });
    }

    this.selPedalMode?.addEventListener('change', () => {
      this.input.updateSettings({ pedalMode: this.selPedalMode.value });
    });
    this.selSteerAxis?.addEventListener('change', () => {
      this.input.updateSettings({ steerAxis: Number(this.selSteerAxis.value) });
    });
    this.selGasAxis?.addEventListener('change', () => {
      this.input.updateSettings({ throttleAxis: Number(this.selGasAxis.value) });
    });
    this.selBrakeAxis?.addEventListener('change', () => {
      this.input.updateSettings({ brakeAxis: Number(this.selBrakeAxis.value) });
    });
    this.selClutchAxis?.addEventListener('change', () => {
      this.input.updateSettings({ clutchAxis: Number(this.selClutchAxis.value) });
    });
    this.chkInvert?.addEventListener('change', () => {
      this.input.updateSettings({ invertPedals: this.chkInvert.checked });
    });

    this.btnCalibratePedals?.addEventListener('click', () => {
      const ok = this.input.calibratePedalsNow();
      this.onToast?.(
        ok
          ? 'Pedallar ve direksiyon sıfırlandı! (Serbest konum 0 kaydedildi)'
          : 'Takılı kol/direksiyon bulunamadı — önce bir tuşa veya pedala bas'
      );
    });

    for (const btn of this.detectAxisBtns) {
      btn.addEventListener('click', () => {
        const target = btn.dataset.detectAxis;
        if (!this.input.getGamepadDebugState().connected) {
          this.onToast?.('Önce direksiyon/kolda herhangi bir tuşa basarak cihazı uyandır');
          return;
        }
        this._listeningAxis = target;
        btn.textContent = 'Bas...';
        this.input.startCaptureAxis(target, (t, axisIdx) => {
          this._listeningAxis = null;
          this._syncFromSettings();
          const names = { steer: 'Direksiyon', throttle: 'Gaz', brake: 'Fren', clutch: 'Debriyaj' };
          this.onToast?.(`${names[t] || t} → Eksen ${axisIdx} algılandı ve kalibre edildi!`);
        });
      });
    }

    this.rngVibe?.addEventListener('input', () => {
      const val = Number(this.rngVibe.value) / 100;
      this.lblVibe.textContent = val === 0 ? 'Kapalı' : `%${Math.round(val * 100)}`;
      this.input.updateSettings({ vibrationStrength: val });
    });
    this.btnTestVibe?.addEventListener('click', () => {
      this.input.rumble(0.75, 220);
      this.onToast?.('Titreşim testi gönderildi!');
    });
    this.btnWheelHid?.addEventListener('click', async () => {
      const res = await this.input.connectWheelHaptics();
      this._syncWheelHidLabel();
      if (res.ok) {
        this.onToast?.(`Direksiyon motoru bağlandı: ${res.name}`);
      } else {
        this.onToast?.(res.reason || 'Direksiyon motoru bağlanamadı');
      }
    });
    this.rngDeadzone?.addEventListener('input', () => {
      const val = Number(this.rngDeadzone.value) / 100;
      this.lblDeadzone.textContent = `%${Math.round(val * 100)}`;
      this.input.updateSettings({ deadzone: val });
    });
    this.rngSens?.addEventListener('input', () => {
      const val = Number(this.rngSens.value) / 100;
      this.lblSens.textContent = `${val.toFixed(2)}x`;
      this.input.updateSettings({ steerSensitivity: val });
    });

    this.selMobileUiMode?.addEventListener('change', () => {
      const mode = this.selMobileUiMode.value;
      this.input.updateSettings({ mobileUiMode: mode });
      this.onMobileSettingsChange?.();
      const lbl = mode === 'on' ? 'Dokunmatik arayüz açık (PC test modu)' : mode === 'off' ? 'Dokunmatik arayüz kapalı' : 'Dokunmatik arayüz: Otomatik';
      this.onToast?.(lbl);
    });
    this.selMobileSteerMode?.addEventListener('change', () => {
      const mode = this.selMobileSteerMode.value;
      this.input.updateSettings({ mobileSteerMode: mode });
      this.onMobileSettingsChange?.(mode === 'tilt');
      const lbl = mode === 'wheel' ? 'Direksiyon Simidi' : mode === 'buttons' ? 'Sol / Sağ Ok Tuşları' : 'Eğim (Jiroskop)';
      this.onToast?.(`Mobil direksiyon: ${lbl}`);
    });
    this.selMobileClutchSide?.addEventListener('change', () => {
      const side = this.selMobileClutchSide.value;
      this.input.updateSettings({ mobileClutchSide: side });
      this.onMobileSettingsChange?.();
      this.onToast?.(side === 'left' ? 'Debriyaj: Sol taraf (2 parmak yokuş kalkışı)' : 'Debriyaj: Sağ 3\'lü pedal');
    });
    this.rngPedalSens?.addEventListener('input', () => {
      const val = Number(this.rngPedalSens.value) / 100;
      if (this.lblPedalSens) this.lblPedalSens.textContent = `${val.toFixed(2)}x`;
      this.input.updateSettings({ pedalSensitivity: val });
    });
    this.rngBitePoint?.addEventListener('input', () => {
      const pct = Number(this.rngBitePoint.value);
      const val = pct / 100;
      if (this.lblBitePoint) this.lblBitePoint.textContent = `%${pct}`;
      this.input.updateSettings({ clutchBitePoint: val });
      this.onClutchTuningChange?.({ bitePoint: val });
      this.onMobileSettingsChange?.();
    });
    this.chkClutchStall?.addEventListener('change', () => {
      const on = Boolean(this.chkClutchStall.checked);
      this.input.updateSettings({ clutchStallEnabled: on });
      this.onClutchTuningChange?.({ stallEnabled: on });
      this.onToast?.(on ? 'Gerçekçi motor stop etme açık' : 'Motor stop etme kapalı (sadece kavrama hissi)');
    });

    this.btnResetBindings?.addEventListener('click', () => {
      this.input.cancelCapture();
      this._listeningKey = null;
      this.input.resetDefaultBindings();
      this._renderBindings();
      this.onToast?.('Tuş atamaları varsayılana sıfırlandı');
    });
  }

  _renderBindings() {
    if (!this.bindingsList) return;
    const bnd = this.input.getSettings().bindings || {};
    this.bindingsList.innerHTML = '';

    for (const row of BINDING_ROWS) {
      const wrap = document.createElement('div');
      wrap.className = 'bind-row';

      const lbl = document.createElement('span');
      lbl.textContent = row.label;

      const right = document.createElement('div');
      right.className = 'bind-actions';

      const btn = document.createElement('button');
      btn.type = 'button';
      btn.className = 'bind-btn' + (this._listeningKey === row.key ? ' listening' : '');
      btn.textContent = this._listeningKey === row.key ? 'Tuşa bas...' : formatBtnLabel(bnd[row.key]);
      btn.addEventListener('click', () => {
        if (!this.input.getGamepadDebugState().connected) {
          this.onToast?.('Önce kolda/direksiyonda bir tuşa basarak cihazı bağla');
          return;
        }
        this._listeningKey = row.key;
        this._renderBindings();
        this.input.startCaptureButton(row.key, (k, btnIdx) => {
          this._listeningKey = null;
          this._renderBindings();
          this.onToast?.(`${row.label} → ${formatBtnLabel(btnIdx)} atandı!`);
        });
      });

      const clr = document.createElement('button');
      clr.type = 'button';
      clr.className = 'bind-clear';
      clr.title = 'Atamayı temizle';
      clr.textContent = '×';
      clr.addEventListener('click', () => {
        this.input.setBinding(row.key, -1);
        this._renderBindings();
      });

      right.append(btn, clr);
      wrap.append(lbl, right);
      this.bindingsList.appendChild(wrap);
    }
  }

  _syncFromSettings() {
    const s = this.input.getSettings();
    for (const btn of this.profileBtns) {
      btn.classList.toggle('active', btn.dataset.ctrlProfile === s.profile);
    }
    for (const btn of this.transBtns) {
      btn.classList.toggle('active', btn.dataset.transMode === (s.transmissionMode || 'auto'));
    }
    if (this.wheelSection) {
      this.wheelSection.style.display = s.profile === 'wheel' ? 'flex' : 'none';
    }
    if (this.xboxLegend) {
      this.xboxLegend.style.display = s.profile === 'gamepad' ? 'block' : 'none';
    }
    if (this.selPedalMode) this.selPedalMode.value = s.pedalMode || 'auto';
    if (this.selSteerAxis) this.selSteerAxis.value = String(s.steerAxis);
    if (this.selGasAxis) this.selGasAxis.value = String(s.throttleAxis);
    if (this.selBrakeAxis) this.selBrakeAxis.value = String(s.brakeAxis);
    if (this.selClutchAxis) this.selClutchAxis.value = String(s.clutchAxis ?? -1);
    if (this.chkInvert) this.chkInvert.checked = Boolean(s.invertPedals);
    for (const btn of this.detectAxisBtns) {
      if (this._listeningAxis !== btn.dataset.detectAxis) btn.textContent = 'Algıla';
    }
    if (this.rngVibe) {
      const pct = Math.round((s.vibrationStrength ?? 0.55) * 100);
      this.rngVibe.value = String(pct);
      this.lblVibe.textContent = pct === 0 ? 'Kapalı' : `%${pct}`;
    }
    if (this.rngDeadzone) {
      this.rngDeadzone.value = String(Math.round(s.deadzone * 100));
      this.lblDeadzone.textContent = `%${Math.round(s.deadzone * 100)}`;
    }
    if (this.rngSens) {
      this.rngSens.value = String(Math.round(s.steerSensitivity * 100));
      this.lblSens.textContent = `${s.steerSensitivity.toFixed(2)}x`;
    }
    if (this.selMobileUiMode) this.selMobileUiMode.value = s.mobileUiMode || 'auto';
    if (this.selMobileSteerMode) this.selMobileSteerMode.value = s.mobileSteerMode || 'wheel';
    if (this.selMobileClutchSide) this.selMobileClutchSide.value = s.mobileClutchSide || 'left';
    if (this.rngPedalSens) {
      const ps = Number(s.pedalSensitivity) || 1.0;
      this.rngPedalSens.value = String(Math.round(ps * 100));
      if (this.lblPedalSens) this.lblPedalSens.textContent = `${ps.toFixed(2)}x`;
    }
    if (this.rngBitePoint) {
      const bp = Math.round((Number(s.clutchBitePoint) || 0.52) * 100);
      this.rngBitePoint.value = String(bp);
      if (this.lblBitePoint) this.lblBitePoint.textContent = `%${bp}`;
    }
    if (this.chkClutchStall) this.chkClutchStall.checked = s.clutchStallEnabled !== false;
    this._syncWheelHidLabel();
    this._renderBindings();
  }

  syncExternal() {
    this._syncFromSettings();
  }

  _syncWheelHidLabel() {
    if (!this.lblWheelHid) return;
    const st = this.input.getWheelHapticsStatus?.();
    if (!st || !st.supported) {
      this.lblWheelHid.textContent = 'WebHID desteklenmiyor (Chrome/Edge kullan)';
    } else if (st.connected) {
      this.lblWheelHid.textContent = `Motor Bağlı: ${st.name.slice(0, 26)}`;
      this.lblWheelHid.style.color = '#4ade80';
    } else {
      this.lblWheelHid.textContent = 'Direksiyon motoru bağlı değil';
      this.lblWheelHid.style.color = '#9eb7a9';
    }
  }

  updateLiveMonitor() {
    if (!this.panel?.classList.contains('open')) return;
    const dbg = this.input.getGamepadDebugState();
    if (!dbg.connected) {
      this.deviceStatus.textContent = 'Takılı kol / direksiyon yok (bir tuşa basınca algılar)';
      this.axisMonitor.innerHTML = '';
      return;
    }
    const btnTxt = dbg.pressedButtons.length ? ` • Basılı: [${dbg.pressedButtons.join(', ')}]` : '';
    this.deviceStatus.textContent = `Bağlı: ${dbg.name.slice(0, 38)}${btnTxt}`;
    this.axisMonitor.innerHTML = dbg.axes
      .map((v, idx) => {
        const pct = Math.round(((v + 1) * 0.5) * 100);
        return `
          <div class="axis-row">
            <span>Eksen ${idx}</span>
            <div class="axis-bar"><div class="axis-fill" style="width:${pct}%"></div></div>
            <span>${v.toFixed(2)}</span>
          </div>
        `;
      })
      .join('');
  }
}
