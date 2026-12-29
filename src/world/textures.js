/**
 * RTX-Tarzı PBR Prosedürel Doku ve Normal/Bump Harita Üreticisi (0 KB internet!).
 *
 * - 512x512 Karadeniz beton yayla yolu (albedo + agrega/derz bumpMap)
 * - 512x512 Çakıllı toprak oba yolu (orta çimen/çakıl tümseği, lastik izi çukuru + bumpMap)
 * - Yarı şeffaf "Çimen İçi Lastik İzi" (grass_track) dokusu
 * - 512x512 Yayla çimeni & yosun mikro-dokusu + arazi bumpMap
 * - Kiremit çatı, oluklu sac çatı, sıva duvar ve işlenmiş bahçe toprağı dokuları
 * - Yumuşak kar tanesi & güneş halesi dokuları
 */

import * as THREE from '../../vendor/three.module.min.js';

function configureTex(canvas, { repeatX = 1, repeatY = 1, clampS = false, srgb = true } = {}) {
  const tex = new THREE.CanvasTexture(canvas);
  tex.wrapS = clampS ? THREE.ClampToEdgeWrapping : THREE.RepeatWrapping;
  tex.wrapT = THREE.RepeatWrapping;
  tex.repeat.set(repeatX, repeatY);
  if (srgb) tex.colorSpace = THREE.SRGBColorSpace;
  tex.anisotropy = 8;
  return tex;
}

export function createConcreteRoadTextures() {
  const S = 512;
  const cMap = document.createElement('canvas');
  cMap.width = S;
  cMap.height = S;
  const ctx = cMap.getContext('2d');

  const cBump = document.createElement('canvas');
  cBump.width = S;
  cBump.height = S;
  const bctx = cBump.getContext('2d');

  // Açık gri / kırık beyaz Karadeniz dökme beton
  ctx.fillStyle = '#cfd3ce';
  ctx.fillRect(0, 0, S, S);
  bctx.fillStyle = '#808080';
  bctx.fillRect(0, 0, S, S);

  // Dış banket / bordür geçişi
  ctx.fillStyle = '#9ea39b';
  ctx.fillRect(0, 0, 38, S);
  ctx.fillRect(S - 38, 0, 38, S);

  // İnce fırçalanmış beton agrega + bump tanecikleri
  for (let i = 0; i < 16000; i++) {
    const x = 36 + ((i * 137 + Math.floor(i / 440) * 53) % (S - 72));
    const y = (i * 293 + Math.floor(i / 512) * 31) % S;
    const d = ((i * 23) % 34) - 17;
    const v = 200 + d;
    ctx.fillStyle = `rgb(${v},${v + 1},${v - 2})`;
    ctx.fillRect(x, y, 2, 2);

    const bv = 128 + d * 2;
    bctx.fillStyle = `rgb(${bv},${bv},${bv})`;
    bctx.fillRect(x, y, 2, 2);
  }

  // Lastiklerin geçtiği şeritlerde gerçekçi koyu aşınma izi
  ctx.fillStyle = 'rgba(115, 118, 112, 0.18)';
  ctx.fillRect(102, 0, 86, S);
  ctx.fillRect(324, 0, 86, S);

  // Beton genleşme derz olukları (hem albedo hem bump derinliği!)
  for (const jy of [124, 380]) {
    ctx.fillStyle = 'rgba(72, 76, 72, 0.48)';
    ctx.fillRect(36, jy, S - 72, 4);
    ctx.fillStyle = 'rgba(244, 246, 242, 0.38)';
    ctx.fillRect(36, jy + 4, S - 72, 2);

    bctx.fillStyle = '#1e1e1e';
    bctx.fillRect(36, jy, S - 72, 4);
    bctx.fillStyle = '#c8c8c8';
    bctx.fillRect(36, jy + 4, S - 72, 2);
  }

  // Sarı kenar çizgileri
  ctx.fillStyle = '#eab308';
  ctx.fillRect(54, 0, 12, S);
  ctx.fillRect(S - 66, 0, 12, S);

  // Sarı kesikli orta şerit
  ctx.fillStyle = '#f5be0b';
  ctx.fillRect(248, 32, 16, 192);
  ctx.fillRect(248, 288, 16, 192);
  ctx.fillStyle = 'rgba(65, 55, 18, 0.22)';
  ctx.fillRect(246, 32, 2, 192);
  ctx.fillRect(264, 32, 2, 192);
  ctx.fillRect(246, 288, 2, 192);
  ctx.fillRect(264, 288, 2, 192);

  return {
    map: configureTex(cMap, { clampS: true, srgb: true }),
    bumpMap: configureTex(cBump, { clampS: true, srgb: false }),
  };
}

