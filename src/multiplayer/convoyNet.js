/**
 * FAZ 3 — Çift Modlu Online Konvoy Ağı (PeerJS WebRTC + Dahili Yerel Ağ Yedek Rölesi)
 *
 * 1. Öncelikli: PeerJS / WebRTC (secure: true -> 0.peerjs.com:443)
 *    - Farklı şehirlerden kuzenlerle ağır sunucu kurmadan doğrudan tarayıcıdan oynama.
 * 2. Otomatik Yedek / Yerel Ağ (SSE + POST -> /api/convoy/*):
 *    - PeerJS engelli/çevrimdışıysa veya aynı bilgisayar/Wi-Fi üzerinde oynuyorsanız
 *      sıfır internet harcayarak milisaniyeler içinde odayı kurup senkronize eder.
 */

import { WssConvoyChannel } from './wssBroker.js';

const ROOM_PREFIX = 'tr61-yayla-convoy-';
const CODE_CHARS = 'ABCDEFGHJKLMNPQRSTUVWXYZ23456789';
const SYNC_INTERVAL_MS = 50; // 20 Hz

const PEER_OPTIONS = {
  host: '0.peerjs.com',
  port: 443,
  path: '/',
  secure: true,
  debug: 1,
  config: {
    iceServers: [
      { urls: 'stun:stun.l.google.com:19302' },
      { urls: 'stun:stun1.l.google.com:19302' },
      { urls: 'stun:stun2.l.google.com:19302' },
    ],
  },
};

function generateRoomCode(len = 4) {
  let code = '';
  for (let i = 0; i < len; i++) {
    code += CODE_CHARS[Math.floor(Math.random() * CODE_CHARS.length)];
  }
  return code;
}

function generateLocalPeerId() {
  try {
    const key = 'trabzon_yayla_tab_peer_id_v1';
    let id = sessionStorage.getItem(key);
    if (id && /^p_[a-z0-9]{6,14}$/.test(id)) return id;
    id = 'p_' + Math.random().toString(36).slice(2, 10);
    sessionStorage.setItem(key, id);
    return id;
  } catch {
    return 'p_' + Math.random().toString(36).slice(2, 10);
  }
}

function normalizeCode(raw) {
  return String(raw || '')
    .toUpperCase()
    .replace(/[^A-Z0-9]/g, '')
    .slice(0, 8);
}

function packState(s) {
  const lightLevel = typeof s.lights === 'number' ? s.lights : s.lights ? 1 : 0;
  return [
    Math.round(s.x * 100) / 100,
    Math.round(s.y * 100) / 100,
    Math.round(s.z * 100) / 100,
    Math.round(s.yaw * 1000) / 1000,
    Math.round(s.pitch * 1000) / 1000,
    Math.round(s.roll * 1000) / 1000,
    Math.round(s.speed * 100) / 100,
    Math.round(s.steer * 100) / 100,
    s.braking ? 1 : 0,
    lightLevel,
    s.signals || 0,
  ];
}

function unpackState(arr) {
  if (!Array.isArray(arr) || arr.length < 9) return null;
  return {
    x: arr[0],
    y: arr[1],
    z: arr[2],
    yaw: arr[3],
    pitch: arr[4],
    roll: arr[5],
    speed: arr[6],
    steer: arr[7],
    braking: Boolean(arr[8]),
    lights: Number(arr[9]) || 0,
    signals: Number(arr[10]) || 0,
  };
}

export class ConvoyNetwork {
  constructor(callbacks = {}) {
    this.callbacks = callbacks;

    this.transport = null; // 'webrtc' | 'local' | null
    this.peer = null;
    this.eventSource = null;
    this.role = null; // 'host' | 'client' | null
    this.roomCode = null;
    this.myId = null;
    this.profile = { name: 'Sürücü', color: '#d94832', vehicleType: 'suv', plate: '61 YYL 61' };
    this.getLocalState = null;

    // WebRTC Host & Client durumları
    this.clientConns = new Map();
    this.peersMeta = new Map();
    this.peersState = new Map();
    this.hostConn = null;

    this._syncTimer = null;
    this._connectTimeout = null;
    this._connected = false;
    this._isJoining = false;
    this._inFlightPost = false;
    this._pendingLocalEvents = [];
    this._pollFailures = 0;
    this._profileDirty = false;
    this._lastRelaySyncMs = 0;

    // Hibrit WebSocket (WSS MQTT — CGNAT/mobil dostu ~40-100ms 20 Hz!) + WebRTC P2P hızlandırıcı
    this._wssChannel = null;
    this._wssReady = false;
    this._lastWssPeerMs = new Map();
    this._lastRegroupReqMs = 0;
    this._lastPruneMs = 0;
    this._p2pPeer = null;
    this._p2pHostConn = null;
    this._p2pConns = new Map();
    this._p2pStates = new Map();
    this._p2pReady = false;
    this._lastP2PRxMs = new Map();

    window.addEventListener('beforeunload', () => this.leaveRoom());
  }

  isJoining() {
    return this._isJoining;
  }

  isConnected() {
    return this._connected;
  }

  getRoster() {
    return [...this.peersMeta.values()];
  }

