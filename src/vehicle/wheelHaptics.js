/**
 * WebHID Direksiyon Seti Gerçek Motor Titreşimi / Force Feedback (FFB) Sürücüsü!
 * - Chrome & Edge üzerinde sıfır kurulumla doğrudan USB direksiyon motoruna titreşim / darbe gönderir.
 * - Logitech (G29 / G920 / G923 / G27 / G25 / DFGT), Thrustmaster ve Rampage/Snopy USB PID direksiyonlarını destekler.
 * - Bir kez izin verildiğinde sayfa yenilenince `navigator.hid.getDevices()` ile otomatik yeniden bağlanır.
 */

const KNOWN_WHEEL_FILTERS = [
  { vendorId: 0x046d }, // Logitech (G29, G920, G923, G27, G25, DFGT, MOMO)
  { vendorId: 0x044f }, // Thrustmaster (T150, T300, TMX, TX)
  { vendorId: 0x0eb7 }, // Fanatec
  { vendorId: 0x346e }, // Moza
  { vendorId: 0x0079 }, // DragonRise / Rampage / Snopy / Kontorland
  { vendorId: 0x11ff }, // PXN / Rampage V900/V902
  { vendorId: 0x2f24 }, // Simagic / Generic Racing Wheel
  { usagePage: 0x0001, usage: 0x0004 }, // Generic Joystick / Wheel
  { usagePage: 0x0001, usage: 0x0005 }, // Generic Gamepad / Wheel
];

export class WheelHapticsController {
  constructor() {
    this.device = null;
    this.protocol = 'none'; // 'logitech_classic' | 'logitech_g920' | 'generic_pid' | 'none'
    this.outputReportId = 0;
    this.outputReportLen = 7;
    this._stopTimer = null;
    this._pulseTimer = null;
    this._lastSendMs = 0;
    this.connected = false;
    this.deviceName = '';

    if (typeof navigator !== 'undefined' && navigator.hid) {
      this._tryAutoReconnect();
      navigator.hid.addEventListener?.('disconnect', (ev) => {
        if (this.device && ev.device === this.device) {
          this.connected = false;
          this.device = null;
          this.deviceName = '';
        }
      });
    }
  }

  isSupported() {
    return typeof navigator !== 'undefined' && Boolean(navigator.hid);
  }

  getStatus() {
    return {
      supported: this.isSupported(),
      connected: this.connected,
      name: this.deviceName,
      protocol: this.protocol,
    };
  }

  async _tryAutoReconnect() {
    try {
      const devices = await navigator.hid.getDevices();
      if (devices && devices.length > 0) {
        // Çıkış raporu olan ilk direksiyon/kontrol cihazını seç
        const pick = devices.find((d) => this._findOutputReport(d)) || devices[0];
        if (pick) await this._attachDevice(pick);
      }
    } catch {}
  }

  _findOutputReport(dev) {
    for (const col of dev.collections || []) {
      for (const rep of col.outputReports || []) {
        let bits = 0;
        for (const it of rep.items || []) bits += (it.reportSize || 8) * (it.reportCount || 1);
        const bytes = Math.max(4, Math.min(64, Math.ceil(bits / 8)));
        return { reportId: rep.reportId || 0, byteLen: bytes };
      }
    }
    return null;
  }

  async _attachDevice(dev) {
    if (!dev) return false;
    if (!dev.opened) {
      await dev.open();
    }
    this.device = dev;
    this.deviceName = dev.productName || `USB Direksiyon (0x${dev.vendorId.toString(16)})`;
    const rep = this._findOutputReport(dev);
    this.outputReportId = rep ? rep.reportId : 0;
    this.outputReportLen = rep ? rep.byteLen : 7;

    if (dev.vendorId === 0x046d) {
      // Logitech G920 Xbox HID (0xc262) vs Classic/G29/G27/G923 PlayStation/PC HID
      if (dev.productId === 0xc262) {
        this.protocol = 'logitech_g920';
      } else {
        this.protocol = 'logitech_classic';
      }
    } else {
      this.protocol = 'generic_pid';
    }

    this.connected = true;
    // Kısa hoş geldin titreşimi
    this.pulse(0.45, 0.35, 160);
    return true;
  }

