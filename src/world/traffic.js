/**
 * YOĞUN & ÇEŞİTLİ KARADENİZ YAYLA TRAFİĞİ (38 Aktif 61 Plakalı Araç!):
 * - Damperli / Odun Yüklü Kamyonlar (`truck`)
 * - Trabzon – Tonya – Erikbeli Dolmuş Minibüsleri (`minibus`)
 * - Yayla Panelvan / Yük Minibüsleri (`van`)
 * - 4×4 Yayla Pikapları (`pickup`), 4×4 SUV (`suv`) ve Klasik Toroslar (`toros`)
 * - Oyuncu haritada nereye giderse gitsin (Erikbeli, Foleya, Kefli, Kadırga) uzakta kalan
 *   trafik araçları akıllıca bulunduğun bölgeye taşınır -> yollar her zaman canlı kalır!
 */

import * as THREE from '../../vendor/three.module.min.js';
import { createCarModel } from '../vehicle/carModel.js';

const TRAFFIC_FLEET = [
  { type: 'truck', color: '#dc2626', plate: '61 K 4821', speed: 9.2 },
  { type: 'minibus', color: '#f8fafc', plate: '61 M 0461', speed: 12.2 },
  { type: 'toros', color: '#f1f5f9', plate: '61 TR 418', speed: 13.0 },
  { type: 'van', color: '#e2e8f0', plate: '61 D 2904', speed: 12.6 },
  { type: 'pickup', color: '#1e3a8a', plate: '61 AK 702', speed: 14.0 },
  { type: 'suv', color: '#374151', plate: '61 TN 261', speed: 14.8 },
  { type: 'truck', color: '#1d4ed8', plate: '61 K 7710', speed: 8.8 },
  { type: 'toros', color: '#b91c1c', plate: '61 KD 819', speed: 12.4 },
  { type: 'pickup', color: '#14532d', plate: '61 ER 504', speed: 13.4 },
  { type: 'minibus', color: '#f8fafc', plate: '61 M 0822', speed: 11.8 },
  { type: 'van', color: '#cbd5e1', plate: '61 TN 942', speed: 12.9 },
  { type: 'suv', color: '#1f2937', plate: '61 BS 361', speed: 14.5 },
  { type: 'truck', color: '#f59e0b', plate: '61 K 1967', speed: 9.0 },
  { type: 'toros', color: '#d97706', plate: '61 OF 912', speed: 12.6 },
  { type: 'pickup', color: '#e2e8f0', plate: '61 VK 610', speed: 13.8 },
  { type: 'minibus', color: '#f8fafc', plate: '61 M 0195', speed: 12.0 },
  { type: 'suv', color: '#7f1d1d', plate: '61 MC 234', speed: 14.2 },
  { type: 'van', color: '#1e293b', plate: '61 AR 883', speed: 13.1 },
  { type: 'toros', color: '#1e40af', plate: '61 SR 741', speed: 12.1 },
  { type: 'truck', color: '#f8fafc', plate: '61 K 5502', speed: 8.9 },
  { type: 'pickup', color: '#3f3f46', plate: '61 AR 552', speed: 13.6 },
  { type: 'minibus', color: '#f8fafc', plate: '61 M 0614', speed: 12.3 },
  { type: 'toros', color: '#f8fafc', plate: '61 YK 309', speed: 12.8 },
  { type: 'van', color: '#94a3b8', plate: '61 KL 405', speed: 12.5 },
  { type: 'suv', color: '#0f766e', plate: '61 DZ 884', speed: 14.6 },
  { type: 'pickup', color: '#991b1b', plate: '61 KP 616', speed: 13.2 },
  { type: 'truck', color: '#166534', plate: '61 K 3318', speed: 9.1 },
  { type: 'toros', color: '#475569', plate: '61 HB 145', speed: 12.5 },
  { type: 'suv', color: '#e5e7eb', plate: '61 TS 1967', speed: 15.0 },
  { type: 'minibus', color: '#f8fafc', plate: '61 M 0931', speed: 11.9 },
  { type: 'van', color: '#f8fafc', plate: '61 AC 712', speed: 12.7 },
  { type: 'pickup', color: '#1e293b', plate: '61 KL 611', speed: 13.5 },
  { type: 'truck', color: '#7c2d12', plate: '61 K 8204', speed: 8.7 },
  { type: 'suv', color: '#1e3a8a', plate: '61 FL 610', speed: 14.4 },
  { type: 'minibus', color: '#f8fafc', plate: '61 M 0719', speed: 12.1 },
  { type: 'van', color: '#334155', plate: '61 ER 302', speed: 12.8 },
  { type: 'pickup', color: '#b45309', plate: '61 KD 440', speed: 13.7 },
  { type: 'suv', color: '#15803d', plate: '61 TN 808', speed: 14.1 },
];

