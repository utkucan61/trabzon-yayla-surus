/**
 * Kamera Açısı & Kokpit Koltuk Hizası Ayar Paneli (localStorage kalıcı!):
 * - Kokpit Koltuk: İleri/Geri, Yukarı/Aşağı, Sağa/Sola, Bakış Eğimi, Görüş Açısı (FOV)
 * - Dış Takip Kamerası: Uzaklık, Yükseklik, Bakış Açısı + Tek Tık Sıfırla
 */

export class CameraPanel {
  constructor({ cameraRig, onToast }) {
    this.cameraRig = cameraRig;
    this.onToast = onToast;

    this.btnOpen = document.getElementById('btnCameraSettings');
    this.panel = document.getElementById('cameraPanel');
    this.btnClose = document.getElementById('btnCameraClose');
    this.btnReset = document.getElementById('btnCameraReset');

    this.sliders = [
      { id: 'rngSeatZ', lbl: 'lblSeatZ', key: 'seatZ', scale: 100, fmt: (v) => `${Math.round(v * 100)} cm` },
      { id: 'rngSeatY', lbl: 'lblSeatY', key: 'seatY', scale: 100, fmt: (v) => `${Math.round(v * 100)} cm` },
      { id: 'rngSeatX', lbl: 'lblSeatX', key: 'seatX', scale: 100, fmt: (v) => `${Math.round(v * 100)} cm` },
      { id: 'rngSeatPitch', lbl: 'lblSeatPitch', key: 'seatPitch', scale: 100, fmt: (v) => `${Math.round(v * 57)}°` },
      { id: 'rngCamFov', lbl: 'lblCamFov', key: 'fov', scale: 1, fmt: (v) => `${Math.round(v)}°` },
      { id: 'rngChaseDist', lbl: 'lblChaseDist', key: 'chaseDist', scale: 10, fmt: (v) => `${v >= 0 ? '+' : ''}${v.toFixed(1)} m` },
      { id: 'rngChaseHeight', lbl: 'lblChaseHeight', key: 'chaseHeight', scale: 10, fmt: (v) => `${v >= 0 ? '+' : ''}${v.toFixed(1)} m` },
      { id: 'rngChasePitch', lbl: 'lblChasePitch', key: 'chasePitch', scale: 100, fmt: (v) => `${Math.round(v * 57)}°` },
    ];

    this._bindEvents();
    this._syncUI();
  }

  _bindEvents() {
    this.btnOpen?.addEventListener('click', () => {
      document.getElementById('convoyPanel')?.classList.remove('open');
      document.getElementById('yaylaPanel')?.classList.remove('open');
      document.getElementById('controlsPanel')?.classList.remove('open');
      this.panel?.classList.toggle('open');
      this._syncUI();
    });
    this.btnClose?.addEventListener('click', () => {
      this.panel?.classList.remove('open');
    });
    this.btnReset?.addEventListener('click', () => {
      this.cameraRig.resetSettings();
      this._syncUI();
      this.onToast?.('Kamera ve koltuk ayarları varsayılana sıfırlandı');
    });

    for (const s of this.sliders) {
      const input = document.getElementById(s.id);
      const label = document.getElementById(s.lbl);
      input?.addEventListener('input', () => {
        const val = Number(input.value) / s.scale;
        this.cameraRig.updateSettings({ [s.key]: val });
        if (label) label.textContent = s.fmt(val);
      });
    }
  }

  _syncUI() {
    const cfg = this.cameraRig.getSettings();
    for (const s of this.sliders) {
      const input = document.getElementById(s.id);
      const label = document.getElementById(s.lbl);
      const val = cfg[s.key] ?? 0;
      if (input) input.value = String(Math.round(val * s.scale));
      if (label) label.textContent = s.fmt(val);
    }
  }
}