export function createConcreteRoadTexture() {
  return createConcreteRoadTextures().map;
}

/**
 * 512x512 Gerçek Trabzon çakıllı toprak oba yolu (albedo + çakıl/tekerlek izi bumpMap).
 * 7 noktalı 3D kesit profili ile tam hizalı:
 *   - UV 0.00..0.11 & 0.89..1.00 : yeşil otlu dış banket
 *   - UV 0.24..0.38 & 0.62..0.76 : çukur tekerlek izleri (sıkışmış koyu toprak/çakıl)
 *   - UV 0.42..0.58             : orta hafif şişik çakıl + seyrek ot sırtı!
 */
export function createDirtRoadTextures() {
  const S = 512;
  const cMap = document.createElement('canvas');
  cMap.width = S;
  cMap.height = S;
  const ctx = cMap.getContext('2d');

  const cBump = document.createElement('canvas');
  cBump.width = S;
  cBump.height = S;
  const bctx = cBump.getContext('2d');

  // Açık Trabzon stabilize toprak tabanı
  ctx.fillStyle = '#b19977';
  ctx.fillRect(0, 0, S, S);
  bctx.fillStyle = '#848484';
  bctx.fillRect(0, 0, S, S);

  // Sıkışmış iki tekerlek izi kanalı (daha koyu, pürüzsüz çukur iz)
  const rutGradL = ctx.createLinearGradient(96, 0, 210, 0);
  rutGradL.addColorStop(0, 'rgba(128, 104, 74, 0)');
  rutGradL.addColorStop(0.5, 'rgba(116, 92, 64, 0.52)');
  rutGradL.addColorStop(1, 'rgba(128, 104, 74, 0)');
  ctx.fillStyle = rutGradL;
  ctx.fillRect(96, 0, 114, S);

  const rutGradR = ctx.createLinearGradient(302, 0, 416, 0);
  rutGradR.addColorStop(0, 'rgba(128, 104, 74, 0)');
  rutGradR.addColorStop(0.5, 'rgba(116, 92, 64, 0.52)');
  rutGradR.addColorStop(1, 'rgba(128, 104, 74, 0)');
  ctx.fillStyle = rutGradR;
  ctx.fillRect(302, 0, 114, S);

  // Tekerlek izi bump çöküntüsü
  bctx.fillStyle = 'rgba(55, 55, 55, 0.45)';
  bctx.fillRect(122, 0, 62, S);
  bctx.fillRect(328, 0, 62, S);

  // Orta hafif şişik çakıl + yayla otu şeridi
  const midGrad = ctx.createLinearGradient(204, 0, 308, 0);
  midGrad.addColorStop(0, 'rgba(104, 134, 68, 0)');
  midGrad.addColorStop(0.5, 'rgba(98, 132, 62, 0.56)');
  midGrad.addColorStop(1, 'rgba(104, 134, 68, 0)');
  ctx.fillStyle = midGrad;
  ctx.fillRect(204, 0, 104, S);
  bctx.fillStyle = 'rgba(195, 195, 195, 0.35)';
  bctx.fillRect(224, 0, 64, S);

  // Belirgin çakıl taşları ve stabilize mıcır taneleri (albedo + güçlü bump!)
  for (let i = 0; i < 14000; i++) {
    const x = (i * 173 + Math.floor(i / 512) * 67) % S;
    const y = (i * 257 + Math.floor(i / 380) * 43) % S;
    const isPebble = i % 7 === 0;
    const sz = isPebble ? 3 + (i % 3) : 2;
    const delta = ((i * 29) % 44) - 22;
    if (isPebble) {
      // Açık gri / bej çakıl taşı
      const pv = 165 + delta;
      ctx.fillStyle = `rgb(${pv + 6},${pv},${pv - 10})`;
      ctx.fillRect(x, y, sz, sz);
      const bv = Math.min(255, 175 + Math.abs(delta) * 2);
      bctx.fillStyle = `rgb(${bv},${bv},${bv})`;
      bctx.fillRect(x, y, sz, sz);
    } else {
      ctx.fillStyle = `rgb(${174 + delta},${150 + delta},${116 + Math.round(delta * 0.75)})`;
      ctx.fillRect(x, y, 2, 2);
      const bv = 128 + delta * 2;
      bctx.fillStyle = `rgb(${bv},${bv},${bv})`;
      bctx.fillRect(x, y, 2, 2);
    }
  }

  // Ortadaki sırt üstüne küçük çim tutamları
  for (let i = 0; i < 650; i++) {
    const gx = 224 + ((i * 47) % 64);
    const gy = (i * 193) % S;
    ctx.fillStyle = i % 2 === 0 ? 'rgba(72, 114, 46, 0.55)' : 'rgba(102, 140, 58, 0.45)';
    ctx.fillRect(gx, gy, 3, 5);
  }

  // Yumuşak yeşil çayır dış kenar geçişi
  const edgeL = ctx.createLinearGradient(0, 0, 62, 0);
  edgeL.addColorStop(0, '#5a7f3f');
  edgeL.addColorStop(0.55, 'rgba(90, 127, 63, 0.75)');
  edgeL.addColorStop(1, 'rgba(90, 127, 63, 0)');
  ctx.fillStyle = edgeL;
  ctx.fillRect(0, 0, 62, S);

  const edgeR = ctx.createLinearGradient(S, 0, S - 62, 0);
  edgeR.addColorStop(0, '#5a7f3f');
  edgeR.addColorStop(0.55, 'rgba(90, 127, 63, 0.75)');
  edgeR.addColorStop(1, 'rgba(90, 127, 63, 0)');
  ctx.fillStyle = edgeR;
  ctx.fillRect(S - 62, 0, 62, S);

  return {
    map: configureTex(cMap, { clampS: true, srgb: true }),
    bumpMap: configureTex(cBump, { clampS: true, srgb: false }),
  };
}

