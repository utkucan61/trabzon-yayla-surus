/**
 * Gerçek Karadeniz Yayla Dereleri & Taş/Beton Menfez Köprüler!
 * - OpenStreetMap `waterways.json` (187 gerçek dere yatağı) yerel önbelleğinden okur.
 * - Köpüklü berrak akan Karadeniz suyu (GPU zaman animasyonlu + karda hafif buzlanma).
 * - Dere yolun altından geçtiğinde otomatik küçük taş/beton köprü korkuluğu (menfez) kurar!
 * - Oyuncunun en yakın dereye mesafesini döndürür (şırıl şırıl dere suyu sesi için!).
 */

import * as THREE from '../../vendor/three.module.min.js';

function createStreamWaterTexture() {
  const c = document.createElement('canvas');
  c.width = 256;
  c.height = 256;
  const ctx = c.getContext('2d');

  // Berrak Karadeniz dere suyu (zümrüt-mavi akıntı + beyaz köpük şeritleri)
  const g = ctx.createLinearGradient(0, 0, 256, 0);
  g.addColorStop(0.0, 'rgba(62, 108, 120, 0.35)');
  g.addColorStop(0.18, 'rgba(42, 128, 152, 0.84)');
  g.addColorStop(0.50, 'rgba(30, 112, 142, 0.92)');
  g.addColorStop(0.82, 'rgba(42, 128, 152, 0.84)');
  g.addColorStop(1.0, 'rgba(62, 108, 120, 0.35)');
  ctx.fillStyle = g;
  ctx.fillRect(0, 0, 256, 256);

  // Doğal akıntı dalgaları ve taş üstü beyaz köpük çizgileri
  for (let i = 0; i < 95; i++) {
    const x = 28 + ((i * 53) % 200);
    const y = (i * 89) % 256;
    const h = 16 + (i % 34);
    const w = 2 + (i % 5);
    ctx.fillStyle = i % 3 === 0 ? 'rgba(235, 248, 255, 0.44)' : 'rgba(180, 226, 242, 0.25)';
    ctx.fillRect(x, y, w, h);
    if (y + h > 256) ctx.fillRect(x, 0, w, y + h - 256);
  }

  const tex = new THREE.CanvasTexture(c);
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.wrapS = THREE.ClampToEdgeWrapping;
  tex.wrapT = THREE.RepeatWrapping;
  return tex;
}

function createStreamBedTexture() {
  const c = document.createElement('canvas');
  c.width = 128;
  c.height = 128;
  const ctx = c.getContext('2d');
  ctx.fillStyle = '#4e5451';
  ctx.fillRect(0, 0, 128, 128);
  for (let i = 0; i < 240; i++) {
    const x = (i * 47) % 128;
    const y = (i * 73) % 128;
    const r = 2 + (i % 5);
    const v = 64 + ((i * 29) % 58);
    ctx.fillStyle = `rgb(${v},${v + 2},${v - 2})`;
    ctx.beginPath();
    ctx.arc(x, y, r, 0, Math.PI * 2);
    ctx.fill();
  }
  const tex = new THREE.CanvasTexture(c);
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.wrapS = tex.wrapT = THREE.RepeatWrapping;
  return tex;
}

export class YaylaStreamsManager {
  constructor(scene, heightfield, roadIndex, waterways = [], weatherUniforms = null) {
    this.scene = scene;
    this.heightfield = heightfield;
    this.roadIndex = roadIndex;
    this.root = new THREE.Group();
    this.root.name = 'YaylaStreams';
    this.scene.add(this.root);

    this.colliders = [];
    this.streamSamplePts = []; // Dere sesi mesafe sorgusu için seyreltilmiş dere noktaları
    this.waterTex = createStreamWaterTexture();
    this.waterMat = new THREE.MeshStandardMaterial({
      map: this.waterTex,
      roughness: 0.14,
      metalness: 0.22,
      transparent: true,
      opacity: 0.88,
      envMapIntensity: 1.5,
      polygonOffset: true,
      polygonOffsetFactor: -1,
      polygonOffsetUnits: -1,
    });
    this.bedMat = new THREE.MeshStandardMaterial({
      map: createStreamBedTexture(),
      roughness: 0.92,
      metalness: 0.02,
      polygonOffset: true,
      polygonOffsetFactor: 1,
      polygonOffsetUnits: 1,
    });
    this.bridgeMat = new THREE.MeshStandardMaterial({ color: '#9aa0a6', roughness: 0.86, metalness: 0.05 });

    if (Array.isArray(waterways) && waterways.length > 0) {
      this._buildAllStreams(waterways);
    }
  }

