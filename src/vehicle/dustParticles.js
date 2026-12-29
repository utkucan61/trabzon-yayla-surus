/**
 * Hafif havuzlanmış (pooled) tekerlek tozu ve fren/drift dumanı partikül sistemi.
 * Toprak oba yolunda ve çayırda arka lastiklerden doğal Karadeniz toz bulutu,
 * betonda el frenli kaymada açık gri lastik dumanı çıkarır.
 */

import * as THREE from '../../vendor/three.module.min.js';

export class DustParticleSystem {
  constructor(scene, options = {}) {
    this.isMobile = Boolean(options?.isMobile);
    this.group = new THREE.Group();
    this.group.name = 'TireDustParticles';
    scene.add(this.group);

    const geo = new THREE.DodecahedronGeometry(0.42, 0);
    this.pool = [];
    const COUNT = this.isMobile ? 18 : 54;

    for (let i = 0; i < COUNT; i++) {
      const mat = new THREE.MeshLambertMaterial({
        color: '#a8845e',
        transparent: true,
        opacity: 0,
        depthWrite: false,
      });
      const mesh = new THREE.Mesh(geo, mat);
      mesh.visible = false;
      this.group.add(mesh);
      this.pool.push({
        mesh,
        mat,
        life: 0,
        maxLife: 0.8,
        vx: 0,
        vy: 0,
        vz: 0,
        baseScale: 0.6,
      });
    }

    this._cursor = 0;
    this._emitAcc = 0;
  }

  _spawn(x, y, z, vx, vy, vz, colorHex, scale = 0.7) {
    const p = this.pool[this._cursor];
    this._cursor = (this._cursor + 1) % this.pool.length;

    p.life = 0.001;
    p.maxLife = 0.65 + Math.random() * 0.45;
    p.vx = vx;
    p.vy = vy;
    p.vz = vz;
    p.baseScale = scale;
    p.mat.color.set(colorHex);
    p.mat.opacity = 0.42;
    p.mesh.position.set(x, y, z);
    p.mesh.rotation.set(Math.random() * 3, Math.random() * 3, 0);
    p.mesh.scale.setScalar(scale);
    p.mesh.visible = true;
  }

  update(dt, car, { snowAmount = 0, wetness = 0 } = {}) {
    const clampedDt = Math.min(dt, 0.05);
    const speedAbs = Math.abs(car.speed);

    // 1. Mevcut partikülleri güncelle
    for (let i = 0; i < this.pool.length; i++) {
      const p = this.pool[i];
      if (p.life <= 0) continue;
      p.life += clampedDt;
      if (p.life >= p.maxLife) {
        p.life = 0;
        p.mesh.visible = false;
        continue;
      }
      const t = p.life / p.maxLife;
      p.mesh.position.x += p.vx * clampedDt;
      p.mesh.position.y += p.vy * clampedDt;
      p.mesh.position.z += p.vz * clampedDt;
      p.vx *= Math.exp(-2.2 * clampedDt);
      p.vz *= Math.exp(-2.2 * clampedDt);
      const s = p.baseScale * (1 + t * 2.5);
      p.mesh.scale.setScalar(s);
      p.mat.opacity = (1 - t) * 0.36;
    }

    // 2. Yüzeye, kara ve yağmura göre arka tekerleklerden toz, kar savrulması veya yağmur spreyi üret
    const isSnowSpray = snowAmount > 0.25 && speedAbs > 3.2;
    const isRainSpray = wetness > 0.35 && speedAbs > 6.0;
    const isDusty = !isRainSpray && !isSnowSpray && (car.surface === 'dirt' || car.surface === 'offroad') && speedAbs > 3.5;
    const isSkidSmoke = car.surface === 'asphalt' && car.driftIntensity > 0.32 && speedAbs > 5.0;

    if (!isDusty && !isSkidSmoke && !isSnowSpray && !isRainSpray) return;

    const rate = isSkidSmoke ? 24 : isSnowSpray ? Math.min(26, speedAbs * 1.4) : Math.min(22, speedAbs * 1.15);
    this._emitAcc += clampedDt * rate;
    if (this._emitAcc < 1) return;
    this._emitAcc -= 1;

    const fwdX = Math.sin(car.yaw);
    const fwdZ = Math.cos(car.yaw);
    const rightX = -fwdZ;
    const rightZ = fwdX;

    const color = isSnowSpray
      ? '#eef6ff'
      : isRainSpray
        ? '#c7d9e8'
        : isSkidSmoke
          ? '#dce2e8'
          : car.surface === 'dirt'
            ? '#b49874'
            : '#768c57';

    for (const side of [-0.92, 0.92]) {
      const wx = car.x - fwdX * 1.45 + rightX * side + (Math.random() - 0.5) * 0.25;
      const wz = car.z - fwdZ * 1.45 + rightZ * side + (Math.random() - 0.5) * 0.25;
      const wy = car.y + 0.28;
      this._spawn(
        wx,
        wy,
        wz,
        -fwdX * speedAbs * 0.14 + (Math.random() - 0.5) * 1.1,
        0.95 + Math.random() * 0.75,
        -fwdZ * speedAbs * 0.14 + (Math.random() - 0.5) * 1.1,
        color,
        isSkidSmoke ? 0.52 : 0.65
      );
    }
  }
}