export function createDirtTexture() {
  return createDirtRoadTextures().map;
}

/**
 * Yarı-şeffaf Çimen İçi Lastik İzi (otluk araba/traktör izi) dokusu.
 * Yolun bittiği yerlerde otların üstünden geçip orman dibinde duran izler için!
 */
export function createGrassTrackTexture() {
  const S = 256;
  const canvas = document.createElement('canvas');
  canvas.width = S;
  canvas.height = S;
  const ctx = canvas.getContext('2d');
  ctx.clearRect(0, 0, S, S);

  // Sol ve sağ tekerlek ezik ot/toprak izi (yumuşak alfa geçişli!)
  for (const cx of [70, 186]) {
    const g = ctx.createLinearGradient(cx - 32, 0, cx + 32, 0);
    g.addColorStop(0, 'rgba(154, 134, 96, 0.0)');
    g.addColorStop(0.32, 'rgba(152, 132, 92, 0.58)');
    g.addColorStop(0.5, 'rgba(138, 114, 78, 0.76)');
    g.addColorStop(0.68, 'rgba(152, 132, 92, 0.58)');
    g.addColorStop(1, 'rgba(154, 134, 96, 0.0)');
    ctx.fillStyle = g;
    ctx.fillRect(cx - 32, 0, 64, S);
  }

  // İnce çakıl/toprak noktacıkları (sadece izlerin üstünde)
  for (let i = 0; i < 1600; i++) {
    const band = i % 2 === 0 ? 70 : 186;
    const x = band - 20 + ((i * 53) % 40);
    const y = (i * 127) % S;
    ctx.fillStyle = i % 3 === 0 ? 'rgba(178, 158, 120, 0.55)' : 'rgba(110, 92, 62, 0.45)';
    ctx.fillRect(x, y, 2, 3);
  }

  return configureTex(canvas, { clampS: true, srgb: true });
}