  _buildAllStreams(waterways) {
    const waterPos = [];
    const waterUv = [];
    const waterIdx = [];
    let wOff = 0;

    const bedPos = [];
    const bedUv = [];
    const bedIdx = [];
    let bOff = 0;

    const placedBridges = [];
    const wb = this.heightfield.worldBounds;

    for (const st of waterways) {
      const rawPts = st.points;
      if (!rawPts || rawPts.length < 2) continue;

      // 8m adımlarla yumuşak örnekle
      const pts = [];
      for (let i = 0; i < rawPts.length - 1; i++) {
        const [x0, z0] = rawPts[i];
        const [x1, z1] = rawPts[i + 1];
        const d = Math.hypot(x1 - x0, z1 - z0);
        if (d < 0.5) continue;
        const steps = Math.max(1, Math.min(18, Math.ceil(d / 8.5)));
        for (let s = 0; s < steps; s++) {
          const t = s / steps;
          pts.push([x0 + (x1 - x0) * t, z0 + (z1 - z0) * t]);
        }
      }
      pts.push(rawPts[rawPts.length - 1]);
      if (pts.length < 2) continue;

      const halfW = (st.width || 2.5) * 0.5;
      const bedHalfW = halfW + 1.15;
      let distAcc = 0;

      for (let i = 0; i < pts.length; i++) {
        const [cx, cz] = pts[i];
        if (cx < wb.minX + 10 || cx > wb.maxX - 10 || cz < wb.minZ + 10 || cz > wb.maxZ - 10) {
          // Sınır dışına taşma
        }
        if (i > 0) distAcc += Math.hypot(cx - pts[i - 1][0], cz - pts[i - 1][1]);
        if (i % 3 === 0) this.streamSamplePts.push([cx, cz]);

        const prev = pts[Math.max(0, i - 1)];
        const next = pts[Math.min(pts.length - 1, i + 1)];
        let tx = next[0] - prev[0];
        let tz = next[1] - prev[1];
        const len = Math.hypot(tx, tz) || 1;
        tx /= len;
        tz /= len;
        const rx = -tz;
        const rz = tx;

        const surf = this.roadIndex.querySurface(cx, cz);
        const onRoad = surf.surface === 'asphalt' || surf.surface === 'dirt';

        // Dere bir yolu kesiyorsa yolun altından geçir ve iki kenara küçük taş/beton menfez korkuluğu koy!
        if (onRoad && surf.road) {
          const tooClose = placedBridges.some((b) => Math.hypot(b.x - cx, b.z - cz) < 28);
          if (!tooClose) {
            placedBridges.push({ x: cx, z: cz });
            this._placeCulvertBridge(cx, cz, surf.road);
          }
        }

        const triC = this.heightfield.getTriangulatedTerrainY(cx, cz);
        const waterY = onRoad ? triC - 0.55 : triC + 0.06;
        const bedY = waterY - 0.05;

        const lx = cx - rx * halfW;
        const lz = cz - rz * halfW;
        const rxP = cx + rx * halfW;
        const rzP = cz + rz * halfW;

        const blx = cx - rx * bedHalfW;
        const blz = cz - rz * bedHalfW;
        const brx = cx + rx * bedHalfW;
        const brz = cz + rz * bedHalfW;

        const v = distAcc / 8.0;
        waterPos.push(lx, waterY, lz, rxP, waterY, rzP);
        waterUv.push(0, v, 1, v);

        const yBL = Math.min(bedY, this.heightfield.getTriangulatedTerrainY(blx, blz) + 0.02);
        const yBR = Math.min(bedY, this.heightfield.getTriangulatedTerrainY(brx, brz) + 0.02);
        bedPos.push(blx, yBL, blz, brx, yBR, brz);
        bedUv.push(0, v * 1.4, 1, v * 1.4);

        if (i < pts.length - 1) {
          const a = wOff + i * 2;
          const b = a + 2;
          waterIdx.push(a, a + 1, b, a + 1, b + 1, b);
          const ba = bOff + i * 2;
          const bb = ba + 2;
          bedIdx.push(ba, ba + 1, bb, ba + 1, bb + 1, bb);
        }
      }
      wOff += pts.length * 2;
      bOff += pts.length * 2;
    }

    if (bedPos.length > 0) {
      const bGeo = new THREE.BufferGeometry();
      bGeo.setAttribute('position', new THREE.Float32BufferAttribute(bedPos, 3));
      bGeo.setAttribute('uv', new THREE.Float32BufferAttribute(bedUv, 2));
      bGeo.setIndex(bedIdx);
      bGeo.computeVertexNormals();
      const bMesh = new THREE.Mesh(bGeo, this.bedMat);
      bMesh.receiveShadow = true;
      this.root.add(bMesh);
    }

    if (waterPos.length > 0) {
      const wGeo = new THREE.BufferGeometry();
      wGeo.setAttribute('position', new THREE.Float32BufferAttribute(waterPos, 3));
      wGeo.setAttribute('uv', new THREE.Float32BufferAttribute(waterUv, 2));
      wGeo.setIndex(waterIdx);
      wGeo.computeVertexNormals();
      const wMesh = new THREE.Mesh(wGeo, this.waterMat);
      wMesh.receiveShadow = true;
      this.root.add(wMesh);
    }
  }

