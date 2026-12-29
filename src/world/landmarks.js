/**
 * Gerçek Trabzon Yayla Simgesel Yapıları, Yön Tabelaları, Çeşmeler, Bayrak ve Baca Dumanı:
 * - Erikbeli Merkezi: Lokanta & Çay Ocağı tabelaları, Tonya / Acısu / Foleya / Alt Mahalle / Kadırga yön levhaları, Taş Çeşme, Türk Bayrağı
 * - Erikbeli – Foleya Arası: Tepe üstü Erikbeli Jandarma Karakol Komutanlığı + Gözcü/Nöbet Kulübesi & Foleya Mountain Resort giriş tabelası
 * - Kefli Obası: Giriş yön tabelası & taş yayla çeşmesi
 * - Kadırga Yaylası: Kadırga Pazarı Camii (minareli), dalgalanan Türk Bayrağı, taş çeşme
 * - Kışın / akşamları yakındaki yayla evlerinin bacalarından süzülen gerçekçi ince duman!
 */

import * as THREE from '../../vendor/three.module.min.js';

function createHighwaySignTexture(lines, bgHex = '#14532d', borderHex = '#f8fafc') {
  const c = document.createElement('canvas');
  c.width = 512;
  c.height = 256;
  const ctx = c.getContext('2d');
  ctx.fillStyle = bgHex;
  ctx.fillRect(0, 0, 512, 256);
  ctx.strokeStyle = borderHex;
  ctx.lineWidth = 10;
  ctx.strokeRect(12, 12, 488, 232);

  ctx.fillStyle = '#ffffff';
  ctx.textAlign = 'left';
  ctx.textBaseline = 'middle';
  const step = 200 / Math.max(1, lines.length);
  for (let i = 0; i < lines.length; i++) {
    ctx.font = i === 0 ? 'bold 34px "Segoe UI", sans-serif' : '700 30px "Segoe UI", sans-serif';
    ctx.fillStyle = lines[i].accent ? '#fde047' : '#ffffff';
    ctx.fillText(lines[i].text, 34, 48 + step * (i + 0.35), 444);
  }
  const tex = new THREE.CanvasTexture(c);
  tex.colorSpace = THREE.SRGBColorSpace;
  return tex;
}

function createTurkishFlagTexture() {
  const c = document.createElement('canvas');
  c.width = 256;
  c.height = 170;
  const ctx = c.getContext('2d');
  ctx.fillStyle = '#e30a17';
  ctx.fillRect(0, 0, 256, 170);
  // Hilal
  ctx.fillStyle = '#ffffff';
  ctx.beginPath();
  ctx.arc(92, 85, 42, 0, Math.PI * 2);
  ctx.fill();
  ctx.fillStyle = '#e30a17';
  ctx.beginPath();
  ctx.arc(104, 85, 34, 0, Math.PI * 2);
  ctx.fill();
  // Yıldız
  ctx.fillStyle = '#ffffff';
  ctx.beginPath();
  const cx = 148, cy = 85, rOut = 20, rIn = 8;
  for (let i = 0; i < 10; i++) {
    const a = (i * Math.PI) / 5 - Math.PI / 2;
    const r = i % 2 === 0 ? rOut : rIn;
    const px = cx + Math.cos(a) * r;
    const py = cy + Math.sin(a) * r;
    if (i === 0) ctx.moveTo(px, py);
    else ctx.lineTo(px, py);
  }
  ctx.closePath();
  ctx.fill();
  const tex = new THREE.CanvasTexture(c);
  tex.colorSpace = THREE.SRGBColorSpace;
  return tex;
}

export class YaylaLandmarksManager {
  constructor(scene, heightfield, osmData) {
    this.scene = scene;
    this.heightfield = heightfield;
    this.osm = osmData;

    this.root = new THREE.Group();
    this.root.name = 'YaylaLandmarks';
    this.scene.add(this.root);

    this.flagMeshes = [];
    this.smokeParticles = [];
    this.colliders = []; // Tabelalar, taş çeşmeler, bayrak direkleri ve piknik masası çarpışma listesi!
    this.smokeCursor = 0;
    this.smokeAcc = 0;

    this._buildErikbeliPlaza();
    this._buildKadirgaMarketPlaza();
    this._buildDirectionalSigns();
    this._buildErikbeliBusinesses();
    this._buildKadirgaBusinesses();
    this._buildErikbeliJandarmaStation();
    this._buildFountains();
    this._buildFlagPoles();
    this._buildChimneySmokePool();
  }

