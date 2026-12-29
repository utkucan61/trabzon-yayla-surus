/**
 * Karda ve Toprak/Çayır Yolda Arka Tekerleklerin Bıraktığı Gerçekçi Lastik İzleri (Ring Buffer).
 * Tek bir InstancedMesh ile 420 iz parçası -> sıfır performans kaybı!
 */

import * as THREE from '../../vendor/three.module.min.js';

export class TireTrackSystem {
  constructor(scene, heightfield, options = {}) {
    this.heightfield = heightfield;
    this.isMobile = Boolean(options?.isMobile);
    this.maxTracks = this.isMobile ? 120 : 420;
    this.cursor = 0;
    this.lastX = 999999;
    this.lastZ = 999999;

    const geo = new THREE.PlaneGeometry(0.36, 1.35);
    geo.rotateX(-Math.PI / 2);

    // Yumuşak kenarlı gerçekçi lastik izi dokusu (sert koyu dikdörtgen şerit görüntüsü yok!)
    const tc = document.createElement('canvas');
    tc.width = 64;
    tc.height = 128;
    const tctx = tc.getContext('2d');
    const tg = tctx.createRadialGradient(32, 64, 6, 32, 64, 30);
    tg.addColorStop(0.0, 'rgba(255,255,255,0.95)');
    tg.addColorStop(0.55, 'rgba(255,255,255,0.55)');
    tg.addColorStop(1.0, 'rgba(255,255,255,0.0)');
    tctx.fillStyle = tg;
    tctx.scale(1, 2.0);
    tctx.fillRect(0, 0, 64, 64);
    const trackAlpha = new THREE.CanvasTexture(tc);

    const mat = this.isMobile
      ? new THREE.MeshLambertMaterial({
          color: '#5a4938',
          alphaMap: trackAlpha,
          transparent: true,
          opacity: 0.30,
          depthWrite: false,
          polygonOffset: true,
          polygonOffsetFactor: -4,
          polygonOffsetUnits: -4,
        })
      : new THREE.MeshStandardMaterial({
          color: '#5a4938',
          alphaMap: trackAlpha,
          roughness: 0.95,
          transparent: true,
          opacity: 0.30,
          depthWrite: false,
          polygonOffset: true,
          polygonOffsetFactor: -4,
          polygonOffsetUnits: -4,
        });

    this.mesh = new THREE.InstancedMesh(geo, mat, this.maxTracks);
    this.mesh.name = 'TireTracks';
    this.mesh.frustumCulled = false;
    this.mesh.receiveShadow = true;

    const zero = new THREE.Matrix4().makeScale(0, 0, 0);
    for (let i = 0; i < this.maxTracks; i++) {
      this.mesh.setMatrixAt(i, zero);
      this.mesh.setColorAt(i, new THREE.Color('#5a4938'));
    }
    this.mesh.instanceMatrix.needsUpdate = true;
    if (this.mesh.instanceColor) this.mesh.instanceColor.needsUpdate = true;
    scene.add(this.mesh);

    this._dummy = new THREE.Object3D();
    this._col = new THREE.Color();
  }

  update(car, { snowAmount = 0 } = {}) {
    const speedAbs = Math.abs(car.speed);
    if (speedAbs < 1.2) return;

    const isSnow = snowAmount > 0.20;
    const isSoftGround = car.surface === 'dirt' || car.surface === 'offroad';
    const isSkid = car.surface === 'asphalt' && car.driftIntensity > 0.30;
    if (!isSnow && !isSoftGround && !isSkid) return;

    const distMoved = Math.hypot(car.x - this.lastX, car.z - this.lastZ);
    if (distMoved < 1.15) return;
    this.lastX = car.x;
    this.lastZ = car.z;

    const fwdX = Math.sin(car.yaw);
    const fwdZ = Math.cos(car.yaw);
    const rightX = -fwdZ;
    const rightZ = fwdX;

    // Karda serin mavi-gri çukur iz, toprakta koyu toprak izi, betonda siyah fren izi
    if (isSnow) this._col.set('#8ca0b5');
    else if (isSkid) this._col.set('#1f2328');
    else if (car.surface === 'dirt') this._col.set('#6e553b');
    else this._col.set('#4c5c34');

    const dummy = this._dummy;
    for (const side of [-0.94, 0.94]) {
      const wx = car.x - fwdX * 1.38 + rightX * side;
      const wz = car.z - fwdZ * 1.38 + rightZ * side;
      const wy = this.heightfield.getDriveY(wx, wz) + 0.04;

      dummy.position.set(wx, wy, wz);
      dummy.rotation.set(car.pitch, car.yaw, car.roll, 'YXZ');
      dummy.scale.set(1, 1, 1);
      dummy.updateMatrix();

      this.mesh.setMatrixAt(this.cursor, dummy.matrix);
      this.mesh.setColorAt(this.cursor, this._col);
      this.cursor = (this.cursor + 1) % this.maxTracks;
    }

    this.mesh.instanceMatrix.needsUpdate = true;
    if (this.mesh.instanceColor) this.mesh.instanceColor.needsUpdate = true;
  }
}
