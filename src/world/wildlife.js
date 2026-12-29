/**
 * CANLI HAREKETLİ KARADENİZ YAYLA YABAN HAYATI & ÇAYIR CANLILARI!
 * - Ormanda arada bir görünen animasyonlu **Karadeniz Boz Ayısı** (4 ayak yürür, araba yaklaşınca/kornada ormana kaçar!)
 * - Çayırda ağır ağır yürüyen, başını eğip otlayan, kuyruk sallayan canlı **Yayla İnekleri**
 * - Orman açıklıklarında dolaşan, arabadan ürküp koşan **Karaca / Tilki**
 */

import * as THREE from '../../vendor/three.module.min.js';

function seededRng(seed) {
  let s = seed >>> 0;
  return () => {
    s = (s * 1664525 + 1013904223) >>> 0;
    return s / 4294967296;
  };
}

export class YaylaWildlifeManager {
  constructor(scene, heightfield, roadIndex, forestSampler, options = {}) {
    this.scene = scene;
    this.heightfield = heightfield;
    this.roadIndex = roadIndex;
    this.forestSampler = forestSampler;
    this.isMobile = Boolean(options?.isMobile);

    this.root = new THREE.Group();
    this.root.name = 'YaylaWildlife';
    this.scene.add(this.root);

    this.animals = [];
    // Mobilde gereksiz çok-parçalı yaban hayatı mesh'lerini atla (yüzlerce draw call tasarrufu!)
    if (this.isMobile) return;
    this._buildSharedMaterials();
    this._spawnBears();
    this._spawnCows();
    this._spawnDeer();
  }

  _buildSharedMaterials() {
    this.mats = {
      bearDark: new THREE.MeshStandardMaterial({ color: '#3b2416', roughness: 0.95 }),
      bearSnout: new THREE.MeshStandardMaterial({ color: '#6b4730', roughness: 0.90 }),
      cowWhite: new THREE.MeshStandardMaterial({ color: '#f3f1ea', roughness: 0.90 }),
      cowBrown: new THREE.MeshStandardMaterial({ color: '#7a4b2a', roughness: 0.90 }),
      cowBlack: new THREE.MeshStandardMaterial({ color: '#222222', roughness: 0.90 }),
      deerCoat: new THREE.MeshStandardMaterial({ color: '#9c6639', roughness: 0.88 }),
      deerBelly: new THREE.MeshStandardMaterial({ color: '#e6d5bc', roughness: 0.92 }),
      dark: new THREE.MeshStandardMaterial({ color: '#18181b', roughness: 0.85 }),
    };
  }

  _createBearMesh() {
    const g = new THREE.Group();
    // Geniş omuzlu, iri Karadeniz Boz Ayısı
    const body = new THREE.Mesh(new THREE.BoxGeometry(0.92, 0.86, 1.68), this.mats.bearDark);
    body.position.set(0, 1.02, 0);
    body.castShadow = true;
    const hump = new THREE.Mesh(new THREE.BoxGeometry(0.84, 0.34, 0.65), this.mats.bearDark);
    hump.position.set(0, 1.44, 0.36);

    const headPivot = new THREE.Group();
    headPivot.position.set(0, 1.18, 0.86);
    const head = new THREE.Mesh(new THREE.BoxGeometry(0.56, 0.50, 0.56), this.mats.bearDark);
    head.position.set(0, 0, 0.18);
    const snout = new THREE.Mesh(new THREE.BoxGeometry(0.30, 0.24, 0.32), this.mats.bearSnout);
    snout.position.set(0, -0.07, 0.48);
    const nose = new THREE.Mesh(new THREE.BoxGeometry(0.14, 0.10, 0.08), this.mats.dark);
    nose.position.set(0, -0.02, 0.64);
    for (const ex of [-0.20, 0.20]) {
      const ear = new THREE.Mesh(new THREE.BoxGeometry(0.14, 0.14, 0.10), this.mats.bearDark);
      ear.position.set(ex, 0.26, 0.12);
      headPivot.add(ear);
    }
    headPivot.add(head, snout, nose);

    const legs = [];
    const legGeo = new THREE.BoxGeometry(0.28, 0.72, 0.30);
    for (const [lx, lz, phase] of [
      [-0.30, 0.56, 0],
      [0.30, 0.56, Math.PI],
      [-0.30, -0.56, Math.PI],
      [0.30, -0.56, 0],
    ]) {
      const piv = new THREE.Group();
      piv.position.set(lx, 0.72, lz);
      const leg = new THREE.Mesh(legGeo, this.mats.bearDark);
      leg.position.set(0, -0.34, 0);
      leg.castShadow = true;
      piv.add(leg);
      g.add(piv);
      legs.push({ piv, phase });
    }

    const tail = new THREE.Mesh(new THREE.BoxGeometry(0.16, 0.16, 0.18), this.mats.bearDark);
    tail.position.set(0, 1.05, -0.88);

    g.add(body, hump, headPivot, tail);
    return { group: g, headPivot, legs, tail };
  }