  _buildErikbeliPlaza() {
    // Google Maps 2026 gerçek Erikbeli Meydanı: Rıza Lokanta, Ziya'nın Yeri ve Erikbeli Camii arasındaki gri parke taşlı meydan!
    const c = document.createElement('canvas');
    c.width = 256;
    c.height = 256;
    const ctx = c.getContext('2d');
    ctx.fillStyle = '#8b9096';
    ctx.fillRect(0, 0, 256, 256);
    for (let y = 0; y < 256; y += 16) {
      const off = (y / 16) % 2 === 0 ? 0 : 12;
      for (let x = -12; x < 268; x += 24) {
        const shade = 128 + ((x * 13 + y * 29) % 24) - 12;
        ctx.fillStyle = `rgb(${shade},${shade + 2},${shade + 5})`;
        ctx.fillRect(x + off + 1, y + 1, 22, 14);
      }
    }
    const tex = new THREE.CanvasTexture(c);
    tex.colorSpace = THREE.SRGBColorSpace;
    tex.wrapS = tex.wrapT = THREE.RepeatWrapping;
    tex.repeat.set(9, 11);

    // Arazi eğimine tam oturan 12x14 yüksek çözünürlüklü parke meydan
    const cx = -19.5;
    const cz = -15.5;
    const w = 22;
    const d = 28;
    const geo = new THREE.PlaneGeometry(w, d, 12, 14);
    geo.rotateX(-Math.PI / 2);
    const pos = geo.attributes.position;
    for (let i = 0; i < pos.count; i++) {
      const lx = pos.getX(i);
      const lz = pos.getZ(i);
      const wx = cx + lx;
      const wz = cz + lz;
      const gy = this.heightfield.getTriangulatedTerrainY(wx, wz);
      // Kenarlarda yumuşakça toprağa gömülerek keskin basamak oluşturmaz
      const edge = Math.max(Math.abs(lx) / (w * 0.5), Math.abs(lz) / (d * 0.5));
      const lift = edge > 0.85 ? -0.05 : 0.06;
      pos.setY(i, gy + lift);
    }
    geo.computeVertexNormals();

    const mat = new THREE.MeshStandardMaterial({
      map: tex,
      roughness: 0.88,
      metalness: 0.04,
      polygonOffset: true,
      polygonOffsetFactor: -1,
      polygonOffsetUnits: -1,
    });
    const plaza = new THREE.Mesh(geo, mat);
    plaza.position.set(cx, 0, cz);
    plaza.receiveShadow = true;
    this.root.add(plaza);
  }

