/**
 * PRO Online Konvoy İnterpolasyon Motoru — Zaman Damgalı Jitter-Buffer (Forza / CS2 Tarzı Netcode!)
 * - Gelen her paketi zaman damgalı halka tamponda (snapshot ring buffer) tutar.
 * - Uzak aracı adaptif ~135–230 ms geriden iki gerçek paket arasında pürüzsüz kaydırır.
 * - Mobil internet gecikme dalgalanmalarında bile araçlar ASLA ışınlanmaz, zıplamaz veya geri sekmez!
 * - Özel plaka, araç tipi, renk, kısa far, selektör (uzun far) ve sinyalleri canlı senkronize eder.
 */

import * as THREE from '../../vendor/three.module.min.js';
import { createCarModel } from '../vehicle/carModel.js';

function lerpAngle(a, b, t) {
  let diff = ((b - a + Math.PI) % (Math.PI * 2)) - Math.PI;
  if (diff < -Math.PI) diff += Math.PI * 2;
  return a + diff * t;
}

export class RemotePlayersManager {
  constructor(scene, heightfield) {
    this.scene = scene;
    this.heightfield = heightfield;
    this.players = new Map();
    this._labelAcc = 0;
  }

  applyState(peerId, state, meta) {
    let entry = this.players.get(peerId);
    const now = performance.now();

    if (!entry) {
      const model = createCarModel({
        color: meta.color || '#2563eb',
        type: meta.vehicleType || 'suv',
        label: meta.name || 'Kuzen',
        plateText: meta.plate || '61 YYL 61',
        isRemote: true,
      });
      model.root.rotation.order = 'YXZ';
      this.scene.add(model.root);

      entry = {
        id: peerId,
        name: meta.name || 'Kuzen',
        color: meta.color || '#2563eb',
        plate: meta.plate || '61 YYL 61',
        model,
        x: state.x,
        y: state.y,
        z: state.z,
        yaw: state.yaw,
        pitch: state.pitch,
        roll: state.roll,
        speed: state.speed,
        steer: state.steer,
        braking: state.braking,
        vx: Math.sin(state.yaw) * state.speed,
        vz: Math.cos(state.yaw) * state.speed,
        snapshots: [{ t: now, s: { ...state } }],
        avgIntervalMs: 65,
        interpDelayMs: 145,
        lastRxMs: now,
        lastDist: 0,
      };
      model.root.position.set(entry.x, entry.y, entry.z);
      model.root.rotation.set(entry.pitch, entry.yaw, entry.roll, 'YXZ');
      this.players.set(peerId, entry);
      return;
    }

    // Meta (isim, renk, araç tipi, özel plaka) güncellemeleri
    if (meta.color && meta.color !== entry.color) {
      entry.color = meta.color;
      entry.model.setColor(meta.color);
      entry.model.updateNameTag(entry.name, entry.color, entry.lastDist);
    }
    if (meta.name && meta.name !== entry.name) {
      entry.name = meta.name;
      entry.model.updateNameTag(entry.name, entry.color, entry.lastDist);
    }
    if (meta.plate && meta.plate !== entry.plate) {
      entry.plate = meta.plate;
      entry.model.setPlateText?.(meta.plate);
    }
    if (meta.vehicleType && meta.vehicleType !== entry.model.getVehicleType()) {
      try {
        entry.model.setVehicleType(meta.vehicleType);
      } catch (err) {
        console.warn('Uzak araç tipi değişim uyarısı:', err);
      }
    }

    const dtMs = Math.max(15, Math.min(800, now - entry.lastRxMs));
    entry.avgIntervalMs = entry.avgIntervalMs * 0.82 + dtMs * 0.18;
    // Adaptif tampon: 20 Hz WSS'de ~135 ms, dalgalı 4G'de ~225 ms -> sıçrama sıfır!
    entry.interpDelayMs = THREE.MathUtils.clamp(entry.avgIntervalMs * 2.15, 130, 240);
    entry.lastRxMs = now;

    // Gerçek harita ışınlanması (> 120 m) olursa tamponu sıfırla ve anında taşı
    const lastSnap = entry.snapshots[entry.snapshots.length - 1];
    if (lastSnap && Math.hypot(state.x - lastSnap.s.x, state.z - lastSnap.s.z) > 120) {
      entry.snapshots = [{ t: now, s: { ...state } }];
      entry.x = state.x;
      entry.y = state.y;
      entry.z = state.z;
      entry.yaw = state.yaw;
      entry.pitch = state.pitch;
      entry.roll = state.roll;
      entry.vx = Math.sin(state.yaw) * state.speed;
      entry.vz = Math.cos(state.yaw) * state.speed;
      return;
    }

    // Hız vektörünü yumuşakça hesapla (paket gecikmesi anında sönümlü kayma için)
    const dtSec = dtMs / 1000;
    const obsVx = lastSnap ? THREE.MathUtils.clamp((state.x - lastSnap.s.x) / dtSec, -45, 45) : 0;
    const obsVz = lastSnap ? THREE.MathUtils.clamp((state.z - lastSnap.s.z) / dtSec, -45, 45) : 0;
    const repVx = Math.sin(state.yaw) * state.speed;
    const repVz = Math.cos(state.yaw) * state.speed;
    entry.vx = entry.vx * 0.45 + (repVx * 0.65 + obsVx * 0.35) * 0.55;
    entry.vz = entry.vz * 0.45 + (repVz * 0.65 + obsVz * 0.35) * 0.55;

    entry.snapshots.push({ t: now, s: { ...state } });
    if (entry.snapshots.length > 10) {
      entry.snapshots.shift();
    }
  }