export class YaylaTrafficManager {
  constructor(scene, roadIndex, heightfield, options = {}) {
    this.scene = scene;
    this.heightfield = heightfield;
    this.isMobile = Boolean(options?.isMobile);
    this.densityMode = this.isMobile ? 'normal' : 'dense'; // 'off' | 'normal' | 'dense'
    this.enabled = true;
    this.agents = [];
    this.concreteRoads = [];
    this._relocateAcc = 0;
    const fleet = this.isMobile ? TRAFFIC_FLEET.slice(0, 6) : TRAFFIC_FLEET;

    // En uzun 10 beton/ana yolu seç (Erikbeli-Foleya-Kefli-Kadırga + Acısu/Tonya/Kürtün hatları)
    const concreteRoads = roadIndex.roads
      .filter((r) => r.category === 'asphalt' && r.points.length >= 14)
      .map((r) => {
        const cum = [0];
        for (let k = 1; k < r.points.length; k++) {
          cum.push(cum[k - 1] + Math.hypot(r.points[k][0] - r.points[k - 1][0], r.points[k][2] - r.points[k - 1][2]));
        }
        return { pts: r.points, cum, totalLen: cum[cum.length - 1] };
      })
      .filter((r) => r.totalLen >= 180)
      .sort((a, b) => b.totalLen - a.totalLen)
      .slice(0, 10);

    this.concreteRoads = concreteRoads;
    if (concreteRoads.length === 0) return;

    const totalRoadLen = concreteRoads.reduce((s, r) => s + r.totalLen, 0);
    const roadSlots = [];
    for (let rIdx = 0; rIdx < concreteRoads.length; rIdx++) {
      const share = Math.max(1, Math.round((concreteRoads[rIdx].totalLen / totalRoadLen) * fleet.length));
      for (let s = 0; s < share; s++) roadSlots.push(rIdx);
    }

    for (let i = 0; i < fleet.length; i++) {
      const roadIdx = roadSlots[i % roadSlots.length];
      const road = concreteRoads[roadIdx];
      const spec = fleet[i];

      const model = createCarModel({
        color: spec.color,
        type: spec.type,
        plateText: spec.plate,
        enableSpotlights: false,
        isTraffic: true,
      });
      scene.add(model.root);

      const startFrac = ((i * 0.293 + 0.05) % 0.92) + 0.04;
      const agent = {
        index: i,
        roadIdx,
        type: spec.type,
        model,
        pts: road.pts,
        cum: road.cum,
        totalLen: road.totalLen,
        dist: startFrac * road.totalLen,
        dir: i % 2 === 0 ? 1 : -1,
        targetSpeed: spec.speed,
        curSpeed: spec.speed,
        x: 0,
        z: 0,
      };
      const pose = this._sampleRoadAt(agent, agent.dist);
      agent.x = pose.x;
      agent.z = pose.z;
      this.agents.push(agent);
    }
  }

  _activeCount() {
    if (this.densityMode === 'off') return 0;
    if (this.densityMode === 'normal') return Math.min(18, this.agents.length);
    return this.agents.length;
  }

  setDensityMode(mode) {
    if (mode !== 'off' && mode !== 'normal' && mode !== 'dense') return;
    this.densityMode = mode;
    this.enabled = mode !== 'off';
    const limit = this._activeCount();
    for (let i = 0; i < this.agents.length; i++) {
      if (i >= limit) this.agents[i].model.root.visible = false;
    }
  }

  getDensityMode() {
    return this.densityMode;
  }

  cycleDensityMode() {
    const order = ['dense', 'normal', 'off'];
    const next = order[(order.indexOf(this.densityMode) + 1) % order.length];
    this.setDensityMode(next);
    return next;
  }

  setEnabled(on) {
    this.setDensityMode(on ? 'dense' : 'off');
  }

  isEnabled() {
    return this.enabled;
  }

  _sampleRoadAt(agent, d) {
    const { pts, cum, totalLen } = agent;
    const clamped = Math.max(0.5, Math.min(totalLen - 0.5, d));
    let lo = 0;
    let hi = cum.length - 2;
    while (lo < hi) {
      const mid = (lo + hi) >> 1;
      if (cum[mid + 1] < clamped) lo = mid + 1;
      else hi = mid;
    }
    const segLen = Math.max(0.01, cum[lo + 1] - cum[lo]);
    const t = (clamped - cum[lo]) / segLen;
    const p0 = pts[lo];
    const p1 = pts[lo + 1];
    let tx = (p1[0] - p0[0]) * agent.dir;
    let tz = (p1[2] - p0[2]) * agent.dir;
    const len = Math.hypot(tx, tz) || 1;
    tx /= len;
    tz /= len;
    // Genişletilmiş yolda rahat sağ şerit ofseti (~2.05m sağa)
    const rightX = -tz;
    const rightZ = tx;
    const x = p0[0] + (p1[0] - p0[0]) * t + rightX * 2.05;
    const y = p0[1] + (p1[1] - p0[1]) * t + 0.06;
    const z = p0[2] + (p1[2] - p0[2]) * t + rightZ * 2.05;
    const dy = (p1[1] - p0[1]) * agent.dir;
    const pitch = -Math.atan2(dy, Math.max(0.5, segLen));
    const yaw = Math.atan2(tx, tz);
    return { x, y, z, yaw, pitch, tx, tz };
  }