  _buildKadirgaMarketPlaza() {
    // Google Maps 2026 gerçek Kadırga Pazar Meydanı: çarşı sırası ile Kadırga Otel arasındaki geniş sıkışmış çakıllı pazar meydanı!
    const c = document.createElement('canvas');
    c.width = 256;
    c.height = 256;
    const ctx = c.getContext('2d');
    ctx.fillStyle = '#9c8c72';
    ctx.fillRect(0, 0, 256, 256);
    for (let i = 0; i < 6500; i++) {
      const x = (i * 173 + Math.floor(i / 256) * 41) % 256;
      const y = (i * 227) % 256;
      const d = ((i * 23) % 36) - 18;
      ctx.fillStyle = `rgb(${156 + d},${140 + d},${114 + Math.round(d * 0.8)})`;
      ctx.fillRect(x, y, 3, 3);
    }
    const tex = new THREE.CanvasTexture(c);
    tex.colorSpace = THREE.SRGBColorSpace;
    tex.wrapS = tex.wrapT = THREE.RepeatWrapping;
    tex.repeat.set(14, 18);

    const cx = 9342;
    const cz = 1726;
    const w = 44;
    const d = 64;
    const geo = new THREE.PlaneGeometry(w, d, 14, 18);
    geo.rotateX(-Math.PI / 2);
    const pos = geo.attributes.position;
    for (let i = 0; i < pos.count; i++) {
      const lx = pos.getX(i);
      const lz = pos.getZ(i);
      const wx = cx + lx;
      const wz = cz + lz;
      const gy = this.heightfield.getTriangulatedTerrainY(wx, wz);
      const edge = Math.max(Math.abs(lx) / (w * 0.5), Math.abs(lz) / (d * 0.5));
      const lift = edge > 0.84 ? -0.05 : 0.05;
      pos.setY(i, gy + lift);
    }
    geo.computeVertexNormals();

    // Yumuşak organik kenar geçişli Kadırga çakıl meydanı (keskin dikdörtgen kutu görüntüsü yok!)
    const alphaCanvas = document.createElement('canvas');
    alphaCanvas.width = 128;
    alphaCanvas.height = 128;
    const actx = alphaCanvas.getContext('2d');
    const ag = actx.createRadialGradient(64, 64, 30, 64, 64, 62);
    ag.addColorStop(0.0, '#ffffff');
    ag.addColorStop(0.72, '#ffffff');
    ag.addColorStop(1.0, '#000000');
    actx.fillStyle = ag;
    actx.fillRect(0, 0, 128, 128);
    const alphaTex = new THREE.CanvasTexture(alphaCanvas);

    const mat = new THREE.MeshStandardMaterial({
      map: tex,
      alphaMap: alphaTex,
      transparent: true,
      roughness: 0.94,
      metalness: 0.0,
      depthWrite: false,
      polygonOffset: true,
      polygonOffsetFactor: -1,
      polygonOffsetUnits: -1,
    });
    const plaza = new THREE.Mesh(geo, mat);
    plaza.position.set(cx, 0, cz);
    plaza.receiveShadow = true;
    this.root.add(plaza);
  }

  _buildKadirgaBusinesses() {
    // Google Maps 2026 gerçek Kadırga Pazarı işletmeleri & levhaları
    const shops = [
      {
        x: 9390, z: 1662, yaw: -1.35, bg: '#1e3a8a',
        lines: [
          { text: 'KADIRGA OTEL', accent: true },
          { text: 'KONAKLAMA • YAYLA RESTORAN' },
        ],
      },
      {
        x: 9302, z: 1726, yaw: 1.15, bg: '#14532d',
        lines: [
          { text: 'KADIRGA MARKET', accent: true },
          { text: 'BAKKAL • EKMEK • ÇAY' },
        ],
      },
      {
        x: 9318, z: 1752, yaw: 1.15, bg: '#991b1b',
        lines: [
          { text: 'BASRİ\'NİN YERİ', accent: true },
          { text: 'YAYLA KASABI • IZGARA • ÇORBA' },
        ],
      },
      {
        x: 9344, z: 1742, yaw: -1.25, bg: '#1d4ed8',
        lines: [
          { text: 'T.C. JANDARMA KARAKOLU', accent: true },
          { text: 'KADIRGA YAYLASI ASAYİŞ' },
        ],
      },
      {
        x: 9290, z: 1622, yaw: 0.25, bg: '#0f766e',
        lines: [
          { text: 'KARAVAN PARKI', accent: true },
          { text: 'KADIRGA PAZARI CAMİİ →' },
        ],
      },
    ];
    for (const s of shops) {
      this._placeSign(s.x, s.z, s.yaw, s.lines, s.bg, 4.4, 1.45);
    }
  }

  _placeSign(x, z, yaw, lines, bgHex = '#1e3a8a', w = 4.2, h = 2.1) {
    const y = this.heightfield.getY(x, z);
    const holder = new THREE.Group();
    holder.position.set(x, y, z);
    holder.rotation.y = yaw;

    const postMat = new THREE.MeshStandardMaterial({ color: '#8e969e', roughness: 0.45, metalness: 0.7 });
    // Direkler tam tabelanın alt kenarında biter -> hiçbir tabela yazısının önünden geçmez!
    const boardCenterY = 3.55;
    const postH = Math.max(1.2, boardCenterY - h * 0.5 + 0.08);
    const postGeo = new THREE.CylinderGeometry(0.075, 0.085, postH, 8);
    const p1 = new THREE.Mesh(postGeo, postMat);
    p1.position.set(-w * 0.36, postH * 0.5, 0);
    p1.castShadow = true;
    const p2 = p1.clone();
    p2.position.x = w * 0.36;

    const faceMat = new THREE.MeshStandardMaterial({
      map: createHighwaySignTexture(lines, bgHex),
      roughness: 0.45,
      metalness: 0.15,
    });
    const backMat = postMat;
    const board = new THREE.Mesh(new THREE.BoxGeometry(w, h, 0.12), [
      backMat, backMat, backMat, backMat, faceMat, faceMat,
    ]);
    board.position.set(0, boardCenterY, 0);
    board.castShadow = true;
    holder.add(p1, p2, board);
    this.root.add(holder);
    this.colliders.push({ type: 'circle', x, z, r: 0.45 });
  }