  updateProfile(profile) {
    this.profile = {
      name: (profile.name || 'Sürücü').trim().slice(0, 16) || 'Sürücü',
      color: profile.color || '#d94832',
      vehicleType: profile.vehicleType || 'suv',
      plate: (profile.plate || '61 YYL 61').toUpperCase().trim().slice(0, 12) || '61 YYL 61',
    };

    if (!this._connected || !this.myId) return;

    if (this.transport === 'local') {
      this._profileDirty = true;
      return;
    }

    if (this.transport === 'wss') {
      const me = this.peersMeta.get(this.myId);
      if (me) {
        me.name = this.profile.name;
        me.color = this.profile.color;
        me.vehicleType = this.profile.vehicleType;
        me.plate = this.profile.plate;
      }
      this.callbacks.onRoster?.(this.getRoster(), this.myId);
      return;
    }

    if (this.role === 'host') {
      const me = this.peersMeta.get(this.myId);
      if (me) {
        me.name = this.profile.name;
        me.color = this.profile.color;
        me.vehicleType = this.profile.vehicleType;
        me.plate = this.profile.plate;
      }
      this._hostBroadcastRoster();
      this.callbacks.onRoster?.(this.getRoster(), this.myId);
    } else if (this.role === 'client' && this.hostConn?.open) {
      this.hostConn.send({
        type: 'profile',
        name: this.profile.name,
        color: this.profile.color,
        vehicleType: this.profile.vehicleType,
        plate: this.profile.plate,
      });
    }
  }

  async _hasLocalRelay() {
    try {
      const res = await fetch('./api/convoy/ping', { cache: 'no-store' });
      return res.ok;
    } catch {
      return false;
    }
  }

  // =========================================================================
  // ODA KUR (Canlı sunucu rölesi varsa anında sıfır-CGNAT rölesi, yoksa WebRTC)
  // =========================================================================
  async createRoom(profile, getLocalState, requestedCode = null) {
    if (this._isJoining) return;
    this._isJoining = true;
    try {
      this.leaveRoom();

      this.profile = {
        name: (profile.name || 'Oda Sahibi').trim().slice(0, 16) || 'Oda Sahibi',
        color: profile.color || '#d94832',
        vehicleType: profile.vehicleType || 'suv',
        plate: (profile.plate || '61 YYL 61').toUpperCase().trim().slice(0, 12) || '61 YYL 61',
      };
      this.getLocalState = getLocalState;
      this.role = 'host';
      this.roomCode = normalizeCode(requestedCode) || generateRoomCode(4);

      if (await this._hasLocalRelay()) {
        await this._connectLocalRelay('host');
        return;
      }

      // Statik bulut barındırmada (Cloudflare / GitHub / Vercel — PC kapalıyken bile 7/24!):
      // Doğrudan sunucusuz 20 Hz WSS odasına bağlan (kimse olmasa dahi oda hep açık kalır!).
      this._connectWssDirect('host');
      return;

      if (!window.Peer) {
        this.callbacks.onError?.('Konvoy sunucusuna ulaşılamadı.');
        return;
      }

      this.transport = 'webrtc';
      const hostPeerId = ROOM_PREFIX + this.roomCode.toLowerCase();
      this.callbacks.onStatus?.('connecting', 'Online oda kuruluyor...');

      let fallbackTriggered = false;
      const tryFallbackOrFail = async (reason) => {
        if (fallbackTriggered || this._connected) return;
        fallbackTriggered = true;
        this._cleanupPeerOnly();

        if (await this._hasLocalRelay()) {
          await this._connectLocalRelay('host');
        } else {
          this.callbacks.onError?.(reason || 'Oda sunucusuna ulaşılamadı.');
          this.leaveRoom();
        }
      };

      const peer = new window.Peer(hostPeerId, PEER_OPTIONS);
      this.peer = peer;

      this._connectTimeout = setTimeout(() => {
        if (!this._connected) {
          tryFallbackOrFail('Online sinyal sunucusu yanıt vermedi.');
        }
      }, 9500);

      peer.on('open', (id) => {
        if (fallbackTriggered) return;
        clearTimeout(this._connectTimeout);
        this.myId = id;
        this._connected = true;
        this.peersMeta.clear();
        this.peersState.clear();
        this.peersMeta.set(id, {
          id,
          name: this.profile.name,
          color: this.profile.color,
          vehicleType: this.profile.vehicleType,
          isHost: true,
        });

        this.callbacks.onStatus?.('connected', `Online Oda Hazır • WebRTC (${this.roomCode})`, {
          role: 'host',
          roomCode: this.roomCode,
          myId: id,
          transport: 'webrtc',
        });
        this.callbacks.onRoster?.(this.getRoster(), this.myId);
        this._startSyncLoop();
      });

      peer.on('connection', (conn) => {
        this._setupHostConnection(conn);
      });

      peer.on('error', (err) => {
        clearTimeout(this._connectTimeout);
        if (err.type === 'unavailable-id' && !this._connected) {
          this._isJoining = false;
          this.createRoom(this.profile, this.getLocalState);
          return;
        }
        if (!this._connected) {
          tryFallbackOrFail(this._friendlyError(err));
        } else {
          this.callbacks.onError?.(this._friendlyError(err));
        }
      });

      peer.on('disconnected', () => {
        if (this._connected && this.peer && !this.peer.destroyed) {
          try {
            this.peer.reconnect();
          } catch {
            // yoksay
          }
        }
      });
    } finally {
      this._isJoining = false;
    }
  }