  syncRosterMeta(roster, myId) {
    const activeIds = new Set();
    for (const m of roster) {
      if (m.id === myId) continue;
      activeIds.add(m.id);
      const entry = this.players.get(m.id);
      if (entry) {
        let changed = false;
        if (m.color && m.color !== entry.color) {
          entry.color = m.color;
          entry.model.setColor(m.color);
          changed = true;
        }
        if (m.name && m.name !== entry.name) {
          entry.name = m.name;
          changed = true;
        }
        if (m.plate && m.plate !== entry.plate) {
          entry.plate = m.plate;
          entry.model.setPlateText?.(m.plate);
        }
        if (m.vehicleType && m.vehicleType !== entry.model.getVehicleType()) {
          try {
            entry.model.setVehicleType(m.vehicleType);
          } catch (err) {
            console.warn('Roster araç tipi değişim uyarısı:', err);
          }
        }
        if (changed) {
          entry.model.updateNameTag(entry.name, entry.color, entry.lastDist);
        }
      }
    }

    for (const pid of [...this.players.keys()]) {
      if (!activeIds.has(pid)) {
        this.removePlayer(pid);
      }
    }
  }

  removePlayer(peerId) {
    const entry = this.players.get(peerId);
    if (!entry) return;
    this.scene.remove(entry.model.root);
    entry.model.dispose();
    this.players.delete(peerId);
  }

  clearAll() {
    for (const pid of [...this.players.keys()]) {
      this.removePlayer(pid);
    }
  }