  _buildDirectionalSigns() {
    // 1. Erikbeli Ana Kavşak (Tonya / Foleya - Acısu - Kefli/Kadırga ayrımı)
    this._placeSign(
      -30, -82, 0.4,
      [
        { text: '↑ TONYA 22 km • FOLEYA' },
        { text: '← ACISU / SİNLİCE' },
        { text: '→ KEFLİ OBASI • KADIRGA', accent: true },
      ],
      '#1d4ed8',
      4.6,
      2.25
    );

    // 1b. Foleya Mountain Resort Gerçek Giriş & Yol Ayrımı Tabelası (Erikbeli yönünden gelirken tam karşıda görünür!)
    this._placeSign(
      -268, -682, -2.35,
      [
        { text: 'FOLEYA MOUNTAIN RESORT', accent: true },
        { text: 'ERİKBELİ YAYLASI • 1.650 m →' },
        { text: 'OTEL • RESTORAN • DOĞA EVLERİ' },
      ],
      '#3b2314',
      5.2,
      2.3
    );

    // 1c. Erikbeli – Foleya Arası Tepe Üstü Jandarma Karakolu Yol Tabelası (Yolun sol/tepe kenarında!)
    this._placeSign(
      -286, -452, -0.35,
      [
        { text: 'T.C. JANDARMA KARAKOLU', accent: true },
        { text: '← ERİKBELİ ASAYİŞ • TEPE ÜSTÜ (1.640 m)' },
      ],
      '#1e3a8a',
      4.6,
      1.65
    );

    // 2. Erikbeli Güney / Alt Mahalle - Kürtün Ayrımı
    this._placeSign(
      -4, 118, Math.PI * 0.85,
      [
        { text: '↓ ALT MAHALLE • KÜRTÜN' },
        { text: '↑ ERİKBELİ MERKEZ / CAMİİ', accent: true },
        { text: '↗ KADIRGA YAYLASI  11 km' },
      ],
      '#1d4ed8',
      4.2,
      2.1
    );

    // 3. Kefli Obası Batı Giriş Tabelası
    this._placeSign(
      3528, 1236, 0.55,
      [
        { text: '↘ KEFLİ OBASI (1.950 m)', accent: true },
        { text: '→ KADIRGA YAYLASI  7.5 km' },
        { text: '← ERİKBELİ  4.2 km' },
      ],
      '#52341d',
      4.0,
      2.0
    );

    // 4. Kadırga Yaylası Meydan & Pazar Tabelası
    this._placeSign(
      9265, 1735, -0.4,
      [
        { text: 'KADIRGA YAYLASI (2.280 m)', accent: true },
        { text: '← ÜSTÜ AÇIK CAMİİ (200 m)' },
        { text: '↓ KADIRGA PAZARI' },
      ],
      '#14532d',
      4.4,
      2.2
    );
  }