export function createSignTexture(title, subtitle) {
  const canvas = document.createElement('canvas');
  canvas.width = 512;
  canvas.height = 192;
  const ctx = canvas.getContext('2d');

  ctx.fillStyle = '#52341d';
  ctx.fillRect(0, 0, 512, 192);
  ctx.strokeStyle = '#f5efe6';
  ctx.lineWidth = 10;
  ctx.strokeRect(12, 12, 488, 168);

  ctx.fillStyle = '#ffffff';
  ctx.font = 'bold 44px "Segoe UI", sans-serif';
  ctx.textAlign = 'center';
  ctx.textBaseline = 'middle';
  ctx.fillText(title, 256, 78);

  ctx.fillStyle = '#fde68a';
  ctx.font = '600 28px "Segoe UI", sans-serif';
  ctx.fillText(subtitle, 256, 134);

  const tex = new THREE.CanvasTexture(canvas);
  tex.colorSpace = THREE.SRGBColorSpace;
  return tex;
}


export function createGrassDetailTextures() {
  const S = 512;
  const cMap = document.createElement('canvas');
  cMap.width = S;
  cMap.height = S;
  const ctx = cMap.getContext('2d');

  const cBump = document.createElement('canvas');
  cBump.width = S;
  cBump.height = S;
  const bctx = cBump.getContext('2d');

  // Doğal, tok ve derin Karadeniz yayla çayır tabanı (soluk/beyazlaşmış zemin yok!)
  ctx.fillStyle = '#9bb088';
  ctx.fillRect(0, 0, S, S);
  bctx.fillStyle = '#808080';
  bctx.fillRect(0, 0, S, S);

  // Organik çayır yosun / koyu toprak / yonca renk dalgaları
  for (let i = 0; i < 220; i++) {
    const x = (i * 197) % S;
    const y = (i * 313) % S;
    const r = 18 + (i % 44);
    ctx.fillStyle =
      i % 3 === 0
        ? 'rgba(72, 102, 54, 0.28)'
        : i % 3 === 1
          ? 'rgba(132, 118, 84, 0.22)'
          : 'rgba(176, 198, 146, 0.24)';
    ctx.beginPath();
    ctx.arc(x, y, r, 0, Math.PI * 2);
    ctx.fill();

    bctx.fillStyle = i % 2 === 0 ? 'rgba(92, 92, 92, 0.28)' : 'rgba(166, 166, 166, 0.28)';
    bctx.beginPath();
    bctx.arc(x, y, r * 0.72, 0, Math.PI * 2);
    bctx.fill();
  }

  // 22.000 yüksek frekanslı ince ot, yosun ve toprak taneciği
  for (let i = 0; i < 22000; i++) {
    const x = (i * 139 + Math.floor(i / 512) * 29) % S;
    const y = (i * 263) % S;
    const mode = i % 4;
    ctx.fillStyle =
      mode === 0
        ? 'rgba(54, 82, 42, 0.36)'
        : mode === 1
          ? 'rgba(92, 78, 52, 0.24)'
          : mode === 2
            ? 'rgba(196, 212, 160, 0.28)'
            : 'rgba(74, 112, 54, 0.30)';
    ctx.fillRect(x, y, 2, 4 + (i % 3));

    bctx.fillStyle = mode === 0 ? 'rgba(65, 65, 65, 0.42)' : 'rgba(196, 196, 196, 0.40)';
    bctx.fillRect(x, y, 2, 4);
  }

  return {
    map: configureTex(cMap, { repeatX: 36, repeatY: 36, srgb: true }),
    bumpMap: configureTex(cBump, { repeatX: 36, repeatY: 36, srgb: false }),
  };
}

export function createGrassDetailTexture() {
  return createGrassDetailTextures().map;
}