  _setupHostConnection(conn) {
    conn.on('open', () => {
      this.clientConns.set(conn.peer, conn);
    });

    conn.on('data', (msg) => {
      if (!msg || typeof msg !== 'object') return;
      const pid = conn.peer;

      if (msg.type === 'hello') {
        const cleanName = String(msg.name || 'Kuzen').trim().slice(0, 16) || 'Kuzen';
        const cleanColor = String(msg.color || '#2563eb');
        const cleanType = String(msg.vehicleType || 'suv');
        this.peersMeta.set(pid, {
          id: pid,
          name: cleanName,
          color: cleanColor,
          vehicleType: cleanType,
          isHost: false,
        });
        if (msg.state) this.peersState.set(pid, msg.state);

        const hostState = this.getLocalState ? this.getLocalState() : null;
        if (hostState && conn.open) {
          conn.send({
            type: 'welcome',
            hostId: this.myId,
            roomCode: this.roomCode,
            spawnAnchor: { x: hostState.x, z: hostState.z, yaw: hostState.yaw },
            roster: this.getRoster(),
          });
        }

        this._hostBroadcastRoster();
        this.callbacks.onRoster?.(this.getRoster(), this.myId);
        this.callbacks.onPeerJoined?.(cleanName);
      } else if (msg.type === 'profile') {
        const meta = this.peersMeta.get(pid);
        if (meta) {
          meta.name = String(msg.name || meta.name).trim().slice(0, 16) || meta.name;
          meta.color = String(msg.color || meta.color);
          if (msg.vehicleType) meta.vehicleType = String(msg.vehicleType);
          this._hostBroadcastRoster();
          this.callbacks.onRoster?.(this.getRoster(), this.myId);
        }
      } else if (msg.type === 'state' && Array.isArray(msg.s)) {
        this.peersState.set(pid, msg.s);
        const unpacked = unpackState(msg.s);
        const meta = this.peersMeta.get(pid);
        if (unpacked && meta) {
          this.callbacks.onRemoteState?.(pid, unpacked, meta);
        }
      } else if (msg.type === 'chat' && msg.text) {
        const meta = this.peersMeta.get(pid);
        const text = String(msg.text).slice(0, 40);
        this.callbacks.onRemoteChat?.(pid, meta?.name || 'Kuzen', text);
        for (const [otherId, otherConn] of this.clientConns.entries()) {
          if (otherId !== pid && otherConn.open) {
            try {
              otherConn.send({ type: 'chat', id: pid, name: meta?.name, text });
            } catch {}
          }
        }
      } else if (msg.type === 'horn') {
        const meta = this.peersMeta.get(pid);
        this.callbacks.onRemoteHorn?.(pid, meta?.name);
        for (const [otherId, otherConn] of this.clientConns.entries()) {
          if (otherId !== pid && otherConn.open) {
            try {
              otherConn.send({ type: 'horn', id: pid, name: meta?.name });
            } catch {}
          }
        }
      } else if (msg.type === 'request_regroup') {
        const hostState = this.getLocalState ? this.getLocalState() : null;
        if (hostState && conn.open) {
          conn.send({
            type: 'regroup_anchor',
            x: hostState.x,
            z: hostState.z,
            yaw: hostState.yaw,
          });
        }
      }
    });

    const handleDisconnect = () => {
      const pid = conn.peer;
      const meta = this.peersMeta.get(pid);
      this.clientConns.delete(pid);
      this.peersMeta.delete(pid);
      this.peersState.delete(pid);
      this.callbacks.onPeerLeft?.(pid, meta?.name);
      this._hostBroadcastRoster();
      this.callbacks.onRoster?.(this.getRoster(), this.myId);
    };

    conn.on('close', handleDisconnect);
    conn.on('error', handleDisconnect);
  }

  _hostBroadcastRoster() {
    const payload = { type: 'roster', roster: this.getRoster() };
    for (const conn of this.clientConns.values()) {
      if (conn.open) {
        try {
          conn.send(payload);
        } catch {
          // yoksay
        }
      }
    }
  }