  _createCowMesh(isBrown) {
    const g = new THREE.Group();
    const coat = isBrown ? this.mats.cowBrown : this.mats.cowWhite;
    const body = new THREE.Mesh(new THREE.BoxGeometry(0.84, 0.88, 1.72), coat);
    body.position.set(0, 1.08, 0);
    body.castShadow = true;
    g.add(body);

    if (!isBrown) {
      const spot = new THREE.Mesh(new THREE.BoxGeometry(0.87, 0.52, 0.68), this.mats.cowBlack);
      spot.position.set(0, 1.14, -0.18);
      g.add(spot);
    }

    const headPivot = new THREE.Group();
    headPivot.position.set(0, 1.18, 0.84);
    const neck = new THREE.Mesh(new THREE.BoxGeometry(0.42, 0.42, 0.35), coat);
    neck.position.set(0, -0.05, 0.12);
    const head = new THREE.Mesh(new THREE.BoxGeometry(0.46, 0.46, 0.54), coat);
    head.position.set(0, -0.10, 0.38);
    for (const hx of [-0.18, 0.18]) {
      const horn = new THREE.Mesh(new THREE.ConeGeometry(0.04, 0.22, 6), this.mats.deerBelly);
      horn.position.set(hx, 0.16, 0.30);
      horn.rotation.z = -Math.sign(hx) * 0.45;
      headPivot.add(horn);
    }
    headPivot.add(neck, head);

    const legs = [];
    const legGeo = new THREE.BoxGeometry(0.20, 0.72, 0.20);
    for (const [lx, lz, phase] of [
      [-0.25, 0.58, 0],
      [0.25, 0.58, Math.PI],
      [-0.25, -0.58, Math.PI],
      [0.25, -0.58, 0],
    ]) {
      const piv = new THREE.Group();
      piv.position.set(lx, 0.72, lz);
      const leg = new THREE.Mesh(legGeo, this.mats.cowBlack);
      leg.position.set(0, -0.36, 0);
      piv.add(leg);
      g.add(piv);
      legs.push({ piv, phase });
    }

    const tail = new THREE.Group();
    tail.position.set(0, 1.18, -0.86);
    const tailBar = new THREE.Mesh(new THREE.BoxGeometry(0.06, 0.54, 0.06), this.mats.cowBlack);
    tailBar.position.set(0, -0.25, 0);
    tail.add(tailBar);

    g.add(headPivot, tail);
    return { group: g, headPivot, legs, tail };
  }