/**
 * Çatı olukları (kiremit/sac), sıva duvar ve işlenmiş Karadeniz bahçe toprağı dokuları.
 */
export function createArchitectureTextures() {
  // 1. Kiremit / Oluklu Sac Çatı Bump Haritası
  const cRoof = document.createElement('canvas');
  cRoof.width = 256;
  cRoof.height = 256;
  const rctx = cRoof.getContext('2d');
  for (let x = 0; x < 256; x++) {
    const wave = Math.round(128 + Math.sin((x / 256) * Math.PI * 2 * 16) * 72);
    rctx.fillStyle = `rgb(${wave},${wave},${wave})`;
    rctx.fillRect(x, 0, 1, 256);
  }
  for (let y = 0; y < 256; y += 32) {
    rctx.fillStyle = 'rgba(40,40,40,0.45)';
    rctx.fillRect(0, y, 256, 3);
  }

  // 2. Sıva / Taş Duvar Bump Haritası
  const cWall = document.createElement('canvas');
  cWall.width = 256;
  cWall.height = 256;
  const wctx = cWall.getContext('2d');
  wctx.fillStyle = '#808080';
  wctx.fillRect(0, 0, 256, 256);
  for (let i = 0; i < 4500; i++) {
    const x = (i * 89) % 256;
    const y = (i * 157) % 256;
    const v = 104 + ((i * 17) % 48);
    wctx.fillStyle = `rgb(${v},${v},${v})`;
    wctx.fillRect(x, y, 3, 2);
  }

  // 3. İşlenmiş Koyu Karadeniz Bahçe Toprağı (sıra sıra karık izleri!)
  const cSoil = document.createElement('canvas');
  cSoil.width = 256;
  cSoil.height = 256;
  const sctx = cSoil.getContext('2d');
  sctx.fillStyle = '#4c3826';
  sctx.fillRect(0, 0, 256, 256);
  for (let y = 0; y < 256; y += 24) {
    const g = sctx.createLinearGradient(0, y, 0, y + 24);
    g.addColorStop(0, '#362619');
    g.addColorStop(0.5, '#5b4430');
    g.addColorStop(1, '#362619');
    sctx.fillStyle = g;
    sctx.fillRect(0, y, 256, 24);
  }
  for (let i = 0; i < 3500; i++) {
    const x = (i * 97) % 256;
    const y = (i * 149) % 256;
    const v = ((i * 13) % 24) - 12;
    sctx.fillStyle = `rgb(${78 + v},${58 + v},${40 + v})`;
    sctx.fillRect(x, y, 2, 2);
  }

  return {
    roofBump: configureTex(cRoof, { repeatX: 2, repeatY: 2, srgb: false }),
    wallBump: configureTex(cWall, { repeatX: 2, repeatY: 2, srgb: false }),
    tilledSoilMap: configureTex(cSoil, { repeatX: 2, repeatY: 2, srgb: true }),
  };
}

/**
 * Yumuşak radyal Güneş / Ay parıltı halesi dokusu.
 */
export function createSunGlowTexture(inner = '#fffbe6', mid = 'rgba(255, 224, 150, 0.45)') {
  const canvas = document.createElement('canvas');
  canvas.width = 128;
  canvas.height = 128;
  const ctx = canvas.getContext('2d');
  const g = ctx.createRadialGradient(64, 64, 6, 64, 64, 62);
  g.addColorStop(0, inner);
  g.addColorStop(0.28, mid);
  g.addColorStop(1, 'rgba(255, 255, 255, 0)');
  ctx.fillStyle = g;
  ctx.fillRect(0, 0, 128, 128);
  const tex = new THREE.CanvasTexture(canvas);
  tex.colorSpace = THREE.SRGBColorSpace;
  return tex;
}