  _buildErikbeliBusinesses() {
    // Google Maps 2026 gerçek Erikbeli Meydanı esnaf sırası (batı cephesi, meydana bakan):
    // Kuzeyden güneye: Rıza Lokanta, Ziya'nın Yeri ve Erikbeli Yayla Kasabı!
    const shops = [
      {
        x: -29.5, z: -24.5, yaw: 1.32, bg: '#1e3a8a',
        lines: [
          { text: 'RIZA LOKANTA • RIZA\'NIN YERİ', accent: true },
          { text: 'MEŞHUR KURUFASÜLYE • ÇAYEVİ' },
        ],
      },
      {
        x: -32.8, z: -13.5, yaw: 1.38, bg: '#991b1b',
        lines: [
          { text: 'ZİYA\'NIN YERİ', accent: true },
          { text: 'KUYMAK • KAHVALTI • YAYLA ÇAYI' },
        ],
      },
      {
        x: -34.5, z: 1.5, yaw: 1.45, bg: '#7f1d1d',
        lines: [
          { text: 'ERİKBELİ YAYLA KASABI', accent: true },
          { text: 'AKÇAABAT KÖFTE • ÇORBA' },
        ],
      },
    ];

    for (const s of shops) {
      this._placeSign(s.x, s.z, s.yaw, s.lines, s.bg, 4.6, 1.45);
    }

    // Rıza Lokanta önündeki gerçek açık hava ahşap masa + sarı yayla şemsiyesi!
    const ux = -26.5;
    const uz = -23.5;
    const uy = this.heightfield.getTriangulatedTerrainY(ux, uz);
    const patio = new THREE.Group();
    patio.position.set(ux, uy, uz);
    const woodMat = new THREE.MeshStandardMaterial({ color: '#7c4a24', roughness: 0.9 });
    const poleMat = new THREE.MeshStandardMaterial({ color: '#cbd5e1', roughness: 0.4, metalness: 0.7 });
    const umbMat = new THREE.MeshStandardMaterial({ color: '#facc15', roughness: 0.65, side: THREE.DoubleSide });
    const tableTop = new THREE.Mesh(new THREE.BoxGeometry(1.8, 0.1, 1.0), woodMat);
    tableTop.position.y = 0.76;
    const benchL = new THREE.Mesh(new THREE.BoxGeometry(1.7, 0.08, 0.35), woodMat);
    benchL.position.set(0, 0.45, 0.78);
    const benchR = benchL.clone();
    benchR.position.z = -0.78;
    const pole = new THREE.Mesh(new THREE.CylinderGeometry(0.04, 0.04, 2.55, 8), poleMat);
    pole.position.y = 1.28;
    const canopy = new THREE.Mesh(new THREE.ConeGeometry(1.55, 0.55, 8), umbMat);
    canopy.position.y = 2.48;
    canopy.castShadow = true;
    patio.add(tableTop, benchL, benchR, pole, canopy);
    this.root.add(patio);
  }