  _createDeerMesh() {
    const g = new THREE.Group();
    const body = new THREE.Mesh(new THREE.BoxGeometry(0.48, 0.50, 1.18), this.mats.deerCoat);
    body.position.set(0, 0.92, 0);
    body.castShadow = true;
    const belly = new THREE.Mesh(new THREE.BoxGeometry(0.44, 0.18, 1.05), this.mats.deerBelly);
    belly.position.set(0, 0.70, 0);

    const headPivot = new THREE.Group();
    headPivot.position.set(0, 1.08, 0.54);
    const neck = new THREE.Mesh(new THREE.BoxGeometry(0.22, 0.48, 0.22), this.mats.deerCoat);
    neck.position.set(0, 0.18, 0.08);
    neck.rotation.x = 0.25;
    const head = new THREE.Mesh(new THREE.BoxGeometry(0.24, 0.22, 0.38), this.mats.deerCoat);
    head.position.set(0, 0.40, 0.24);
    for (const ex of [-0.10, 0.10]) {
      const ear = new THREE.Mesh(new THREE.BoxGeometry(0.06, 0.18, 0.08), this.mats.deerCoat);
      ear.position.set(ex, 0.52, 0.12);
      ear.rotation.z = -Math.sign(ex) * 0.25;
      headPivot.add(ear);
    }
    headPivot.add(neck, head);

    const legs = [];
    const legGeo = new THREE.BoxGeometry(0.11, 0.72, 0.11);
    for (const [lx, lz, phase] of [
      [-0.15, 0.42, 0],
      [0.15, 0.42, Math.PI],
      [-0.15, -0.42, Math.PI],
      [0.15, -0.42, 0],
    ]) {
      const piv = new THREE.Group();
      piv.position.set(lx, 0.72, lz);
      const leg = new THREE.Mesh(legGeo, this.mats.deerCoat);
      leg.position.set(0, -0.36, 0);
      piv.add(leg);
      g.add(piv);
      legs.push({ piv, phase });
    }

    const tail = new THREE.Mesh(new THREE.BoxGeometry(0.12, 0.14, 0.10), this.mats.deerBelly);
    tail.position.set(0, 0.98, -0.62);

    g.add(body, belly, headPivot, tail);
    return { group: g, headPivot, legs, tail };
  }

  _spawnBears() {
    // Erikbeli orman kenarı, Foleya yolu ormanı, Kefli batı ormanı ve ara çam ormanlarında 14 Karadeniz Boz Ayısı!
    const anchors = [
      { x: -110, z: -260 },   // Erikbeli - Foleya ormanı
      { x: 140, z: -180 },    // Erikbeli doğu çamlık
      { x: -320, z: -610 },   // Foleya çam ormanı
      { x: 480, z: 320 },     // Erikbeli - Kefli orman yamacı
      { x: 1220, z: 890 },    // Orta çam ormanı
      { x: 2150, z: 860 },    // Kefli öncesi çamlık
      { x: 3420, z: 1360 },   // Kefli Obası batı orman dibi!
      { x: 3490, z: 1460 },   // Kefli alt çam ormanı
      { x: 4520, z: 1120 },   // Kefli - Kadırga orman sınırı
      { x: 5620, z: 910 },    // Yüksek çamlık
      { x: 6850, z: 790 },    // Kadırga altı orman
      { x: -180, z: 420 },    // Alt Mahalle ormanı
    ];

    const rng = seededRng(61061);
    for (const pt of anchors) {
      const mesh = this._createBearMesh();
      const y = this.heightfield.getTriangulatedTerrainY(pt.x, pt.z);
      mesh.group.position.set(pt.x, y, pt.z);
      this.root.add(mesh.group);
      this.animals.push({
        kind: 'bear',
        ...mesh,
        homeX: pt.x,
        homeZ: pt.z,
        x: pt.x,
        z: pt.z,
        yaw: rng() * Math.PI * 2,
        targetYaw: rng() * Math.PI * 2,
        speed: 0,
        walkPhase: rng() * 10,
        state: 'wander', // 'wander' | 'idle' | 'flee'
        stateTimer: 3 + rng() * 5,
      });
    }
  }