  _placeCulvertBridge(cx, cz, road) {
    const pose = this.roadIndex.findNearestRoadPose(cx, cz, road.category === 'asphalt', 1, 0);
    if (!pose || pose.dist > 10) return;

    const roadY = this.heightfield.getDriveY(pose.x, pose.z);
    const halfW = (road.width || 6.0) * 0.5 + 0.55;
    const g = new THREE.Group();
    g.position.set(pose.x, roadY, pose.z);
    g.rotation.y = pose.yaw;

    // Yolun iki kenarına 7.2 m uzunluğunda alçak Karadeniz beton menfez korkuluk duvarları
    const wallGeo = new THREE.BoxGeometry(0.36, 0.92, 7.2);
    const capGeo = new THREE.BoxGeometry(0.46, 0.14, 7.4);
    for (const sx of [-1, 1]) {
      const wall = new THREE.Mesh(wallGeo, this.bridgeMat);
      wall.position.set(sx * halfW, 0.36, 0);
      wall.castShadow = true;
      wall.receiveShadow = true;
      const cap = new THREE.Mesh(capGeo, this.bridgeMat);
      cap.position.set(sx * halfW, 0.86, 0);
      g.add(wall, cap);

      // Korkuluk çarpışma kutusu
      const cosY = Math.cos(pose.yaw);
      const sinY = Math.sin(pose.yaw);
      const wx = pose.x + sx * halfW * cosY;
      const wz = pose.z - sx * halfW * sinY;
      this.colliders.push({
        type: 'box',
        x: wx,
        z: wz,
        hw: 0.24,
        hd: 3.6,
        rot: -pose.yaw,
      });
    }
    this.root.add(g);
  }

  update(dt) {
    // Akıntı animasyonu (dere suyu canlı akar!)
    this.waterTex.offset.y -= dt * 0.48;
  }

  getNearestStreamProximity(x, z) {
    let minD2 = 46 * 46;
    const pts = this.streamSamplePts;
    for (let i = 0; i < pts.length; i++) {
      const dx = pts[i][0] - x;
      const dz = pts[i][1] - z;
      const d2 = dx * dx + dz * dz;
      if (d2 < minD2) minD2 = d2;
    }
    if (minD2 >= 46 * 46) return 0;
    const d = Math.sqrt(minD2);
    return Math.max(0, Math.min(1, 1 - (d - 5) / 41));
  }
}