  /**
   * Erikbeli – Foleya arası yüksek tepe sırtına (~1.640 m, ana yolun +30 m üstünde!)
   * gerçekçi 3D Erikbeli Jandarma Karakol Komutanlığı + Yola Hâkim Yüksek Gözcü Kulübesi!
   */
  _buildErikbeliJandarmaStation() {
    const cx = -346;
    const cz = -468;
    const rotY = 1.42; // Doğu-Güneydoğu: doğrudan aşağıdaki Erikbeli-Foleya yoluna bakan hâkim tepe cephesi!
    const baseY = this.heightfield.getY(cx, cz);

    const g = new THREE.Group();
    g.position.set(cx, baseY, cz);
    g.rotation.y = rotY;

    const concreteMat = new THREE.MeshStandardMaterial({ color: '#9ca3af', roughness: 0.90 });
    const wallMat = new THREE.MeshStandardMaterial({ color: '#e5e7eb', roughness: 0.78 });
    const blueBandMat = new THREE.MeshStandardMaterial({ color: '#1d4ed8', roughness: 0.48, metalness: 0.15 });
    const roofMat = new THREE.MeshStandardMaterial({ color: '#8b2622', roughness: 0.65, metalness: 0.25 });
    const darkMetal = new THREE.MeshStandardMaterial({ color: '#1f2937', roughness: 0.5, metalness: 0.6 });
    const glassMat = new THREE.MeshStandardMaterial({ color: '#1e3a5f', roughness: 0.15, metalness: 0.35 });

    // Tepe sırtı derin beton istinat platformu (dik yamaçta asla alt boşluk bırakmaz!)
    const pad = new THREE.Mesh(new THREE.BoxGeometry(25, 10.0, 19), concreteMat);
    pad.position.set(0, -4.95, 0);
    pad.receiveShadow = true;
    g.add(pad);

    // 2 Katlı Jandarma Karakol Ana Binası (15m x 9m)
    const bldg = new THREE.Mesh(new THREE.BoxGeometry(15, 6.2, 9), wallMat);
    bldg.position.set(0.0, 3.1, -1.8);
    bldg.castShadow = true;
    bldg.receiveShadow = true;
    g.add(bldg);

    // Mavi Jandarma cephe kuşağı + kırmızı kırma çatı
    const band = new THREE.Mesh(new THREE.BoxGeometry(15.16, 0.75, 9.16), blueBandMat);
    band.position.set(0.0, 5.85, -1.8);
    const roof = new THREE.Mesh(new THREE.ConeGeometry(10.6, 2.7, 4), roofMat);
    roof.rotation.y = Math.PI / 4;
    roof.scale.set(1.12, 1.0, 0.72);
    roof.position.set(0.0, 7.55, -1.8);
    roof.castShadow = true;
    g.add(band, roof);

    // Pencereler & giriş kapısı
    for (const wy of [1.8, 4.4]) {
      for (const wx of [-5.4, -2.6, 0.2, 3.0, 5.4]) {
        const win = new THREE.Mesh(new THREE.BoxGeometry(1.4, 1.25, 0.14), glassMat);
        win.position.set(wx, wy, 2.74);
        g.add(win);
      }
    }

    // Cephe Tabelası: "T.C. ERİKBELİ JANDARMA KARAKOL KOMUTANLIĞI"
    const signTex = createHighwaySignTexture(
      [
        { text: 'T.C. JANDARMA GENEL KOMUTANLIĞI', accent: true },
        { text: 'ERİKBELİ JANDARMA KARAKOLU' },
      ],
      '#1e3a8a',
      '#facc15'
    );
    const facadeSign = new THREE.Mesh(
      new THREE.BoxGeometry(8.8, 1.5, 0.14),
      new THREE.MeshStandardMaterial({ map: signTex, roughness: 0.4 })
    );
    facadeSign.position.set(0.0, 6.0, 2.82);
    g.add(facadeSign);

    // Güvenlik Çevre Duvarları (ön giriş boşluklu)
    const wallLeft = new THREE.Mesh(new THREE.BoxGeometry(8.5, 2.0, 0.45), concreteMat);
    wallLeft.position.set(-7.8, 1.0, 8.8);
    const wallRight = new THREE.Mesh(new THREE.BoxGeometry(9.5, 2.0, 0.45), concreteMat);
    wallRight.position.set(7.2, 1.0, 8.8);
    const wallBack = new THREE.Mesh(new THREE.BoxGeometry(24.5, 2.0, 0.45), concreteMat);
    wallBack.position.set(0, 1.0, -8.8);
    const wallSideL = new THREE.Mesh(new THREE.BoxGeometry(0.45, 2.0, 18.0), concreteMat);
    wallSideL.position.set(-12.0, 1.0, 0);
    const wallSideR = wallSideL.clone();
    wallSideR.position.x = 12.0;
    g.add(wallLeft, wallRight, wallBack, wallSideL, wallSideR);

    // YÜKSEK TEPE GÖZCÜ / NÖBET KULÜBESİ (Yola ve vadiye bakan ön sırt köşesinde!)
    const tower = new THREE.Group();
    tower.position.set(9.6, 0.0, 7.6);
    for (const [lx, lz] of [[-1.05, -1.05], [1.05, -1.05], [-1.05, 1.05], [1.05, 1.05]]) {
      const leg = new THREE.Mesh(new THREE.BoxGeometry(0.18, 6.0, 0.18), darkMetal);
      leg.position.set(lx, 3.0, lz);
      leg.castShadow = true;
      tower.add(leg);
    }
    const deck = new THREE.Mesh(new THREE.BoxGeometry(3.0, 0.24, 3.0), concreteMat);
    deck.position.set(0, 6.0, 0);
    const cabLower = new THREE.Mesh(new THREE.BoxGeometry(2.4, 1.2, 2.4), wallMat);
    cabLower.position.set(0, 6.7, 0);
    const cabGlass = new THREE.Mesh(new THREE.BoxGeometry(2.3, 1.0, 2.3), glassMat);
    cabGlass.position.set(0, 7.75, 0);
    const cabTrim = new THREE.Mesh(new THREE.BoxGeometry(2.46, 0.24, 2.46), blueBandMat);
    cabTrim.position.set(0, 8.32, 0);
    const cabRoof = new THREE.Mesh(new THREE.ConeGeometry(2.15, 1.15, 4), roofMat);
    cabRoof.rotation.y = Math.PI / 4;
    cabRoof.position.set(0, 8.98, 0);
    cabRoof.castShadow = true;
    tower.add(deck, cabLower, cabGlass, cabTrim, cabRoof);
    g.add(tower);

    this.root.add(g);

    // Karakol binası & gözcü kulesi katı çarpışma kutuları
    const cosR = Math.cos(rotY);
    const sinR = Math.sin(rotY);
    this.colliders.push({
      type: 'box',
      x: cx + (-1.8) * sinR,
      z: cz + (-1.8) * cosR,
      hw: 7.7,
      hd: 4.7,
      rot: -rotY,
    });
    this.colliders.push({
      type: 'circle',
      x: cx + 9.6 * cosR + 7.6 * sinR,
      z: cz - 9.6 * sinR + 7.6 * cosR,
      r: 2.2,
    });
  }