export function createSnowflakeTexture() {
  const canvas = document.createElement('canvas');
  canvas.width = 64;
  canvas.height = 64;
  const ctx = canvas.getContext('2d');
  const g = ctx.createRadialGradient(32, 32, 2, 32, 32, 30);
  g.addColorStop(0, 'rgba(255, 255, 255, 1)');
  g.addColorStop(0.55, 'rgba(240, 248, 255, 0.85)');
  g.addColorStop(1, 'rgba(255, 255, 255, 0)');
  ctx.fillStyle = g;
  ctx.fillRect(0, 0, 64, 64);
  const tex = new THREE.CanvasTexture(canvas);
  tex.colorSpace = THREE.SRGBColorSpace;
  return tex;
}

/**
 * Profesyonel 4-Kareli Beyaz Çerçeveli Karadeniz Yayla Penceresi (perdeli + yansımalı cam!).
 */
export function createWindowPaneTexture() {
  const c = document.createElement('canvas');
  c.width = 128;
  c.height = 128;
  const ctx = c.getContext('2d');
  ctx.fillStyle = '#e7e5de';
  ctx.fillRect(0, 0, 128, 128);
  ctx.strokeStyle = '#9e9b92';
  ctx.lineWidth = 3;
  ctx.strokeRect(2, 2, 124, 124);

  const panes = [
    [12, 12, 47, 48],
    [69, 12, 47, 48],
    [12, 68, 47, 48],
    [69, 68, 47, 48],
  ];
  for (const [x, y, w, h] of panes) {
    const g = ctx.createLinearGradient(x, y, x + w, y + h);
    g.addColorStop(0, '#16283a');
    g.addColorStop(0.55, '#243d54');
    g.addColorStop(1, '#101d2b');
    ctx.fillStyle = g;
    ctx.fillRect(x, y, w, h);
    ctx.fillStyle = 'rgba(220, 232, 240, 0.14)';
    ctx.beginPath();
    ctx.moveTo(x, y);
    ctx.lineTo(x + w * 0.45, y);
    ctx.lineTo(x, y + h * 0.72);
    ctx.closePath();
    ctx.fill();
  }

  const tex = new THREE.CanvasTexture(c);
  tex.colorSpace = THREE.SRGBColorSpace;
  return tex;
}

/**
 * Gerçekçi Karadeniz Taş Temel Duvarı (albedo + bump).
 */
export function createStoneMasonryTextures() {
  const S = 256;
  const cMap = document.createElement('canvas');
  cMap.width = S;
  cMap.height = S;
  const ctx = cMap.getContext('2d');

  const cBump = document.createElement('canvas');
  cBump.width = S;
  cBump.height = S;
  const bctx = cBump.getContext('2d');

  ctx.fillStyle = '#52524c';
  ctx.fillRect(0, 0, S, S);
  bctx.fillStyle = '#2e2e2e';
  bctx.fillRect(0, 0, S, S);

  const rowH = 32;
  for (let row = 0; row < S / rowH; row++) {
    const y = row * rowH;
    let x = (row % 2) * -18;
    let idx = 0;
    while (x < S) {
      const w = 36 + ((row * 37 + idx * 53) % 34);
      const shade = 104 + ((row * 29 + idx * 41) % 38) - 16;
      const warm = ((row + idx) % 3) * 5;
      ctx.fillStyle = `rgb(${shade + warm},${shade + 2},${shade - 3})`;
      ctx.fillRect(x + 2, y + 2, w - 4, rowH - 4);
      const bv = 150 + ((idx * 23) % 60);
      bctx.fillStyle = `rgb(${bv},${bv},${bv})`;
      bctx.fillRect(x + 3, y + 3, w - 6, rowH - 6);
      x += w;
      idx++;
    }
  }

  return {
    map: configureTex(cMap, { repeatX: 3, repeatY: 2, srgb: true }),
    bumpMap: configureTex(cBump, { repeatX: 3, repeatY: 2, srgb: false }),
  };
}

/**
 * Karadeniz Ladin İğne Yaprak / Dal Dokusu.
 */