  // =========================================================================
  // ODAYA KATIL (Önce Online WebRTC, ulaşamazsa otomatik Yerel Ağ Rölesi)
  // =========================================================================
  async joinRoom(rawCode, profile, getLocalState) {
    if (this._isJoining) return;
    const code = normalizeCode(rawCode);
    if (code.length < 3) {
      this.callbacks.onError?.('Lütfen geçerli bir oda kodu gir (ör: TR61).');
      return;
    }

    this._isJoining = true;
    try {
      this.leaveRoom();
      this.profile = {
        name: (profile.name || 'Kuzen').trim().slice(0, 16) || 'Kuzen',
        color: profile.color || '#2563eb',
        vehicleType: profile.vehicleType || 'suv',
        plate: (profile.plate || '61 YYL 61').toUpperCase().trim().slice(0, 12) || '61 YYL 61',
      };
      this.getLocalState = getLocalState;
      this.role = 'client';
      this.roomCode = code;

      if (await this._hasLocalRelay()) {
        await this._connectLocalRelay('client');
        return;
      }

      // Statik bulut barındırmada (PC kapalıyken bile 7/24!):
      // Doğrudan sunucusuz 20 Hz WSS odasına katıl!
      this._connectWssDirect('client');
      return;

      if (!window.Peer) {
        this.callbacks.onError?.('Konvoy sunucusuna ulaşılamadı.');
        return;
      }

      this.transport = 'webrtc';
      const hostPeerId = ROOM_PREFIX + code.toLowerCase();
      this.callbacks.onStatus?.('connecting', `${code} odasına bağlanılıyor...`);

      let fallbackTriggered = false;
      const tryFallbackOrFail = async (reason) => {
        if (fallbackTriggered || this._connected) return;
        fallbackTriggered = true;
        this._cleanupPeerOnly();

        if (await this._hasLocalRelay()) {
          await this._connectLocalRelay('client');
        } else {
          this.callbacks.onError?.(reason || `"${code}" odasına ulaşılamadı.`);
          this.leaveRoom();
        }
      };

      const peer = new window.Peer(PEER_OPTIONS);
      this.peer = peer;

      this._connectTimeout = setTimeout(() => {
        if (!this._connected) {
          tryFallbackOrFail(`"${code}" odasına ulaşılamadı. Kodu kontrol et.`);
        }
      }, 9500);

      peer.on('open', (id) => {
        if (fallbackTriggered) return;
        this.myId = id;
        const conn = peer.connect(hostPeerId, { reliable: false });
        this.hostConn = conn;

        conn.on('open', () => {
          if (fallbackTriggered) return;
          clearTimeout(this._connectTimeout);
          this._connected = true;
          const initState = this.getLocalState ? packState(this.getLocalState()) : null;
          conn.send({
            type: 'hello',
            name: this.profile.name,
            color: this.profile.color,
            vehicleType: this.profile.vehicleType,
            state: initState,
          });

          this.callbacks.onStatus?.('connected', `Online Bağlandı • WebRTC (${code})`, {
            role: 'client',
            roomCode: code,
            myId: id,
            transport: 'webrtc',
          });
          this._startSyncLoop();
        });

        conn.on('data', (msg) => {
          if (!msg || typeof msg !== 'object') return;
          if (msg.type === 'welcome') {
            this._applyRoster(msg.roster || []);
            if (msg.spawnAnchor) this.callbacks.onSpawnAnchor?.(msg.spawnAnchor);
          } else if (msg.type === 'roster') {
            this._applyRoster(msg.roster || []);
          } else if (msg.type === 'regroup_anchor') {
            this.callbacks.onSpawnAnchor?.({ x: msg.x, z: msg.z, yaw: msg.yaw });
          } else if (msg.type === 'horn' && msg.id !== this.myId) {
            this.callbacks.onRemoteHorn?.(msg.id, msg.name);
          } else if (msg.type === 'chat' && msg.id !== this.myId && msg.text) {
            this.callbacks.onRemoteChat?.(msg.id, msg.name || 'Kuzen', String(msg.text).slice(0, 40));
          } else if (msg.type === 'world' && msg.states) {
            for (const [pid, arr] of Object.entries(msg.states)) {
              if (pid === this.myId) continue;
              const unpacked = unpackState(arr);
              const meta = this.peersMeta.get(pid);
              if (unpacked && meta) {
                this.callbacks.onRemoteState?.(pid, unpacked, meta);
              }
            }
          }
        });

        conn.on('close', () => {
          if (this._connected) {
            this.callbacks.onError?.('Oda sahibi bağlantıyı kapattı.');
            this.leaveRoom();
          }
        });

        conn.on('error', () => {
          if (!this._connected) {
            tryFallbackOrFail('Oda bağlantısı kurulamadı.');
          }
        });
      });

      peer.on('error', (err) => {
        clearTimeout(this._connectTimeout);
        if (!this._connected) {
          tryFallbackOrFail(this._friendlyError(err));
        } else {
          this.callbacks.onError?.(this._friendlyError(err));
        }
      });
    } finally {
      this._isJoining = false;
    }
  }

  // =========================================================================
  // 7/24 SUNUCUSUZ BULUT WSS MODU (Bilgisayar kapalıyken bile odalar hep açık!)
  // =========================================================================
  _connectWssDirect(role) {
    this.transport = 'wss';
    this.role = role;
    this.myId = generateLocalPeerId();
    this._connected = true;
    this._lastWssPeerMs.clear();
    this._lastPruneMs = performance.now();
    this.peersMeta.clear();
    this.peersState.clear();
    this.peersMeta.set(this.myId, {
      id: this.myId,
      name: this.profile.name,
      color: this.profile.color,
      vehicleType: this.profile.vehicleType,
      plate: this.profile.plate,
      isHost: role === 'host',
    });

    this.callbacks.onStatus?.('connecting', `7/24 Bulut Konvoy bağlanıyor (${this.roomCode})...`);
    this.callbacks.onRoster?.(this.getRoster(), this.myId);
    this._startWssStream();
    this._startSyncLoop();

    // WSS el sıkışması anlık gerçekleşir; 600ms sonra zaten bağlı görünümü hazırla
    setTimeout(() => {
      if (this._connected && this.transport === 'wss') {
        this.callbacks.onStatus?.(
          'connected',
          `7/24 Canlı Konvoy • Bulut WSS (${this.roomCode})`,
          {
            role: this.role,
            roomCode: this.roomCode,
            myId: this.myId,
            transport: 'wss',
          }
        );
      }
    }, 600);
  }