  update(dt, localCar) {
    const clampedDt = Math.min(dt, 0.05);
    const now = performance.now();
    this._labelAcc += clampedDt;
    const refreshLabels = this._labelAcc >= 0.30;
    if (refreshLabels) this._labelAcc = 0;

    // Ekstra mikro yumuşatma (renderTime geçişlerinde dahi sıfır titreşim!)
    const smoothPos = 1 - Math.exp(-16.0 * clampedDt);
    const smoothRot = 1 - Math.exp(-15.0 * clampedDt);

    for (const entry of this.players.values()) {
      const snaps = entry.snapshots;
      if (!snaps || snaps.length === 0) continue;

      const renderTime = now - entry.interpDelayMs;

      // Eski artık gerekmeyen snapshotları temizle (en az 2 tane kalsın)
      while (snaps.length > 2 && snaps[1].t <= renderTime) {
        snaps.shift();
      }

      let targetX, targetZ, targetYaw, targetPitch, targetRoll, targetSpeed, targetSteer;
      let targetBraking, targetLights, targetSignals;

      if (snaps.length >= 2 && renderTime <= snaps[snaps.length - 1].t) {
        // İki gerçek zaman damgalı paket arasında kusursuz interpolasyon!
        let i0 = 0;
        while (i0 < snaps.length - 2 && snaps[i0 + 1].t < renderTime) i0++;
        const a = snaps[i0];
        const b = snaps[i0 + 1];
        const span = Math.max(1, b.t - a.t);
        const u = Math.max(0, Math.min(1, (renderTime - a.t) / span));

        targetX = a.s.x + (b.s.x - a.s.x) * u;
        targetZ = a.s.z + (b.s.z - a.s.z) * u;
        targetYaw = lerpAngle(a.s.yaw, b.s.yaw, u);
        targetPitch = a.s.pitch + (b.s.pitch - a.s.pitch) * u;
        targetRoll = a.s.roll + (b.s.roll - a.s.roll) * u;
        targetSpeed = a.s.speed + (b.s.speed - a.s.speed) * u;
        targetSteer = a.s.steer + (b.s.steer - a.s.steer) * u;
        targetBraking = b.s.braking;
        targetLights = b.s.lights;
        targetSignals = b.s.signals;
      } else {
        // Paket geçici geciktiyse en fazla 0.25 sn sönümlü akıcı kayma (ani zıplama veya dur-kalk yok!)
        const last = snaps[snaps.length - 1];
        const overSec = Math.max(0, (renderTime - last.t) / 1000);
        const eff = Math.abs(last.s.speed) < 0.25 ? 0 : Math.min(0.25, overSec * 0.72);
        targetX = last.s.x + entry.vx * eff;
        targetZ = last.s.z + entry.vz * eff;
        targetYaw = last.s.yaw;
        targetPitch = last.s.pitch;
        targetRoll = last.s.roll;
        targetSpeed = last.s.speed;
        targetSteer = last.s.steer;
        targetBraking = last.s.braking;
        targetLights = last.s.lights;
        targetSignals = last.s.signals;
      }

      const targetY = this.heightfield ? this.heightfield.getDriveY(targetX, targetZ) : entry.y;

      entry.x += (targetX - entry.x) * smoothPos;
      entry.z += (targetZ - entry.z) * smoothPos;
      entry.y += (targetY - entry.y) * Math.min(1, smoothPos * 1.25);
      entry.yaw = lerpAngle(entry.yaw, targetYaw, smoothRot);
      entry.pitch += (targetPitch - entry.pitch) * smoothRot;
      entry.roll += (targetRoll - entry.roll) * smoothRot;
      entry.speed += (targetSpeed - entry.speed) * smoothPos;
      entry.steer += (targetSteer - entry.steer) * smoothRot;
      entry.braking = Boolean(targetBraking);

      // Online Far + Selektör (0 = kapalı, 1 = kısa far, 2 = uzun far / selektör!)
      const lightLevel = typeof targetLights === 'number' ? targetLights : targetLights ? 1 : 0;
      const lowOn = lightLevel >= 1;
      const highOn = lightLevel >= 2;
      if (lowOn !== entry.model.getHeadlights()) entry.model.setHeadlights(lowOn);
      if (highOn !== entry.model.getHighBeam()) entry.model.setHighBeam(highOn);
      if ((targetSignals || 0) !== entry.model.getSignalMode()) {
        entry.model.setSignalMode(targetSignals || 0);
      }

      entry.model.root.position.set(entry.x, entry.y, entry.z);
      entry.model.root.rotation.set(entry.pitch, entry.yaw, entry.roll, 'YXZ');

      entry.model.updateVisuals({
        steerVisual: entry.steer,
        speed: entry.speed,
        dt: clampedDt,
        braking: entry.braking,
        rollVisual: THREE.MathUtils.clamp(-entry.steer * Math.abs(entry.speed) * 0.0025, -0.07, 0.07),
        pitchVisual: entry.braking ? 0.035 : 0,
      });

      if (localCar) {
        entry.lastDist = Math.hypot(entry.x - localCar.x, entry.z - localCar.z);
        if (refreshLabels) {
          entry.model.updateNameTag(entry.name, entry.color, entry.lastDist);
        }
      }
    }
  }

  getMiniMapEntries() {
    const out = [];
    for (const entry of this.players.values()) {
      out.push({
        id: entry.id,
        name: entry.name,
        color: entry.color,
        x: entry.x,
        z: entry.z,
        yaw: entry.yaw,
        dist: entry.lastDist,
      });
    }
    return out;
  }

  showChatOnPlayer(peerId, text) {
    const entry = this.players.get(peerId);
    if (entry) entry.model.showChatBubble(text);
  }

  getDistanceTo(peerId) {
    return this.players.get(peerId)?.lastDist ?? null;
  }
}
