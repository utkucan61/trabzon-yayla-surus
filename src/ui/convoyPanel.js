/**
 * FAZ 3 — Kuzenlerle Online Konvoy Arayüzü
 * - İsim ve araba rengi seçimi (yerel hafızada saklanır, araba rengini anında değiştirir)
 * - Tek tıkla "Oda Kur" -> 4 haneli kod + kopyalanabilir davet linki (?oda=XXXX)
 * - Kodla veya linkle "Odaya Katıl" + aktif konvoy sürücü listesi
 */

import { VEHICLE_TYPES } from '../vehicle/carModel.js';

const CAR_COLORS = [
  { name: 'Yayla Kırmızısı', hex: '#d94832' },
  { name: 'Trabzon Bordo', hex: '#881337' },
  { name: 'Karadeniz Mavisi', hex: '#2563eb' },
  { name: 'Çam Yeşili', hex: '#15803d' },
  { name: 'Kadırga Sarısı', hex: '#d99b16' },
  { name: 'Fırtına Beyazı', hex: '#e2e8f0' },
  { name: 'Gece Siyahı', hex: '#1f2937' },
  { name: 'Yayla Turuncusu', hex: '#ea580c' },
];

const STORAGE_KEY = 'trabzon_yayla_driver_profile_v1';

export class ConvoyPanel {
  constructor({ network, remotePlayers, onLocalProfileChange, onQuickChat, onToast }) {
    this.network = network;
    this.remotePlayers = remotePlayers;
    this.onLocalProfileChange = onLocalProfileChange;
    this.onQuickChat = onQuickChat;
    this.onToast = onToast;

    this.profile = this._loadProfile();
    this.currentRoster = [];
    this.myId = null;

    // DOM öğeleri
    this.btnToggle = document.getElementById('btnConvoyToggle');
    this.badgeCount = document.getElementById('convoyBadge');
    this.panel = document.getElementById('convoyPanel');
    this.btnClose = document.getElementById('btnConvoyClose');

    this.inputName = document.getElementById('convoyNameInput');
    this.inputPlate = document.getElementById('convoyPlateInput');
    this.vehicleTypeRow = document.getElementById('convoyVehicleTypes');
    this.colorGrid = document.getElementById('convoyColorGrid');
    this.statusBox = document.getElementById('convoyStatus');
    this.errorBox = document.getElementById('convoyError');

    this.sectionIdle = document.getElementById('convoyIdleSection');
    this.sectionActive = document.getElementById('convoyActiveSection');

    this.btnCreate = document.getElementById('btnCreateRoom');
    this.inputCode = document.getElementById('convoyCodeInput');
    this.btnJoin = document.getElementById('btnJoinRoom');

    this.elRoomCode = document.getElementById('activeRoomCode');
    this.btnCopyLink = document.getElementById('btnCopyInviteLink');
    this.btnCopyCode = document.getElementById('btnCopyRoomCode');
    this.btnRegroup = document.getElementById('btnRegroupConvoy');
    this.btnLeave = document.getElementById('btnLeaveRoom');
    this.elDriverList = document.getElementById('convoyDriverList');

    this._initUI();
    this.onLocalProfileChange?.(this.profile);
    this._checkInviteUrl();
  }

  _loadProfile() {
    try {
      const saved = JSON.parse(localStorage.getItem(STORAGE_KEY) || 'null');
      if (saved && saved.name && saved.color) {
        return { vehicleType: 'suv', plate: '61 YYL 61', ...saved };
      }
    } catch {
      // yoksay
    }
    return { name: 'Utku', color: CAR_COLORS[0].hex, vehicleType: 'suv', plate: '61 YYL 61' };
  }

  _saveProfile() {
    try {
      localStorage.setItem(STORAGE_KEY, JSON.stringify(this.profile));
    } catch {
      // yoksay
    }
  }