export function createPineNeedlesTexture() {
  const S = 256;
  const c = document.createElement('canvas');
  c.width = S;
  c.height = S;
  const ctx = c.getContext('2d');
  ctx.fillStyle = '#183c21';
  ctx.fillRect(0, 0, S, S);
  for (let i = 0; i < 4200; i++) {
    const x = (i * 157 + Math.floor(i / 256) * 41) % S;
    const y = (i * 211) % S;
    const ang = ((i % 7) - 3) * 0.25;
    ctx.strokeStyle =
      i % 4 === 0
        ? 'rgba(12, 34, 17, 0.72)'
        : i % 4 === 1
          ? 'rgba(42, 92, 46, 0.62)'
          : 'rgba(26, 66, 33, 0.66)';
    ctx.lineWidth = 2;
    ctx.beginPath();
    ctx.moveTo(x, y);
    ctx.lineTo(x + Math.sin(ang) * 9, y + 10);
    ctx.stroke();
  }
  return configureTex(c, { repeatX: 3, repeatY: 2, srgb: true });
}

/**
 * 256x256 AAA Çok-Yapraklı Yayla Çimeni & Yonca Alpha Kartı.
 */
export function createGrassClumpTexture() {
  const S = 256;
  const c = document.createElement('canvas');
  c.width = S;
  c.height = S;
  const ctx = c.getContext('2d');
  ctx.clearRect(0, 0, S, S);

  for (let i = 0; i < 18; i++) {
    const t = i / 17;
    const baseX = 24 + t * 208 + Math.sin(i * 4.7) * 7;
    const h = 115 + ((i * 59) % 128);
    const lean = Math.sin(i * 2.9) * 38 + (t - 0.5) * 28;
    const w = 7 + (i % 5) * 1.4;

    const grad = ctx.createLinearGradient(baseX, S, baseX + lean, S - h);
    grad.addColorStop(0.0, '#1e3315');
    grad.addColorStop(0.45, i % 3 === 0 ? '#3e6226' : '#4a702c');
    grad.addColorStop(0.85, i % 4 === 0 ? '#74963c' : '#658b35');
    grad.addColorStop(1.0, '#8ead4d');

    ctx.fillStyle = grad;
    ctx.beginPath();
    ctx.moveTo(baseX - w * 0.5, S);
    ctx.quadraticCurveTo(baseX + lean * 0.35 - w * 0.3, S - h * 0.55, baseX + lean, S - h);
    ctx.quadraticCurveTo(baseX + lean * 0.35 + w * 0.3, S - h * 0.55, baseX + w * 0.5, S);
    ctx.closePath();
    ctx.fill();
  }

  for (const [fx, fy, col] of [[68, 128, '#fef08a'], [182, 118, '#f8fafc'], [126, 102, '#fde047']]) {
    ctx.fillStyle = col;
    ctx.beginPath();
    ctx.arc(fx, fy, 4.2, 0, Math.PI * 2);
    ctx.fill();
  }

  const tex = new THREE.CanvasTexture(c);
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.anisotropy = 4;
  return tex;
}

/**
 * Yumuşak Hacimli Karadeniz Kümülüs Bulut Dokusu.
 */
export function createSoftCloudTexture() {
  const S = 256;
  const c = document.createElement('canvas');
  c.width = S;
  c.height = S;
  const ctx = c.getContext('2d');
  ctx.clearRect(0, 0, S, S);

  const puffs = [
    [128, 134, 72, 0.42],
    [82, 144, 54, 0.36],
    [176, 146, 52, 0.34],
    [106, 106, 56, 0.38],
    [152, 112, 50, 0.35],
    [128, 124, 46, 0.30],
  ];
  for (const [px, py, r, a] of puffs) {
    const g = ctx.createRadialGradient(px, py - r * 0.12, r * 0.12, px, py, r);
    g.addColorStop(0.0, `rgba(255, 255, 255, ${a})`);
    g.addColorStop(0.55, `rgba(238, 245, 252, ${a * 0.65})`);
    g.addColorStop(1.0, 'rgba(218, 232, 245, 0)');
    ctx.fillStyle = g;
    ctx.beginPath();
    ctx.arc(px, py, r, 0, Math.PI * 2);
    ctx.fill();
  }

  const tex = new THREE.CanvasTexture(c);
  tex.colorSpace = THREE.SRGBColorSpace;
  return tex;
}