  // =========================================================================
  // CANLI SUNUCU / TÜNEL KONVOY RÖLESİ (Tek-istek /api/convoy/sync — CGNAT & loca.lt dostu!)
  // =========================================================================
  async _connectLocalRelay(role) {
    this.transport = 'local';
    this.role = role;
    this.myId = generateLocalPeerId();
    this._pendingLocalEvents = [];
    this._pollFailures = 0;
    this._inFlightPost = false;

    this.callbacks.onStatus?.('connecting', `Konvoy odasına bağlanılıyor (${this.roomCode})...`);

    try {
      const ok = await this._pollLocalSync(true);
      if (!ok) {
        this.callbacks.onError?.('Konvoy sunucusuna bağlanılamadı.');
        this.leaveRoom();
        return;
      }
      this._startSyncLoop();
    } catch {
      this.callbacks.onError?.('Konvoy sunucusuna bağlanılamadı.');
      this.leaveRoom();
    }
  }

  async _pollLocalSync(isFirst = false) {
    if (!isFirst && (!this._connected || this.transport !== 'local')) return false;
    if (this._inFlightPost) return true;
    this._inFlightPost = true;

    const myState = this.getLocalState ? packState(this.getLocalState()) : null;
    const eventsToSend = this._pendingLocalEvents.splice(0, 12);

    try {
      const res = await fetch('./api/convoy/sync', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        cache: 'no-store',
        body: JSON.stringify({
          room: this.roomCode,
          peer: this.myId,
          name: this.profile.name,
          color: this.profile.color,
          vehicleType: this.profile.vehicleType || 'suv',
          plate: this.profile.plate || '61 YYL 61',
          s: myState,
          events: eventsToSend,
        }),
      });
      if (!res.ok) throw new Error(`HTTP ${res.status}`);
      const msg = await res.json();
      this._pollFailures = 0;

      const prevIds = new Set(this.peersMeta.keys());
      this._applyRoster(msg.roster || []);
      if (!isFirst) {
        for (const m of msg.roster || []) {
          if (m.id !== this.myId && !prevIds.has(m.id)) {
            this.callbacks.onPeerJoined?.(m.name);
          }
        }
      }

      if (isFirst) {
        this._connected = true;
        this.role = msg.isHost ? 'host' : 'client';
        this.callbacks.onStatus?.(
          'connected',
          msg.isHost
            ? `Oda Hazır • Canlı Konvoy (${this.roomCode})`
            : `Bağlandı • Canlı Konvoy (${this.roomCode})`,
          {
            role: this.role,
            roomCode: this.roomCode,
            myId: this.myId,
            transport: 'local',
          }
        );
        if (msg.spawnAnchor) {
          this.callbacks.onSpawnAnchor?.(msg.spawnAnchor);
        }
        // Kalıcı WebSocket (WSS MQTT — CGNAT'ı %100 aşar, 20 Hz kesintisiz akış!) + P2P başlat
        this._startWssStream();
        this._startHybridP2P();
      }

      if (!isFirst && this.role !== 'host' && msg.isHost) {
        this.role = 'host';
        this._startHybridP2P();
      }

      if (msg.states) {
        const rxNow = performance.now();
        for (const [pid, arr] of Object.entries(msg.states)) {
          if (pid === this.myId) continue;
          // Son 400 ms içinde direkt P2P paket geldiyse daha eski HTTP konumunu üstüne yazma!
          if (rxNow - (this._lastP2PRxMs.get(pid) || 0) < 400) continue;
          const unpacked = unpackState(arr);
          const meta = this.peersMeta.get(pid);
          if (unpacked && meta) {
            this.callbacks.onRemoteState?.(pid, unpacked, meta);
          }
        }
      }

      if (Array.isArray(msg.events)) {
        for (const ev of msg.events) {
          if (ev.type === 'regroup_anchor') {
            this.callbacks.onSpawnAnchor?.({ x: ev.x, z: ev.z, yaw: ev.yaw });
          } else if (ev.type === 'horn' && ev.id !== this.myId) {
            this.callbacks.onRemoteHorn?.(ev.id, ev.name);
          } else if (ev.type === 'chat' && ev.id !== this.myId && ev.text) {
            this.callbacks.onRemoteChat?.(ev.id, ev.name || 'Kuzen', String(ev.text).slice(0, 40));
          }
        }
      }
      return true;
    } catch {
      this._pollFailures++;
      if (!isFirst && this._pollFailures >= 45) {
        this.callbacks.onError?.('Konvoy sunucusuyla bağlantı kesildi.');
        this.leaveRoom();
      }
      return false;
    } finally {
      this._inFlightPost = false;
    }
  }

  _postLocal(payload) {
    if (!this._connected || this.transport !== 'local') return;
    if (payload && payload.type) {
      this._pendingLocalEvents.push(payload);
    }
  }

  _applyRoster(list) {
    const nextIds = new Set(list.map((m) => m.id));
    for (const [oldId, oldMeta] of this.peersMeta.entries()) {
      if (oldId !== this.myId && !nextIds.has(oldId)) {
        this.callbacks.onPeerLeft?.(oldId, oldMeta.name);
      }
    }
    this.peersMeta.clear();
    for (const m of list) {
      this.peersMeta.set(m.id, m);
    }
    this.callbacks.onRoster?.(this.getRoster(), this.myId);
  }

  requestRegroup() {
    if (!this._connected) return;
    if (this.transport === 'wss') {
      this._lastRegroupReqMs = performance.now();
      if (this._wssReady && this._wssChannel) {
        this._wssChannel.publish({ t: 'r', id: this.myId });
      }
      return;
    }
    if (this.transport === 'local') {
      this._postLocal({ type: 'request_regroup' });
    } else if (this.role === 'client' && this.hostConn?.open) {
      this.hostConn.send({ type: 'request_regroup' });
    }
  }

  sendChat(text) {
    const clean = String(text || '').trim().slice(0, 40);
    if (!clean || !this._connected) return;
    if (this.transport === 'local' || this.transport === 'wss') {
      if (this._wssReady && this._wssChannel) {
        this._wssChannel.publish({ t: 'c', id: this.myId, name: this.profile.name, text: clean });
      } else if (this.transport === 'local') {
        this._postLocal({ type: 'chat', text: clean });
      }
      return;
    }
    if (this.role === 'host') {
      for (const conn of this.clientConns.values()) {
        if (conn.open) {
          try {
            conn.send({ type: 'chat', id: this.myId, name: this.profile.name, text: clean });
          } catch {}
        }
      }
    } else if (this.role === 'client' && this.hostConn?.open) {
      try {
        this.hostConn.send({ type: 'chat', text: clean });
      } catch {}
    }
  }

  sendHorn() {
    if (!this._connected) return;
    if (this.transport === 'local' || this.transport === 'wss') {
      if (this._wssReady && this._wssChannel) {
        this._wssChannel.publish({ t: 'h', id: this.myId, name: this.profile.name });
      } else if (this.transport === 'local') {
        this._postLocal({ type: 'horn' });
      }
      return;
    }
    if (this.role === 'host') {
      for (const conn of this.clientConns.values()) {
        if (conn.open) {
          try {
            conn.send({ type: 'horn', id: this.myId, name: this.profile.name });
          } catch {}
        }
      }
    } else if (this.role === 'client' && this.hostConn?.open) {
      try {
        this.hostConn.send({ type: 'horn' });
      } catch {}
    }
  }

  _startWssStream() {
    this._cleanupWssStream();
    if (!this.roomCode || !this._connected) return;
    this._wssChannel = new WssConvoyChannel({
      roomCode: this.roomCode,
      clientId: this.myId,
      onReadyChange: (ready) => {
        this._wssReady = ready;
        if (ready && this._connected) {
          this.callbacks.onStatus?.(
            'connected',
            `Canlı Konvoy • WebSocket 20Hz (${this.roomCode})`,
            {
              role: this.role,
              roomCode: this.roomCode,
              myId: this.myId,
              transport: 'wss',
            }
          );
        }
      },
      onMessage: (msg) => {
        if (!msg || typeof msg !== 'object' || !msg.id || msg.id === this.myId) return;
        if (msg.t === 's' && Array.isArray(msg.s)) {
          const rxNow = performance.now();
          this._lastP2PRxMs.set(msg.id, rxNow);
          this._lastWssPeerMs.set(msg.id, rxNow);
          const unpacked = unpackState(msg.s);
          let meta = this.peersMeta.get(msg.id);
          if (!meta && msg.m) {
            meta = {
              id: msg.id,
              name: String(msg.m.name || 'Kuzen').slice(0, 16),
              color: String(msg.m.color || '#2563eb'),
              vehicleType: String(msg.m.vehicleType || 'suv'),
              plate: String(msg.m.plate || '61 YYL 61'),
              isHost: false,
            };
            this.peersMeta.set(msg.id, meta);
            this.callbacks.onRoster?.(this.getRoster(), this.myId);
            this.callbacks.onPeerJoined?.(meta.name);
          } else if (meta && msg.m) {
            if (msg.m.name) meta.name = String(msg.m.name).slice(0, 16);
            if (msg.m.color) meta.color = String(msg.m.color);
            if (msg.m.vehicleType) meta.vehicleType = String(msg.m.vehicleType);
            if (msg.m.plate) meta.plate = String(msg.m.plate).slice(0, 12);
          }
          if (unpacked && meta) {
            this.callbacks.onRemoteState?.(msg.id, unpacked, meta);
          }
        } else if (msg.t === 'l') {
          const meta = this.peersMeta.get(msg.id);
          if (meta) {
            this.peersMeta.delete(msg.id);
            this._lastWssPeerMs.delete(msg.id);
            const suffix = msg.reason === 'afk' ? ' (AFK)' : '';
            this.callbacks.onPeerLeft?.(msg.id, `${meta.name}${suffix}`);
            this.callbacks.onRoster?.(this.getRoster(), this.myId);
          }
        } else if (msg.t === 'r' && this.getLocalState && this._wssReady && this._wssChannel) {
          const st = this.getLocalState();
          if (st) {
            this._wssChannel.publish({
              t: 'ra',
              id: this.myId,
              to: msg.id,
              x: Math.round(st.x * 10) / 10,
              z: Math.round(st.z * 10) / 10,
              yaw: Math.round(st.yaw * 100) / 100,
            });
          }
        } else if (msg.t === 'ra' && (!msg.to || msg.to === this.myId)) {
          if (performance.now() - this._lastRegroupReqMs < 5000 && typeof msg.x === 'number') {
            this._lastRegroupReqMs = 0;
            this.callbacks.onSpawnAnchor?.({ x: msg.x, z: msg.z, yaw: msg.yaw || 0 });
          }
        } else if (msg.t === 'h') {
          this.callbacks.onRemoteHorn?.(msg.id, msg.name || this.peersMeta.get(msg.id)?.name);
        } else if (msg.t === 'c' && msg.text) {
          this.callbacks.onRemoteChat?.(msg.id, msg.name || this.peersMeta.get(msg.id)?.name || 'Kuzen', String(msg.text).slice(0, 40));
        }
      },
    });
  }

  _cleanupWssStream() {
    this._wssReady = false;
    if (this._wssChannel) {
      this._wssChannel.close();
      this._wssChannel = null;
    }
  }

  _startHybridP2P() {
    this._cleanupHybridP2P();
    if (!window.Peer || !this.roomCode || !this._connected) return;
    const p2pHostId = 'tr61-p2p-' + this.roomCode.toLowerCase();

    try {
      if (this.role === 'host') {
        const p = new window.Peer(p2pHostId, PEER_OPTIONS);
        this._p2pPeer = p;
        p.on('connection', (conn) => {
          conn.on('open', () => {
            this._p2pConns.set(conn.peer, conn);
            this._p2pReady = true;
          });
          conn.on('data', (msg) => {
            if (!msg || typeof msg !== 'object') return;
            if (msg.type === 'p2p_state' && msg.id && Array.isArray(msg.s)) {
              conn._gamePeerId = msg.id;
              this._p2pStates.set(msg.id, msg.s);
              this._lastP2PRxMs.set(msg.id, performance.now());
              const unpacked = unpackState(msg.s);
              const meta = this.peersMeta.get(msg.id);
              if (unpacked && meta) {
                this.callbacks.onRemoteState?.(msg.id, unpacked, meta);
              }
            }
          });
          const drop = () => {
            this._p2pConns.delete(conn.peer);
            if (conn._gamePeerId) this._p2pStates.delete(conn._gamePeerId);
            this._p2pReady = this._p2pConns.size > 0;
          };
          conn.on('close', drop);
          conn.on('error', drop);
        });
        p.on('error', () => {
          // Sessizce yedeğe (HTTP sync) devam et
        });
      } else {
        const p = new window.Peer(PEER_OPTIONS);
        this._p2pPeer = p;
        p.on('open', () => {
          if (!this._connected || this._p2pPeer !== p) return;
          const conn = p.connect(p2pHostId, { reliable: false });
          this._p2pHostConn = conn;
          conn.on('open', () => {
            this._p2pReady = true;
          });
          conn.on('data', (msg) => {
            if (!msg || typeof msg !== 'object') return;
            if (msg.type === 'p2p_world' && msg.states) {
              const rxNow = performance.now();
              for (const [pid, arr] of Object.entries(msg.states)) {
                if (pid === this.myId) continue;
                this._lastP2PRxMs.set(pid, rxNow);
                const unpacked = unpackState(arr);
                const meta = this.peersMeta.get(pid);
                if (unpacked && meta) {
                  this.callbacks.onRemoteState?.(pid, unpacked, meta);
                }
              }
            }
          });
          const drop = () => {
            this._p2pReady = false;
          };
          conn.on('close', drop);
          conn.on('error', drop);
        });
        p.on('error', () => {
          this._p2pReady = false;
        });
      }
    } catch {
      this._p2pReady = false;
    }
  }

  _cleanupHybridP2P() {
    this._p2pReady = false;
    this._p2pStates.clear();
    this._lastP2PRxMs.clear();
    for (const c of this._p2pConns.values()) {
      try { c.close(); } catch {}
    }
    this._p2pConns.clear();
    if (this._p2pHostConn) {
      try { this._p2pHostConn.close(); } catch {}
      this._p2pHostConn = null;
    }
    if (this._p2pPeer) {
      try { this._p2pPeer.destroy(); } catch {}
      this._p2pPeer = null;
    }
  }

  _startSyncLoop() {
    clearInterval(this._syncTimer);
    this._lastRelaySyncMs = 0;
    this._syncTimer = setInterval(() => {
      if (!this._connected || !this.getLocalState) return;
      const now = performance.now();

      if (this.transport === 'wss') {
        const packed = packState(this.getLocalState());
        if (this._wssReady && this._wssChannel) {
          this._wssChannel.publish({
            t: 's',
            id: this.myId,
            m: this.profile,
            s: packed,
          });
        }
        // 8 saniyedir paket göndermeyen (çıkan veya AFK atılan) araçları temizle!
        if (now - this._lastPruneMs >= 1500) {
          this._lastPruneMs = now;
          let removed = false;
          for (const [pid, meta] of [...this.peersMeta.entries()]) {
            if (pid === this.myId) continue;
            const lastRx = this._lastWssPeerMs.get(pid) || 0;
            if (now - lastRx > 8000) {
              this.peersMeta.delete(pid);
              this._lastWssPeerMs.delete(pid);
              this.callbacks.onPeerLeft?.(pid, meta.name);
              removed = true;
            }
          }
          if (removed) this.callbacks.onRoster?.(this.getRoster(), this.myId);
        }
        return;
      }

      if (this.transport === 'local') {
        const packed = packState(this.getLocalState());
        let fastLive = false;

        // 1. Öncelikli: Kalıcı WebSocket (WSS MQTT — 20 Hz, mobil CGNAT'ta sıfır takılma!)
        if (this._wssReady && this._wssChannel) {
          fastLive = this._wssChannel.publish({
            t: 's',
            id: this.myId,
            m: this.profile,
            s: packed,
          });
        }

        // 2. İkincil: Direkt WebRTC P2P (WSS henüz bağlanmadıysa)
        if (!fastLive) {
          if (this.role === 'host' && this._p2pConns.size > 0) {
            this._p2pStates.set(this.myId, packed);
            const snap = { type: 'p2p_world', states: Object.fromEntries(this._p2pStates.entries()) };
            for (const conn of this._p2pConns.values()) {
              if (conn.open) {
                fastLive = true;
                try { conn.send(snap); } catch {}
              }
            }
          } else if (this.role === 'client' && this._p2pReady && this._p2pHostConn?.open) {
            fastLive = true;
            try {
              this._p2pHostConn.send({ type: 'p2p_state', id: this.myId, s: packed });
            } catch {
              fastLive = false;
            }
          }
        }

        // WSS veya P2P aktifken tüneli hiç boğma (sadece 1.8 sn'de bir roster kalp atışı veya anlık olay!)
        const relayPeriod = fastLive ? 1800 : 120;
        const urgent = this._pendingLocalEvents.length > 0 || this._profileDirty;
        if (urgent || now - this._lastRelaySyncMs >= relayPeriod) {
          this._lastRelaySyncMs = now;
          this._profileDirty = false;
          this._pollLocalSync(false);
        }
        return;
      }

      const packed = packState(this.getLocalState());

      if (this.role === 'host') {
        this.peersState.set(this.myId, packed);
        const snapshot = {
          type: 'world',
          states: Object.fromEntries(this.peersState.entries()),
        };
        for (const conn of this.clientConns.values()) {
          if (conn.open) {
            try {
              conn.send(snapshot);
            } catch {
              // yoksay
            }
          }
        }
      } else if (this.role === 'client' && this.hostConn?.open) {
        try {
          this.hostConn.send({ type: 'state', s: packed });
        } catch {
          // yoksay
        }
      }
    }, SYNC_INTERVAL_MS);
  }

  _cleanupPeerOnly() {
    clearTimeout(this._connectTimeout);
    this._connectTimeout = null;
    for (const conn of this.clientConns.values()) {
      try {
        conn.close();
      } catch {}
    }
    this.clientConns.clear();
    if (this.hostConn) {
      try {
        this.hostConn.close();
      } catch {}
      this.hostConn = null;
    }
    if (this.peer) {
      try {
        this.peer.destroy();
      } catch {}
      this.peer = null;
    }
  }

  leaveRoom(reason = '') {
    clearInterval(this._syncTimer);
    this._syncTimer = null;
    const wasActive = this._connected || this.peer !== null || this.eventSource !== null;
    if (this._connected && this._wssReady && this._wssChannel && this.myId) {
      try {
        this._wssChannel.publish({ t: 'l', id: this.myId, name: this.profile.name, reason });
      } catch {}
    }
    if (this._connected && this.transport === 'local' && this.roomCode && this.myId) {
      try {
        fetch('./api/convoy/sync', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          keepalive: true,
          body: JSON.stringify({ room: this.roomCode, peer: this.myId, action: 'leave', reason }),
        }).catch(() => {});
      } catch {}
    }

    this._cleanupPeerOnly();
    this._cleanupWssStream();
    this._cleanupHybridP2P();
    if (this.eventSource) {
      try {
        this.eventSource.close();
      } catch {}
      this.eventSource = null;
    }

    this._connected = false;
    this.transport = null;
    this.role = null;
    this.roomCode = null;
    this.myId = null;
    this.peersMeta.clear();
    this.peersState.clear();

    if (wasActive) {
      this.callbacks.onClearRemotes?.();
      this.callbacks.onStatus?.('disconnected', 'Çevrimdışı (Tek Kişilik)');
      this.callbacks.onRoster?.([], null);
    }
  }

  _friendlyError(err) {
    if (!err) return 'Bağlantı hatası oluştu.';
    if (err.type === 'peer-unavailable') {
      return `Oda bulunamadı (${this.roomCode}). Kodu kontrol et.`;
    }
    if (err.type === 'network' || err.type === 'server-error' || err.type === 'socket-error') {
      return 'PeerJS sinyal sunucusuna ulaşılamadı.';
    }
    return `Bağlantı hatası: ${err.message || err.type}`;
  }
}