  _initUI() {
    this.inputName.value = this.profile.name;
    if (this.inputPlate) {
      this.inputPlate.value = this.profile.plate || '61 YYL 61';
      this.inputPlate.addEventListener('input', () => {
        const clean = this.inputPlate.value
          .toUpperCase()
          .replace(/[^A-Z0-9 ]/g, '')
          .slice(0, 12);
        this.profile.plate = clean.trim() || '61 YYL 61';
        this._saveProfile();
        this.onLocalProfileChange?.(this.profile);
        this.network.updateProfile(this.profile);
      });
    }

    // Karadeniz araç tipi seçenekleri (4x4 SUV / Yayla Pickup / Klasik Toros)
    if (this.vehicleTypeRow) {
      this.vehicleTypeRow.innerHTML = '';
      for (const vt of VEHICLE_TYPES) {
        const btn = document.createElement('button');
        btn.type = 'button';
        btn.className = 'seg-btn' + (vt.id === this.profile.vehicleType ? ' active' : '');
        btn.textContent = vt.label;
        btn.dataset.vtype = vt.id;
        btn.addEventListener('click', () => {
          this.profile.vehicleType = vt.id;
          this._saveProfile();
          this.vehicleTypeRow.querySelectorAll('.seg-btn').forEach((el) => {
            el.classList.toggle('active', el.dataset.vtype === vt.id);
          });
          this.onLocalProfileChange?.(this.profile);
          this.network.updateProfile(this.profile);
          this.onToast?.(`Araç seçildi: ${vt.label}`);
        });
        this.vehicleTypeRow.appendChild(btn);
      }
    }

    // Renk seçeneklerini oluştur
    this.colorGrid.innerHTML = '';
    for (const c of CAR_COLORS) {
      const btn = document.createElement('button');
      btn.type = 'button';
      btn.className = 'color-swatch' + (c.hex === this.profile.color ? ' active' : '');
      btn.style.background = c.hex;
      btn.title = c.name;
      btn.dataset.hex = c.hex;
      btn.addEventListener('click', () => {
        this.profile.color = c.hex;
        this._saveProfile();
        this.colorGrid.querySelectorAll('.color-swatch').forEach((el) => {
          el.classList.toggle('active', el.dataset.hex === c.hex);
        });
        this.onLocalProfileChange?.(this.profile);
        this.network.updateProfile(this.profile);
      });
      this.colorGrid.appendChild(btn);
    }

    this.inputName.addEventListener('input', () => {
      this.profile.name = this.inputName.value.trim().slice(0, 16) || 'Sürücü';
      this._saveProfile();
      this.onLocalProfileChange?.(this.profile);
      this.network.updateProfile(this.profile);
    });

    this.btnToggle.addEventListener('click', () => {
      this.panel.classList.toggle('open');
    });
    this.btnClose.addEventListener('click', () => {
      this.panel.classList.remove('open');
    });

    this.btnCreate.addEventListener('click', () => {
      if (this.btnCreate.disabled || this.network.isJoining?.()) return;
      this.clearError();
      this.btnCreate.disabled = true;
      this.btnJoin.disabled = true;
      this.profile.name = this.inputName.value.trim().slice(0, 16) || 'Oda Sahibi';
      this._saveProfile();
      this.network.createRoom(this.profile, this._getLocalStateFn);
    });

    this.btnJoin.addEventListener('click', () => {
      if (this.btnJoin.disabled || this.network.isJoining?.()) return;
      this.clearError();
      this.btnCreate.disabled = true;
      this.btnJoin.disabled = true;
      this.profile.name = this.inputName.value.trim().slice(0, 16) || 'Kuzen';
      this._saveProfile();
      this.network.joinRoom(this.inputCode.value, this.profile, this._getLocalStateFn);
    });

    this.inputCode.addEventListener('keydown', (e) => {
      if (e.key === 'Enter') this.btnJoin.click();
    });

    this.btnCopyLink.addEventListener('click', async () => {
      const url = this.getInviteUrl();
      await this._copyText(url, 'Davet linki kopyalandı! Kuzenlere gönderebilirsin.');
    });

    this.btnCopyCode.addEventListener('click', async () => {
      if (!this.network.roomCode) return;
      await this._copyText(this.network.roomCode, `Oda kodu kopyalandı: ${this.network.roomCode}`);
    });

    this.btnRegroup.addEventListener('click', () => {
      this.network.requestRegroup();
      this.onToast?.('Oda sahibinin yanına geçiliyor...');
    });

    this.btnLeave.addEventListener('click', () => {
      this.network.leaveRoom();
      this.onToast?.('Konvoy odasından ayrıldın');
    });

    // Hızlı konvoy mesaj butonları ("Bekle!", "Takip et!", "Yavaş!", "Kadırga'ya!", "Kefli'ye!")
    document.querySelectorAll('[data-quick-chat]').forEach((btn) => {
      btn.addEventListener('click', () => {
        const msg = btn.dataset.quickChat;
        this.onQuickChat?.(msg);
      });
    });
  }