  _buildFountains() {
    // Geleneksel Trabzon taş yayla çeşmeleri (kemerli taş duvar + musluk + yalak suyu)
    const stoneMat = new THREE.MeshStandardMaterial({ color: '#7d807a', roughness: 0.94 });
    const waterMat = new THREE.MeshStandardMaterial({
      color: '#38bdf8',
      roughness: 0.08,
      metalness: 0.25,
      envMapIntensity: 1.4,
    });
    const metalMat = new THREE.MeshStandardMaterial({ color: '#3b4046', roughness: 0.4, metalness: 0.85 });

    const spots = [
      { x: -24, z: -4, yaw: 1.2 },       // Erikbeli Camii / Meydan Çeşmesi
      { x: 3562, z: 1254, yaw: 0.4 },    // Kefli Obası Giriş Çeşmesi (yol kenarından tamamen açık!)
      { x: 9270, z: 1826, yaw: -0.6 },   // Kadırga Pazarı — Gülzade Dübüş Hayratı Taş Çeşmesi
    ];

    for (const sp of spots) {
      const y = this.heightfield.getY(sp.x, sp.z);
      const f = new THREE.Group();
      f.position.set(sp.x, y, sp.z);
      f.rotation.y = sp.yaw;

      const backWall = new THREE.Mesh(new THREE.BoxGeometry(2.4, 2.2, 0.7), stoneMat);
      backWall.position.set(0, 1.0, 0);
      backWall.castShadow = true;
      const cap = new THREE.Mesh(new THREE.BoxGeometry(2.7, 0.28, 0.95), stoneMat);
      cap.position.set(0, 2.2, 0);
      const trough = new THREE.Mesh(new THREE.BoxGeometry(2.1, 0.65, 0.9), stoneMat);
      trough.position.set(0, 0.32, 0.75);
      const water = new THREE.Mesh(new THREE.BoxGeometry(1.8, 0.08, 0.65), waterMat);
      water.position.set(0, 0.64, 0.75);
      const pipe = new THREE.Mesh(new THREE.CylinderGeometry(0.04, 0.04, 0.35, 6), metalMat);
      pipe.rotation.x = Math.PI / 2;
      pipe.position.set(0, 1.28, 0.5);

      f.add(backWall, cap, trough, water, pipe);
      this.root.add(f);
      this.colliders.push({ type: 'circle', x: sp.x, z: sp.z, r: 1.45 });
    }
  }

  _buildFlagPoles() {
    const poleMat = new THREE.MeshStandardMaterial({ color: '#f1f5f9', roughness: 0.35, metalness: 0.65 });
    const flagTex = createTurkishFlagTexture();
    const flagMat = new THREE.MeshStandardMaterial({
      map: flagTex,
      roughness: 0.72,
      side: THREE.DoubleSide,
    });

    const poles = [
      { x: -6, z: -2 },     // Erikbeli Meydanı
      { x: -332, z: -456 }, // Erikbeli Jandarma Karakol Komutanlığı Tepe Bayrağı (~1.635 m!)
      { x: 9076, z: 1749 }, // Kadırga Üstü Açık Camii Kemerli Giriş Bayrağı
      { x: 9344, z: 1748 }, // Kadırga Pazarı / Jandarma Meydan Bayrağı
    ];

    for (const pt of poles) {
      const y = this.heightfield.getY(pt.x, pt.z);
      const g = new THREE.Group();
      g.position.set(pt.x, y, pt.z);

      const pole = new THREE.Mesh(new THREE.CylinderGeometry(0.08, 0.14, 15.5, 10), poleMat);
      pole.position.y = 7.75;
      pole.castShadow = true;
      g.add(pole);

      const flagGeo = new THREE.PlaneGeometry(4.2, 2.8, 10, 4);
      flagGeo.translate(2.1, 0, 0);
      const flag = new THREE.Mesh(flagGeo, flagMat);
      flag.position.set(0, 13.8, 0);
      flag.castShadow = true;
      g.add(flag);

      this.flagMeshes.push({ mesh: flag, basePos: flagGeo.attributes.position.array.slice() });
      this.root.add(g);
      this.colliders.push({ type: 'circle', x: pt.x, z: pt.z, r: 0.35 });
    }
  }