  _tryRelocateNearPlayer(agent, playerCar) {
    // Oyuncudan 220m - 1050m mesafede uygun bir ana yol noktası bul (gözünün önünde belirmez!)
    let best = null;
    for (let rIdx = 0; rIdx < this.concreteRoads.length; rIdx++) {
      const road = this.concreteRoads[rIdx];
      const step = Math.max(2, Math.floor(road.pts.length / 18));
      for (let k = 2; k < road.pts.length - 2; k += step) {
        const pt = road.pts[k];
        const d = Math.hypot(pt[0] - playerCar.x, pt[2] - playerCar.z);
        if (d > 240 && d < 980) {
          if (!best || Math.random() < 0.35) {
            best = { roadIdx: rIdx, road, dist: road.cum[k] };
          }
        }
      }
    }
    if (!best) return;
    agent.roadIdx = best.roadIdx;
    agent.pts = best.road.pts;
    agent.cum = best.road.cum;
    agent.totalLen = best.road.totalLen;
    agent.dist = best.dist;
    agent.dir = Math.random() < 0.5 ? 1 : -1;
    const pose = this._sampleRoadAt(agent, agent.dist);
    agent.x = pose.x;
    agent.z = pose.z;
  }

  update(dt, playerCar, isNight = false) {
    const limit = this._activeCount();
    if (limit === 0) return;
    const clampedDt = Math.min(dt, 0.05);

    this._relocateAcc += clampedDt;
    const allowRelocate = this._relocateAcc >= 2.2;
    if (allowRelocate) this._relocateAcc = 0;
    let relocatedThisTick = 0;

    for (let i = 0; i < limit; i++) {
      const a = this.agents[i];
      let dPlayer = Math.hypot(a.x - playerCar.x, a.z - playerCar.z);

      // Çok uzakta (>1.75 km) kalan araçları kademeli olarak oyuncunun bulunduğu hatta taşı!
      if (allowRelocate && dPlayer > 1750 && relocatedThisTick < 3) {
        this._tryRelocateNearPlayer(a, playerCar);
        dPlayer = Math.hypot(a.x - playerCar.x, a.z - playerCar.z);
        relocatedThisTick++;
      }

      const visDist = this.isMobile ? 540 : 1200;
      const near = dPlayer < visDist;
      a.model.root.visible = near;

      let desired = a.targetSpeed;
      if (dPlayer < 16) desired = 0;
      else if (dPlayer < 34) desired = a.targetSpeed * 0.42;

      for (let j = 0; j < limit; j++) {
        if (j === i) continue;
        const b = this.agents[j];
        if (b.roadIdx === a.roadIdx && b.dir === a.dir) {
          const gap = (b.dist - a.dist) * a.dir;
          if (gap > 0 && gap < 26) {
            desired = Math.min(desired, gap < 14 ? 0 : b.curSpeed * 0.72);
          }
        }
      }

      a.curSpeed += (desired - a.curSpeed) * Math.min(1, clampedDt * 3.6);

      a.dist += a.curSpeed * a.dir * clampedDt;
      if (a.dist >= a.totalLen - 8) {
        a.dist = a.totalLen - 8;
        a.dir = -1;
      } else if (a.dist <= 8) {
        a.dist = 8;
        a.dir = 1;
      }

      const pose = this._sampleRoadAt(a, a.dist);
      a.x = pose.x;
      a.z = pose.z;

      if (!near) continue;

      // Yol spline kotunu doğrudan kullan (araç başı 9x Catmull-Rom taraması sıfırlandı -> 100x daha hızlı!)
      a.model.root.position.set(pose.x, pose.y, pose.z);
      a.model.root.rotation.order = 'YXZ';
      a.model.root.rotation.set(pose.pitch, pose.yaw, 0);
      if (a.model.getHeadlights() !== isNight) a.model.setHeadlights(isNight);
      a.model.updateVisuals(0, a.curSpeed, clampedDt, a.curSpeed < 1.5, 0, 0);
    }
  }
}