  bindStateProvider(fn) {
    this._getLocalStateFn = fn;
  }

  _checkInviteUrl() {
    const params = new URLSearchParams(window.location.search);
    const oda = params.get('oda');
    if (oda) {
      const clean = oda.toUpperCase().replace(/[^A-Z0-9]/g, '').slice(0, 8);
      if (clean.length >= 3) {
        this.inputCode.value = clean;
        this.panel.classList.add('open');
        this.statusBox.textContent = `Davet algılandı (${clean}) — adını seçip "Katıl"a bas!`;
        // Eğer varsayılan isim "Utku" ise kuzen için kolaylık olsun diye düzenlemeye hazır odakla
        this.inputName.focus();
        this.inputName.select();
      }
    }
  }

  getInviteUrl() {
    const url = new URL(window.location.href);
    url.searchParams.set('oda', this.network.roomCode || '');
    return url.toString();
  }

  async _copyText(text, successMsg) {
    try {
      await navigator.clipboard.writeText(text);
      this.onToast?.(successMsg);
    } catch {
      window.prompt('Kopyalamak için Ctrl+C yap:', text);
    }
  }

  clearError() {
    this.errorBox.textContent = '';
    this.errorBox.style.display = 'none';
  }

  showError(msg) {
    this.errorBox.textContent = msg;
    this.errorBox.style.display = 'block';
    if (!this.network.isConnected()) {
      this.btnCreate.disabled = false;
      this.btnJoin.disabled = false;
    }
    this.onToast?.(msg);
  }

  setStatus(state, message, info = null) {
    this.statusBox.textContent = message;
    this.statusBox.dataset.state = state;

    const isConnected = state === 'connected';
    const isBusy = state === 'connecting';

    this.btnCreate.disabled = isBusy;
    this.btnJoin.disabled = isBusy;
    this.sectionIdle.style.display = isConnected ? 'none' : 'flex';
    this.sectionActive.style.display = isConnected ? 'flex' : 'none';

    if (isConnected && info) {
      this.elRoomCode.textContent = info.roomCode;
      this.btnRegroup.style.display = info.role === 'client' ? 'inline-flex' : 'none';
      this.btnToggle.classList.add('online');
      // URL'yi temizçe güncelle ki linki kopyalamak kolay olsun
      const u = new URL(window.location.href);
      u.searchParams.set('oda', info.roomCode);
      window.history.replaceState({}, '', u.toString());
    } else if (state === 'disconnected') {
      this.btnToggle.classList.remove('online');
      this.badgeCount.textContent = 'Konvoy';
    }
  }

  setRoster(roster, myId) {
    this.currentRoster = roster || [];
    this.myId = myId;

    if (this.currentRoster.length > 0) {
      this.badgeCount.textContent = `Konvoy • ${this.currentRoster.length}`;
    } else {
      this.badgeCount.textContent = 'Konvoy';
    }
    this.renderDriverList();
  }

  renderDriverList() {
    if (!this.elDriverList) return;
    if (this.currentRoster.length === 0) {
      this.elDriverList.innerHTML = '';
      return;
    }

    this.elDriverList.innerHTML = this.currentRoster
      .map((driver) => {
        const isMe = driver.id === this.myId;
        const dist = isMe ? null : this.remotePlayers.getDistanceTo(driver.id);
        const distLabel = isMe
          ? 'Sen'
          : dist === null
            ? 'Bağlı'
            : dist >= 1000
              ? `${(dist / 1000).toFixed(1)} km`
              : `${Math.round(dist)} m`;
        const crown = driver.isHost ? ' ★' : '';
        return `
          <div class="driver-row">
            <span class="driver-dot" style="background:${driver.color}"></span>
            <span class="driver-name">${this._escapeHtml(driver.name)}${crown}</span>
            <span class="driver-dist">${distLabel}</span>
          </div>
        `;
      })
      .join('');
  }

  _escapeHtml(str) {
    return String(str).replace(/[&<>"']/g, (ch) => ({
      '&': '&amp;',
      '<': '&lt;',
      '>': '&gt;',
      '"': '&quot;',
      "'": '&#39;',
    }[ch]));
  }
}