  _spawnCows() {
    // Erikbeli, Kefli Obası ve Kadırga Yaylası çayırlarında canlı yürüyen & otlayan 32 yayla ineği!
    const meadowZones = [
      { cx: 65, cz: 40, r: 90, count: 5 },       // Erikbeli çayırı
      { cx: 190, cz: -45, r: 95, count: 4 },     // Erikbeli üst çayır
      { cx: 3680, cz: 1340, r: 120, count: 6 },  // Kefli Obası çayırları
      { cx: 3920, cz: 1520, r: 110, count: 4 },  // Kefli doğu merası
      { cx: 9080, cz: 1620, r: 130, count: 7 },  // Kadırga Yaylası merası
      { cx: 9420, cz: 1580, r: 130, count: 6 },  // Kadırga doğu çayırı
    ];
    const rng = seededRng(61991);
    let idx = 0;
    for (const z of meadowZones) {
      for (let i = 0; i < z.count; i++) {
        let px = z.cx;
        let pz = z.cz;
        for (let tries = 0; tries < 10; tries++) {
          const a = rng() * Math.PI * 2;
          const d = 12 + rng() * z.r;
          const tx = z.cx + Math.cos(a) * d;
          const tz = z.cz + Math.sin(a) * d;
          if (!this.roadIndex.isNearRoad(tx, tz, 9)) {
            px = tx;
            pz = tz;
            break;
          }
        }
        const mesh = this._createCowMesh(idx++ % 3 === 0);
        const y = this.heightfield.getTriangulatedTerrainY(px, pz);
        mesh.group.position.set(px, y, pz);
        this.root.add(mesh.group);
        this.animals.push({
          kind: 'cow',
          ...mesh,
          homeX: px,
          homeZ: pz,
          x: px,
          z: pz,
          yaw: rng() * Math.PI * 2,
          targetYaw: rng() * Math.PI * 2,
          speed: 0,
          walkPhase: rng() * 10,
          state: i % 2 === 0 ? 'graze' : 'wander',
          stateTimer: 4 + rng() * 7,
        });
      }
    }
  }

  _spawnDeer() {
    const spots = [
      { x: -165, z: -380 },
      { x: 260, z: 180 },
      { x: 1650, z: 980 },
      { x: 3100, z: 1210 },
      { x: 3560, z: 1310 },
      { x: 4880, z: 1040 },
      { x: 6420, z: 730 },
      { x: 8250, z: 920 },
      { x: -240, z: -740 },
      { x: 8900, z: 1380 },
    ];
    const rng = seededRng(61777);
    for (const sp of spots) {
      const mesh = this._createDeerMesh();
      const y = this.heightfield.getTriangulatedTerrainY(sp.x, sp.z);
      mesh.group.position.set(sp.x, y, sp.z);
      this.root.add(mesh.group);
      this.animals.push({
        kind: 'deer',
        ...mesh,
        homeX: sp.x,
        homeZ: sp.z,
        x: sp.x,
        z: sp.z,
        yaw: rng() * Math.PI * 2,
        targetYaw: rng() * Math.PI * 2,
        speed: 0,
        walkPhase: rng() * 10,
        state: 'wander',
        stateTimer: 3 + rng() * 5,
      });
    }
  }