  _buildChimneySmokePool() {
    const geo = new THREE.DodecahedronGeometry(0.55, 1);
    const COUNT = 42;
    for (let i = 0; i < COUNT; i++) {
      const mat = new THREE.MeshStandardMaterial({
        color: '#dde5ec',
        roughness: 1.0,
        transparent: true,
        opacity: 0,
        depthWrite: false,
      });
      const m = new THREE.Mesh(geo, mat);
      m.visible = false;
      this.root.add(m);
      this.smokeParticles.push({ mesh: m, mat, life: 0, maxLife: 4.5, vx: 0, vy: 0, vz: 0 });
    }
  }

  update(dt, car, { time = 0, wind = 0.2, snowAmount = 0, nightLevel = 0 } = {}) {
    const clampedDt = Math.min(dt, 0.05);

    // 1. Dalgalanan Türk Bayrakları (sadece 180m yakındayken güncelle -> uzakta 0 CPU/GPU yükü!)
    for (const f of this.flagMeshes) {
      const gp = f.mesh.parent?.position;
      if (gp) {
        const dx = gp.x - car.x;
        const dz = gp.z - car.z;
        if (dx * dx + dz * dz > 180 * 180) continue;
      }
      const pos = f.mesh.geometry.attributes.position;
      const base = f.basePos;
      for (let i = 0; i < pos.count; i++) {
        const bx = base[i * 3];
        const frac = bx / 4.2;
        const wave = Math.sin(time * (4.2 + wind * 3.0) - bx * 1.45) * 0.34 * frac;
        pos.setZ(i, wave);
      }
      pos.needsUpdate = true;
    }

    // 2. Kışın / akşamları yakındaki evlerin bacalarından tüten ince duman!
    const smokeActive = snowAmount > 0.12 || nightLevel > 0.30;
    for (const p of this.smokeParticles) {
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
      p.mesh.scale.setScalar(0.55 + t * 2.8);
      p.mat.opacity = Math.sin(t * Math.PI) * 0.34;
    }

    if (!smokeActive || !this.osm?.buildings?.length) return;
    this.smokeAcc += clampedDt * 6.5;
    if (this.smokeAcc < 1) return;
    this.smokeAcc -= 1;

    // Arabaya 240m içindeki gerçek evlerden rastgele birinin bacasından duman çıkar
    const nearHouses = [];
    for (let i = 0; i < this.osm.buildings.length; i++) {
      const b = this.osm.buildings[i];
      if (b.type === 'shed' || b.type === 'mosque') continue;
      if (Math.hypot(b.x - car.x, b.z - car.z) < 240) {
        nearHouses.push(b);
      }
    }
    if (nearHouses.length === 0) return;

    const chosen = nearHouses[Math.floor(Math.random() * nearHouses.length)];
    const by = this.heightfield.getY(chosen.x, chosen.z);
    const p = this.smokeParticles[this.smokeCursor];
    this.smokeCursor = (this.smokeCursor + 1) % this.smokeParticles.length;

    p.life = 0.001;
    p.maxLife = 4.2 + Math.random() * 2.0;
    p.vx = 0.9 + wind * 2.0 + (Math.random() - 0.5) * 0.4;
    p.vy = 1.65 + Math.random() * 0.55;
    p.vz = (Math.random() - 0.5) * 0.6;
    p.mesh.position.set(chosen.x + (chosen.w || 8) * 0.2, by + 5.6, chosen.z);
    p.mesh.scale.setScalar(0.55);
    p.mat.opacity = 0.05;
    p.mesh.visible = true;
  }
}