  async requestConnect() {
    if (!this.isSupported()) {
      return { ok: false, reason: 'Bu tarayıcı WebHID desteklemiyor (Chrome veya Edge kullan).' };
    }
    try {
      const devices = await navigator.hid.requestDevice({ filters: KNOWN_WHEEL_FILTERS });
      if (!devices || devices.length === 0) {
        return { ok: false, reason: 'Cihaz seçilmedi.' };
      }
      const chosen = devices.find((d) => this._findOutputReport(d)) || devices[0];
      await this._attachDevice(chosen);
      return { ok: true, name: this.deviceName, protocol: this.protocol };
    } catch (err) {
      return { ok: false, reason: err?.message || 'Direksiyon bağlantısı reddedildi.' };
    }
  }

  _sendRaw(reportId, bytes) {
    if (!this.device || !this.device.opened) return;
    try {
      const payload = new Uint8Array(this.outputReportLen);
      for (let i = 0; i < Math.min(payload.length, bytes.length); i++) payload[i] = bytes[i];
      this.device.sendReport(reportId, payload).catch(() => {});
    } catch {}
  }

  /**
   * Logitech Classic / G29 / G923 / G27 FFB motoruna kısa alternatif sarsıntı veya darbe gönderir!
   * Komut 0x11 (Slot 0 Download & Play), Force Type 0x00 (Constant Force): 0x80 = nötr, <0x80 sol, >0x80 sağ!
   */
  _sendLogitechForce(signedMag) {
    const clamped = Math.max(-0.85, Math.min(0.85, signedMag));
    const byteVal = Math.max(0x10, Math.min(0xf0, Math.round(0x80 + clamped * 0x6e)));
    if (this.protocol === 'logitech_g920') {
      // G920 Xbox-mode HID FFB slot 1 constant force
      this._sendRaw(this.outputReportId || 0x00, [0x11, 0x00, byteVal, 0x00, 0x00, 0x00, 0x00]);
    } else {
      // G29 / G27 / G25 / DFGT / G923 classic Logitech HID FFB
      this._sendRaw(this.outputReportId || 0x00, [0x11, 0x00, byteVal, 0x00, 0x00, 0x00, 0x00]);
    }
  }

  _stopMotor() {
    clearTimeout(this._stopTimer);
    clearInterval(this._pulseTimer);
    this._stopTimer = null;
    this._pulseTimer = null;
    if (!this.connected || !this.device?.opened) return;
    if (this.protocol === 'logitech_classic' || this.protocol === 'logitech_g920') {
      // Slot 0 Force Stop (0xf3)
      this._sendRaw(this.outputReportId || 0x00, [0xf3, 0x00, 0x00, 0x00, 0x00, 0x00, 0x00]);
    } else {
      // Generic USB rumble motor sıfırlama
      this._sendRaw(this.outputReportId, [0x00, 0x00, 0x00, 0x00, 0x00, 0x00, 0x00]);
    }
  }

  /**
   * Gerçek fiziksel motor titreşimi:
   * - Logitech FFB motorunda hızlı sol-sağ titreşim osilasyonu (çakıl, çarpma, vites tıkı!)
   * - Generic/Rampage çift titreşim motorlu direksiyonlarda sol/sağ motor şiddeti!
   */
  pulse(weak = 0.3, strong = 0.2, durationMs = 110) {
    if (!this.connected || !this.device?.opened) return;
    const now = performance.now();
    if (now - this._lastSendMs < 35) return;
    this._lastSendMs = now;

    const mag = Math.max(0, Math.min(1, Math.max(weak, strong)));
    if (mag < 0.02) return;

    clearTimeout(this._stopTimer);
    clearInterval(this._pulseTimer);

    if (this.protocol === 'logitech_classic' || this.protocol === 'logitech_g920') {
      let dir = 1;
      const amp = Math.min(0.62, 0.14 + mag * 0.48);
      this._sendLogitechForce(dir * amp);
      if (durationMs > 55) {
        this._pulseTimer = setInterval(() => {
          dir = -dir;
          this._sendLogitechForce(dir * amp);
        }, 32);
      }
      this._stopTimer = setTimeout(() => this._stopMotor(), Math.min(350, durationMs));
    } else {
      // Rampage / Snopy / DragonRise / Generic USB direksiyon motor titreşim raporu
      const hi = Math.round(Math.min(1, strong) * 255);
      const lo = Math.round(Math.min(1, weak) * 255);
      this._sendRaw(this.outputReportId, [0x51, 0x00, hi, 0x00, lo, 0x00, 0x00]);
      this._stopTimer = setTimeout(() => this._stopMotor(), Math.min(350, durationMs));
    }
  }
}