  update(dt, car, honking = false) {
    const clampedDt = Math.min(dt, 0.05);
    const wb = this.heightfield.worldBounds;

    for (let i = 0; i < this.animals.length; i++) {
      const a = this.animals[i];
      const dxCar = a.x - car.x;
      const dzCar = a.z - car.z;
      const dCar = Math.hypot(dxCar, dzCar);

      // 320m dışındaki hayvanları gizle (0 GPU/CPU maliyeti!)
      const visible = dCar < 320;
      a.group.visible = visible;
      if (!visible) continue;

      a.stateTimer -= clampedDt;

      // Araba yaklaşınca veya korna çalınca Boz Ayı & Karaca dönüp ormana doğru kaçar!
      const scareDist = honking ? (a.kind === 'cow' ? 22 : 68) : a.kind === 'cow' ? 12 : 36;
      if (dCar < scareDist) {
        a.state = 'flee';
        a.stateTimer = a.kind === 'cow' ? 2.5 : 5.5;
        a.targetYaw = Math.atan2(dxCar, dzCar);
      } else if (a.stateTimer <= 0) {
        // Ev bölgesinden fazla uzaklaşmışsa merkeze doğru dön
        const dh = Math.hypot(a.x - a.homeX, a.z - a.homeZ);
        if (dh > 55) {
          a.state = 'wander';
          a.targetYaw = Math.atan2(a.homeX - a.x, a.homeZ - a.z) + (Math.random() - 0.5) * 0.6;
          a.stateTimer = 5 + Math.random() * 4;
        } else if (Math.random() < (a.kind === 'cow' ? 0.55 : 0.35)) {
          a.state = a.kind === 'cow' ? 'graze' : 'idle';
          a.stateTimer = 3.5 + Math.random() * 5.5;
        } else {
          a.state = 'wander';
          a.targetYaw = a.yaw + (Math.random() - 0.5) * 2.2;
          a.stateTimer = 3.5 + Math.random() * 5.0;
        }
      }

      let desiredSpeed = 0;
      if (a.state === 'flee') {
        desiredSpeed = a.kind === 'deer' ? 6.8 : a.kind === 'bear' ? 4.4 : 2.1;
      } else if (a.state === 'wander') {
        desiredSpeed = a.kind === 'deer' ? 2.0 : a.kind === 'bear' ? 1.55 : 0.85;
      }

      // Yola çıkmak üzereyse yavaşça geri dön
      const nextX = a.x + Math.sin(a.yaw) * desiredSpeed * clampedDt;
      const nextZ = a.z + Math.cos(a.yaw) * desiredSpeed * clampedDt;
      if (desiredSpeed > 0.1 && this.roadIndex.isNearRoad(nextX, nextZ, a.kind === 'cow' ? 5.5 : 3.5)) {
        a.targetYaw += Math.PI * 0.75;
        desiredSpeed *= 0.25;
      }

      // Yumuşak dönüş & hareket
      let diff = ((a.targetYaw - a.yaw + Math.PI) % (Math.PI * 2)) - Math.PI;
      if (diff < -Math.PI) diff += Math.PI * 2;
      a.yaw += diff * Math.min(1, clampedDt * (a.state === 'flee' ? 5.2 : 2.4));
      a.speed += (desiredSpeed - a.speed) * Math.min(1, clampedDt * 4.5);

      const nx = Math.max(wb.minX + 15, Math.min(wb.maxX - 15, a.x + Math.sin(a.yaw) * a.speed * clampedDt));
      const nz = Math.max(wb.minZ + 15, Math.min(wb.maxZ - 15, a.z + Math.cos(a.yaw) * a.speed * clampedDt));
      a.x = nx;
      a.z = nz;

      const y = this.heightfield.getTriangulatedTerrainY(a.x, a.z);
      const yF = this.heightfield.getTriangulatedTerrainY(a.x + Math.sin(a.yaw) * 0.8, a.z + Math.cos(a.yaw) * 0.8);
      const pitch = THREE.MathUtils.clamp(-Math.atan2(yF - y, 0.8), -0.35, 0.35);

      a.group.position.set(a.x, y, a.z);
      a.group.rotation.order = 'YXZ';
      a.group.rotation.set(pitch, a.yaw, 0);

      // Bacak yürüyüş animasyonu
      if (a.speed > 0.12) {
        a.walkPhase += clampedDt * (3.2 + a.speed * 1.9);
        const swing = Math.min(0.58, 0.22 + a.speed * 0.08);
        for (const lg of a.legs) {
          lg.piv.rotation.x = Math.sin(a.walkPhase + lg.phase) * swing;
        }
      } else {
        for (const lg of a.legs) {
          lg.piv.rotation.x *= Math.max(0, 1 - clampedDt * 6);
        }
      }

      // Baş otlama / etrafa bakma & kuyruk sallama animasyonu
      if (a.headPivot) {
        const targetHeadX = a.state === 'graze' ? 0.52 + Math.sin(performance.now() * 0.004 + i) * 0.12 : 0;
        a.headPivot.rotation.x += (targetHeadX - a.headPivot.rotation.x) * Math.min(1, clampedDt * 3.5);
        a.headPivot.rotation.y = a.state === 'idle' ? Math.sin(performance.now() * 0.0018 + i) * 0.32 : 0;
      }
      if (a.tail && a.kind === 'cow') {
        a.tail.rotation.z = Math.sin(performance.now() * 0.005 + i * 2) * 0.28;
      }
    }
  }
}
