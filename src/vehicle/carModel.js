/**
 * PRO OTOMOTİV 3D KARADENİZ ARAÇ FABRİKASI + CANLI KADRANLI KOKPİT + ANİMASYONLU SİLECEKLER!
 * - 'suv'     : 4x4 Off-Road Yayla SUV (clearcoat boya, kavisli kaput kası, çamurluk dodikleri, stepne, portbagaj)
 * - 'pickup'  : 4x4 Yayla Pickup (çift kabin, rollbar, odun yüklü ahşap kasa, paçalık)
 * - 'toros'   : Klasik Renault 12 Toros SW (nostaljik eğimli siluet, krom çıtalar, tavan rayı)
 * - 'minibus' : Trabzon - Tonya - Erikbeli Beyaz Yayla Dolmuşu (yerel trafik için!)
 *
 * Yerel eksen: +Z = İleri (Ön tampon), +Y = Yukarı, +X = Sol (Sürücü tarafı)
 */

import * as THREE from '../../vendor/three.module.min.js';

export const VEHICLE_TYPES = [
  { id: 'suv', label: '4×4 SUV' },
  { id: 'pickup', label: 'Yayla Pickup' },
  { id: 'toros', label: 'Klasik Toros' },
];

function createNameTagSprite(name, color) {
  const canvas = document.createElement('canvas');
  canvas.width = 320;
  canvas.height = 76;
  const ctx = canvas.getContext('2d');
  const tex = new THREE.CanvasTexture(canvas);
  tex.colorSpace = THREE.SRGBColorSpace;

  const mat = new THREE.SpriteMaterial({ map: tex, transparent: true, depthWrite: false });
  const sprite = new THREE.Sprite(mat);
  sprite.position.set(0, 2.75, 0);
  sprite.scale.set(4.2, 1.0, 1);

  const redraw = (labelName, accentColor, distText = '') => {
    ctx.clearRect(0, 0, canvas.width, canvas.height);
    const fullText = distText ? `${labelName} • ${distText}` : labelName;
    ctx.font = 'bold 26px "Segoe UI", sans-serif';
    const textW = Math.min(250, ctx.measureText(fullText).width);
    const boxW = Math.max(110, textW + 52);
    const boxH = 52;
    const boxX = (canvas.width - boxW) * 0.5;
    const boxY = (canvas.height - boxH) * 0.5;

    ctx.fillStyle = 'rgba(13, 24, 19, 0.86)';
    ctx.strokeStyle = accentColor || '#4ade80';
    ctx.lineWidth = 3;
    ctx.beginPath();
    ctx.roundRect(boxX, boxY, boxW, boxH, 14);
    ctx.fill();
    ctx.stroke();

    ctx.fillStyle = accentColor || '#4ade80';
    ctx.beginPath();
    ctx.arc(boxX + 22, canvas.height * 0.5, 8, 0, Math.PI * 2);
    ctx.fill();

    ctx.fillStyle = '#f8fafc';
    ctx.textAlign = 'left';
    ctx.textBaseline = 'middle';
    ctx.fillText(fullText, boxX + 38, canvas.height * 0.5 + 1, 246);
    tex.needsUpdate = true;
  };

  redraw(name, color, '');
  return {
    sprite,
    redraw,
    dispose: () => {
      tex.dispose();
      mat.dispose();
    },
  };
}

function createPlateTexture(plateCode = '61 YYL 61') {
  const plateCanvas = document.createElement('canvas');
  plateCanvas.width = 192;
  plateCanvas.height = 46;
  const pctx = plateCanvas.getContext('2d');
  const tex = new THREE.CanvasTexture(plateCanvas);
  tex.colorSpace = THREE.SRGBColorSpace;

  const redraw = (code = '61 YYL 61') => {
    const clean = String(code || '61 YYL 61').toUpperCase().trim().slice(0, 12) || '61 YYL 61';
    pctx.fillStyle = '#f8fafc';
    pctx.fillRect(0, 0, 192, 46);
    pctx.strokeStyle = '#111827';
    pctx.lineWidth = 3;
    pctx.strokeRect(1.5, 1.5, 189, 43);
    pctx.fillStyle = '#1d4ed8';
    pctx.fillRect(2, 2, 24, 42);
    pctx.fillStyle = '#ffffff';
    pctx.font = 'bold 12px sans-serif';
    pctx.textAlign = 'left';
    pctx.fillText('TR', 5, 34);
    pctx.fillStyle = '#0f172a';
    pctx.font = 'bold 23px Consolas, monospace';
    pctx.textAlign = 'center';
    pctx.fillText(clean, 108, 31, 156);
    tex.needsUpdate = true;
  };
  redraw(plateCode);
  return { tex, redraw };
}

/**
 * Gerçekçi dokulu otomotiv torpido deri dokusu (albedo + bumpMap).
 */
let _sharedDashTextures = null;
function getDashLeatherTextures() {
  if (_sharedDashTextures) return _sharedDashTextures;
  const S = 256;
  const cMap = document.createElement('canvas');
  cMap.width = S;
  cMap.height = S;
  const ctx = cMap.getContext('2d');

  const cBump = document.createElement('canvas');
  cBump.width = S;
  cBump.height = S;
  const bctx = cBump.getContext('2d');

  ctx.fillStyle = '#1d2229';
  ctx.fillRect(0, 0, S, S);
  bctx.fillStyle = '#808080';
  bctx.fillRect(0, 0, S, S);

  for (let i = 0; i < 9000; i++) {
    const x = (i * 137 + Math.floor(i / 256) * 29) % S;
    const y = (i * 223) % S;
    const d = ((i * 19) % 24) - 12;
    const v = 29 + Math.round(d * 0.45);
    ctx.fillStyle = `rgb(${v},${v + 4},${v + 9})`;
    ctx.fillRect(x, y, 2, 2);
    const bv = 128 + d * 3;
    bctx.fillStyle = `rgb(${bv},${bv},${bv})`;
    bctx.fillRect(x, y, 2, 2);
  }

  // Zarif kontrast dikiş çizgisi
  ctx.strokeStyle = 'rgba(180, 195, 210, 0.22)';
  ctx.lineWidth = 1.5;
  ctx.setLineDash([5, 4]);
  ctx.beginPath();
  ctx.moveTo(0, 32);
  ctx.lineTo(S, 32);
  ctx.stroke();

  const map = new THREE.CanvasTexture(cMap);
  map.wrapS = map.wrapT = THREE.RepeatWrapping;
  map.repeat.set(4, 2);
  map.colorSpace = THREE.SRGBColorSpace;
  const bumpMap = new THREE.CanvasTexture(cBump);
  bumpMap.wrapS = bumpMap.wrapT = THREE.RepeatWrapping;
  bumpMap.repeat.set(4, 2);

  _sharedDashTextures = { map, bumpMap };
  return _sharedDashTextures;
}

function createRadioScreenTexture() {
  const c = document.createElement('canvas');
  c.width = 256;
  c.height = 128;
  const ctx = c.getContext('2d');
  ctx.fillStyle = '#09111a';
  ctx.fillRect(0, 0, 256, 128);
  ctx.strokeStyle = '#1e3a5f';
  ctx.lineWidth = 4;
  ctx.strokeRect(4, 4, 248, 120);

  ctx.fillStyle = '#0e2238';
  ctx.fillRect(14, 14, 228, 62);
  ctx.fillStyle = '#38bdf8';
  ctx.font = 'bold 26px Consolas, monospace';
  ctx.textAlign = 'center';
  ctx.fillText('61.0 FM', 128, 43);
  ctx.fillStyle = '#93c5fd';
  ctx.font = 'bold 14px "Segoe UI", sans-serif';
  ctx.fillText('KARADENİZ YAYLA RADYO', 128, 66);

  // Alt butonlar & kırmızı dörtlü düğmesi
  for (let i = 0; i < 4; i++) {
    ctx.fillStyle = '#1e293b';
    ctx.fillRect(18 + i * 56, 88, 44, 24);
    ctx.strokeStyle = '#475569';
    ctx.lineWidth = 1.5;
    ctx.strokeRect(18 + i * 56, 88, 44, 24);
  }
  ctx.fillStyle = '#dc2626';
  ctx.fillRect(114, 88, 28, 24);
  ctx.fillStyle = '#ffffff';
  ctx.font = 'bold 14px sans-serif';
  ctx.fillText('▲', 128, 105);

  const tex = new THREE.CanvasTexture(c);
  tex.colorSpace = THREE.SRGBColorSpace;
  return tex;
}

function createDolmusSignTexture() {
  const c = document.createElement('canvas');
  c.width = 256;
  c.height = 56;
  const ctx = c.getContext('2d');
  ctx.fillStyle = '#0f172a';
  ctx.fillRect(0, 0, 256, 56);
  ctx.strokeStyle = '#38bdf8';
  ctx.lineWidth = 3;
  ctx.strokeRect(3, 3, 250, 50);
  ctx.fillStyle = '#fbbf24';
  ctx.font = 'bold 22px "Segoe UI", sans-serif';
  ctx.textAlign = 'center';
  ctx.textBaseline = 'middle';
  ctx.fillText('TONYA • ERİKBELİ • KADIRGA', 128, 29, 236);
  const tex = new THREE.CanvasTexture(c);
  tex.colorSpace = THREE.SRGBColorSpace;
  return tex;
}

/**
 * Canlı Güncellenen 512x192 Profesyonel Gösterge Paneli (RPM + KM/S İbreleri + Vites + Sinyaller + Far).
 */
function createLiveCluster() {
  const c = document.createElement('canvas');
  c.width = 512;
  c.height = 192;
  const ctx = c.getContext('2d');
  const tex = new THREE.CanvasTexture(c);
  tex.colorSpace = THREE.SRGBColorSpace;

  const drawDial = (cx, cy, r, frac, labels, unit, redStart) => {
    // Dış metalik halka & derin kadran zemini
    const bgGrad = ctx.createRadialGradient(cx, cy, r * 0.15, cx, cy, r);
    bgGrad.addColorStop(0, '#101824');
    bgGrad.addColorStop(0.85, '#070b11');
    bgGrad.addColorStop(1, '#1e293b');
    ctx.fillStyle = bgGrad;
    ctx.beginPath();
    ctx.arc(cx, cy, r, 0, Math.PI * 2);
    ctx.fill();

    ctx.strokeStyle = '#64748b';
    ctx.lineWidth = 3;
    ctx.beginPath();
    ctx.arc(cx, cy, r, 0, Math.PI * 2);
    ctx.stroke();

    const startA = Math.PI * 0.78;
    const sweepA = Math.PI * 1.44;
    const steps = labels.length - 1;
    for (let i = 0; i <= steps * 2; i++) {
      const f = i / (steps * 2);
      const a = startA + f * sweepA;
      const major = i % 2 === 0;
      const isRed = f >= redStart;
      ctx.strokeStyle = isRed ? '#ef4444' : major ? '#e2e8f0' : '#475569';
      ctx.lineWidth = major ? 2.6 : 1.4;
      const rIn = major ? r - 14 : r - 9;
      ctx.beginPath();
      ctx.moveTo(cx + Math.cos(a) * rIn, cy + Math.sin(a) * rIn);
      ctx.lineTo(cx + Math.cos(a) * (r - 4), cy + Math.sin(a) * (r - 4));
      ctx.stroke();

      if (major) {
        ctx.fillStyle = isRed ? '#f87171' : '#cbd5e1';
        ctx.font = 'bold 12px "Segoe UI", sans-serif';
        ctx.textAlign = 'center';
        ctx.textBaseline = 'middle';
        ctx.fillText(labels[i / 2], cx + Math.cos(a) * (r - 26), cy + Math.sin(a) * (r - 26));
      }
    }

    ctx.fillStyle = '#64748b';
    ctx.font = 'bold 11px "Segoe UI", sans-serif';
    ctx.textAlign = 'center';
    ctx.fillText(unit, cx, cy + r * 0.52);

    // Hareketli parlak kırmızı ibre
    const clampedF = Math.max(0, Math.min(1, frac));
    const needleA = startA + clampedF * sweepA;
    ctx.save();
    ctx.shadowColor = '#ef4444';
    ctx.shadowBlur = 8;
    ctx.strokeStyle = '#ff3b30';
    ctx.lineWidth = 3.6;
    ctx.beginPath();
    ctx.moveTo(cx - Math.cos(needleA) * 11, cy - Math.sin(needleA) * 11);
    ctx.lineTo(cx + Math.cos(needleA) * (r - 15), cy + Math.sin(needleA) * (r - 15));
    ctx.stroke();
    ctx.restore();

    // Merkez kapak
    ctx.fillStyle = '#334155';
    ctx.beginPath();
    ctx.arc(cx, cy, 8, 0, Math.PI * 2);
    ctx.fill();
    ctx.fillStyle = '#cbd5e1';
    ctx.beginPath();
    ctx.arc(cx, cy, 3.5, 0, Math.PI * 2);
    ctx.fill();
  };

  let lastDraw = 0;
  function redraw({ rpm = 900, kmh = 0, gear = 'N', leftSig = false, rightSig = false, lights = false, highBeam = false, odometerKm = 0 } = {}, force = false) {
    const now = performance.now();
    if (!force && now - lastDraw < 55) return;
    lastDraw = now;

    ctx.fillStyle = '#05080d';
    ctx.fillRect(0, 0, 512, 192);

    // Sol Devir (0..6 x1000 RPM) ve Sağ Hız (0..160 KM/S) kadranları
    drawDial(118, 102, 74, (rpm - 500) / 5500, ['0', '1', '2', '3', '4', '5', '6'], 'x1000 RPM', 0.78);
    drawDial(394, 102, 74, kmh / 160, ['0', '20', '40', '60', '80', '100', '120', '140', '160'], 'KM/S', 0.86);

    // Orta TFT Bilgi Ekranı
    ctx.fillStyle = '#0a1420';
    ctx.fillRect(202, 28, 108, 138);
    ctx.strokeStyle = '#1e3a5f';
    ctx.lineWidth = 2;
    ctx.strokeRect(202, 28, 108, 138);

    // Sinyal okları & Kısa/Uzun Far (Selektör) ikonu
    ctx.font = 'bold 17px sans-serif';
    ctx.textAlign = 'center';
    ctx.fillStyle = leftSig ? '#22c55e' : '#1e293b';
    ctx.fillText('◀', 219, 48);
    ctx.fillStyle = rightSig ? '#22c55e' : '#1e293b';
    ctx.fillText('▶', 293, 48);
    ctx.fillStyle = highBeam ? '#60a5fa' : lights ? '#4ade80' : '#1e293b';
    ctx.font = 'bold 12px sans-serif';
    ctx.fillText(highBeam ? 'UZUN' : 'FAR', 256, 47);

    // Dijital Hız
    ctx.fillStyle = '#f8fafc';
    ctx.font = 'bold 33px Consolas, monospace';
    ctx.fillText(String(Math.round(kmh)), 256, 86);
    ctx.fillStyle = '#64748b';
    ctx.font = 'bold 10px sans-serif';
    ctx.fillText('KM/S', 256, 101);

    // Canlı Vites Kutusu + 61 Trabzon rozeti
    ctx.fillStyle = gear === 'R' ? '#ef4444' : '#22c55e';
    ctx.fillRect(214, 110, 34, 22);
    ctx.fillStyle = '#05080d';
    ctx.font = 'bold 15px Consolas, monospace';
    ctx.fillText(String(gear), 231, 125);

    ctx.fillStyle = '#38bdf8';
    ctx.font = 'bold 12px Consolas, monospace';
    ctx.fillText('61 TR', 278, 125);

    // Kalıcı KM Sayacı (Odometer)
    const odoStr = `${Math.max(0, odometerKm).toFixed(1).padStart(6, '0')} km`;
    ctx.fillStyle = '#0f172a';
    ctx.fillRect(210, 140, 92, 18);
    ctx.fillStyle = '#fbbf24';
    ctx.font = 'bold 11.5px Consolas, monospace';
    ctx.fillText(odoStr, 256, 152);

    tex.needsUpdate = true;
  }

  redraw({}, true);
  return { tex, redraw };
}

/**
 * Yan profilden (z, y) yumuşak pahlı (bevel) kavisli alt gövde üretir!
 */
function createExtrudedProfile(pointsZY, width, bevel = 0.065) {
  const shape = new THREE.Shape();
  shape.moveTo(pointsZY[0][0], pointsZY[0][1]);
  for (let i = 1; i < pointsZY.length; i++) {
    shape.lineTo(pointsZY[i][0], pointsZY[i][1]);
  }
  shape.closePath();

  const geo = new THREE.ExtrudeGeometry(shape, {
    depth: width - bevel * 2,
    bevelEnabled: true,
    bevelThickness: bevel,
    bevelSize: bevel * 0.85,
    bevelSegments: 3,
    curveSegments: 8,
  });
  geo.translate(0, 0, -(width - bevel * 2) * 0.5);
  geo.rotateY(-Math.PI / 2);
  geo.computeVertexNormals();
  return geo;
}

let _sharedHeadHaloTex = null;
function getHeadlightHaloTexture() {
  if (_sharedHeadHaloTex) return _sharedHeadHaloTex;
  const c = document.createElement('canvas');
  c.width = 128;
  c.height = 128;
  const ctx = c.getContext('2d');
  const g = ctx.createRadialGradient(64, 64, 2, 64, 64, 62);
  g.addColorStop(0.0, 'rgba(255, 254, 245, 1.0)');
  g.addColorStop(0.20, 'rgba(255, 248, 220, 0.72)');
  g.addColorStop(0.50, 'rgba(255, 236, 185, 0.24)');
  g.addColorStop(1.0, 'rgba(255, 230, 170, 0.0)');
  ctx.fillStyle = g;
  ctx.fillRect(0, 0, 128, 128);
  const tex = new THREE.CanvasTexture(c);
  tex.colorSpace = THREE.SRGBColorSpace;
  _sharedHeadHaloTex = tex;
  return tex;
}

let _sharedGroundBeamTex = null;
function getGroundBeamTexture() {
  if (_sharedGroundBeamTex) return _sharedGroundBeamTex;
  const c = document.createElement('canvas');
  c.width = 256;
  c.height = 256;
  const ctx = c.getContext('2d');
  ctx.clearRect(0, 0, 256, 256);

  // Çift farın yola doğal ve yumuşak ışık saçılımı (keskin koni kenarı yok!)
  for (const bx of [104, 152]) {
    ctx.save();
    ctx.translate(bx, 238);
    ctx.scale(0.68, 1.0);
    const g = ctx.createRadialGradient(0, -30, 8, 0, -95, 145);
    g.addColorStop(0.0, 'rgba(255, 250, 230, 0.62)');
    g.addColorStop(0.28, 'rgba(255, 244, 210, 0.34)');
    g.addColorStop(0.62, 'rgba(255, 238, 195, 0.11)');
    g.addColorStop(1.0, 'rgba(255, 232, 180, 0.0)');
    ctx.fillStyle = g;
    ctx.beginPath();
    ctx.arc(0, -95, 145, 0, Math.PI * 2);
    ctx.fill();
    ctx.restore();
  }

  // Ön tampon dibinde yumuşak geçiş maskesi
  const fadeBottom = ctx.createLinearGradient(0, 215, 0, 256);
  fadeBottom.addColorStop(0, 'rgba(0,0,0,0)');
  fadeBottom.addColorStop(1, 'rgba(0,0,0,1)');
  ctx.globalCompositeOperation = 'destination-out';
  ctx.fillStyle = fadeBottom;
  ctx.fillRect(0, 215, 256, 41);

  const tex = new THREE.CanvasTexture(c);
  tex.colorSpace = THREE.SRGBColorSpace;
  _sharedGroundBeamTex = tex;
  return tex;
}

export function createCarModel({
  color = '#d94832',
  type = 'suv',
  label = null,
  plateText = '61 YYL 61',
  enableSpotlights = false,
  isTraffic = false,
  isRemote = false,
  isMobile = false,
} = {}) {
  const hasCockpit = !isTraffic && !isRemote;
  const root = new THREE.Group();
  const bodyTilt = new THREE.Group();
  root.add(bodyTilt);

  // Sıfır maliyetli yumuşak zemin temas gölgesi (özellikle mobilde gölge haritası kapalıyken araç zemine tam oturur!)
  if (!createCarModel._blobTex) {
    const sc = document.createElement('canvas');
    sc.width = 64;
    sc.height = 64;
    const sctx = sc.getContext('2d');
    const grad = sctx.createRadialGradient(32, 32, 6, 32, 32, 30);
    grad.addColorStop(0, 'rgba(0,0,0,0.58)');
    grad.addColorStop(0.65, 'rgba(0,0,0,0.28)');
    grad.addColorStop(1, 'rgba(0,0,0,0)');
    sctx.fillStyle = grad;
    sctx.fillRect(0, 0, 64, 64);
    createCarModel._blobTex = new THREE.CanvasTexture(sc);
  }
  const contactShadow = new THREE.Mesh(
    new THREE.PlaneGeometry(2.55, 5.15),
    new THREE.MeshBasicMaterial({
      map: createCarModel._blobTex,
      transparent: true,
      depthWrite: false,
      polygonOffset: true,
      polygonOffsetFactor: -1,
    })
  );
  contactShadow.rotation.x = -Math.PI / 2;
  contactShadow.position.set(0, 0.05, 0);
  root.add(contactShadow);

  const shellGroup = new THREE.Group();
  bodyTilt.add(shellGroup);

  // Otomotiv Vernikli (Clearcoat) Metalik Boya (mobilde hafif MeshStandardMaterial -> 2x GPU hızı!)
  const paintMat = isTraffic || isMobile
    ? new THREE.MeshStandardMaterial({
        color,
        roughness: 0.24,
        metalness: 0.40,
        envMapIntensity: 1.25,
      })
    : new THREE.MeshPhysicalMaterial({
        color,
        roughness: 0.22,
        metalness: 0.42,
        clearcoat: 0.92,
        clearcoatRoughness: 0.12,
        envMapIntensity: 1.45,
      });

  const dashTex = hasCockpit ? getDashLeatherTextures() : null;
  const darkMetal = new THREE.MeshStandardMaterial({ color: '#1b2028', roughness: 0.48, metalness: 0.52 });
  const rubberMat = new THREE.MeshStandardMaterial({ color: '#15181d', roughness: 0.90, metalness: 0.05 });
  const trimMat = new THREE.MeshStandardMaterial({ color: '#2b323d', roughness: 0.58, metalness: 0.34 });
  const chromeMat = new THREE.MeshStandardMaterial({ color: '#ebf1f7', roughness: 0.12, metalness: 0.95, envMapIntensity: 1.55 });
  const brushedAluMat = new THREE.MeshStandardMaterial({ color: '#b4c2d1', roughness: 0.28, metalness: 0.82, envMapIntensity: 1.3 });
  const woodMat = new THREE.MeshStandardMaterial({ color: '#7a4d28', roughness: 0.92, metalness: 0.0 });
  const bedMat = new THREE.MeshStandardMaterial({ color: '#23262b', roughness: 0.85, metalness: 0.16 });
  const glassMat = new THREE.MeshPhysicalMaterial({
    color: '#172e44',
    roughness: 0.14,
    metalness: 0.12,
    clearcoat: 0.45,
    clearcoatRoughness: 0.20,
    transparent: true,
    opacity: hasCockpit ? 0.30 : 0.72,
    envMapIntensity: 1.5,
    side: THREE.DoubleSide,
  });
  const dashMat = new THREE.MeshStandardMaterial({
    color: '#323a46',
    map: dashTex?.map || null,
    bumpMap: dashTex?.bumpMap || null,
    bumpScale: 0.015,
    roughness: 0.72,
    metalness: 0.10,
  });
  const pianoBlackMat = new THREE.MeshStandardMaterial({ color: '#0d1016', roughness: 0.18, metalness: 0.35 });
  const headlinerMat = new THREE.MeshStandardMaterial({ color: '#232830', roughness: 0.95, metalness: 0.0 });
  const wheelGripMat = new THREE.MeshStandardMaterial({
    color: '#171b22',
    bumpMap: dashTex?.bumpMap || null,
    bumpScale: 0.012,
    roughness: 0.46,
    metalness: 0.12,
  });
  const seatMat = new THREE.MeshStandardMaterial({ color: '#282d36', roughness: 0.92 });
  const mirrorGlassMat = new THREE.MeshStandardMaterial({ color: '#94a3b8', roughness: 0.06, metalness: 0.96, envMapIntensity: 1.6 });
  let liveMirrorMat = mirrorGlassMat;
  const tireMat = new THREE.MeshStandardMaterial({ color: '#16191e', roughness: 0.92, metalness: 0.04 });
  const rimMat = new THREE.MeshStandardMaterial({ color: '#dde5ee', roughness: 0.18, metalness: 0.90, envMapIntensity: 1.4 });
  const caliperMat = new THREE.MeshStandardMaterial({ color: '#c8232c', roughness: 0.35, metalness: 0.55 });
  const headMat = new THREE.MeshBasicMaterial({ color: '#e6eee6' });
  const fogLampMat = new THREE.MeshBasicMaterial({ color: '#fef08a' });
  const brakeMat = new THREE.MeshBasicMaterial({ color: '#8a1a1a' });
  const reverseMat = new THREE.MeshBasicMaterial({ color: '#cbd5e1' });
  const signalLMat = new THREE.MeshBasicMaterial({ color: '#6b420a' });
  const signalRMat = new THREE.MeshBasicMaterial({ color: '#6b420a' });
  const plateObj = createPlateTexture(plateText);
  const plateMat = new THREE.MeshBasicMaterial({ map: plateObj.tex });
  const blueStripeMat = new THREE.MeshStandardMaterial({ color: '#1d4ed8', roughness: 0.35, metalness: 0.2 });
  const seatLeatherMat = new THREE.MeshStandardMaterial({ color: '#1f242c', roughness: 0.62, metalness: 0.08 });
  const seatAccentMat = new THREE.MeshStandardMaterial({ color: '#334155', roughness: 0.85, metalness: 0.04 });
  const ambientLedMat = new THREE.MeshBasicMaterial({ color: '#38bdf8' });
  const pedalAluMat = new THREE.MeshStandardMaterial({ color: '#cbd5e1', roughness: 0.25, metalness: 0.85 });

  const liveCluster = hasCockpit ? createLiveCluster() : null;
  const gaugeMat = liveCluster ? new THREE.MeshBasicMaterial({ map: liveCluster.tex }) : null;
  const radioMat = hasCockpit ? new THREE.MeshBasicMaterial({ map: createRadioScreenTexture() }) : null;

  // Kabin içi ışığı: mobilde PointLight atlanır (tüm arazide ekstra piksel başı ışık hesabı biter!)
  if (hasCockpit && !isMobile) {
    const cabinLight = new THREE.PointLight('#d8e6f5', 0.55, 1.9, 2.0);
    cabinLight.position.set(0.20, 1.44, 0.55);
    bodyTilt.add(cabinLight);
  }

  // Kokpit Ön Cam Yağmur Damlaları & Kar Kristalleri (Silecek geçince silinir!)
  let windDropCanvas = null;
  let windDropCtx = null;
  let windDropTex = null;
  let windDropMat = null;
  let windDropMesh = null;
  const windDrops = [];
  let lastWindDraw = 0;

  if (hasCockpit && !isMobile) {
    windDropCanvas = document.createElement('canvas');
    windDropCanvas.width = 256;
    windDropCanvas.height = 128;
    windDropCtx = windDropCanvas.getContext('2d');
    windDropTex = new THREE.CanvasTexture(windDropCanvas);
    windDropTex.colorSpace = THREE.SRGBColorSpace;
    windDropMat = new THREE.MeshBasicMaterial({
      map: windDropTex,
      transparent: true,
      opacity: 0.92,
      depthWrite: false,
      side: THREE.DoubleSide,
    });
  }

  function updateWindshieldDrops(dt, rainInt, snowInt, speedMs, wipeFrac, inCockpit) {
    if (!windDropMesh || !windDropCtx) return;
    const active = inCockpit && (rainInt > 0.02 || snowInt > 0.02);
    windDropMesh.visible = active;
    if (!active) {
      if (windDrops.length > 0) windDrops.length = 0;
      return;
    }

    // Yeni yağmur damlası / kar kristali üret
    const spawnRate = rainInt * 58 + snowInt * 42;
    const spawnCount = Math.floor(spawnRate * dt) + (Math.random() < (spawnRate * dt) % 1 ? 1 : 0);
    for (let i = 0; i < spawnCount && windDrops.length < 130; i++) {
      const isSnow = snowInt > rainInt;
      windDrops.push({
        x: Math.random() * 256,
        y: Math.random() * 124,
        r: isSnow ? 1.8 + Math.random() * 2.6 : 1.4 + Math.random() * 2.5,
        vy: isSnow ? 5 + Math.random() * 10 : 18 + Math.random() * 28 + Math.abs(speedMs) * 1.8,
        snow: isSnow,
        alpha: 0.45 + Math.random() * 0.45,
        life: 0,
      });
    }

    // Silecek yayı süpürme silgisi (sol ve sağ silecek pivotları alt kenarda!)
    const ang = -Math.PI * 0.08 - wipeFrac * Math.PI * 0.72;
    const pivots = [
      { px: 76, py: 128, len: 102 },
      { px: 186, py: 128, len: 102 },
    ];

    for (let i = windDrops.length - 1; i >= 0; i--) {
      const d = windDrops[i];
      d.life += dt;
      d.y += d.vy * dt;
      d.x += Math.sin(d.y * 0.08 + i) * (d.snow ? 4 : 2.5) * dt;

      let wiped = false;
      for (const pv of pivots) {
        const dx = d.x - pv.px;
        const dy = d.y - pv.py;
        const dist = Math.hypot(dx, dy);
        if (dist < pv.len && dist > 12) {
          const dropAng = Math.atan2(dy, dx);
          if (Math.abs(dropAng - ang) < 0.19) {
            wiped = true;
            break;
          }
        }
      }
      if (wiped || d.y > 130 || d.life > 5.5) {
        windDrops.splice(i, 1);
      }
    }

    const now = performance.now();
    if (now - lastWindDraw < 48) return; // ~20 Hz (sıfır FPS yükü!)
    lastWindDraw = now;

    const ctx = windDropCtx;
    ctx.clearRect(0, 0, 256, 128);

    // Hafif yağmur/buğu kenar nemi
    if (rainInt > 0.1) {
      ctx.fillStyle = `rgba(185, 215, 238, ${0.05 * rainInt})`;
      ctx.fillRect(0, 0, 256, 128);
    }

    for (const d of windDrops) {
      if (d.snow) {
        ctx.fillStyle = `rgba(240, 248, 255, ${d.alpha})`;
        ctx.beginPath();
        ctx.arc(d.x, d.y, d.r, 0, Math.PI * 2);
        ctx.fill();
      } else {
        // Süzülen ince iz + parlak şeffaf su damlası
        ctx.strokeStyle = `rgba(205, 230, 250, ${d.alpha * 0.35})`;
        ctx.lineWidth = Math.max(1, d.r * 0.55);
        ctx.beginPath();
        ctx.moveTo(d.x, d.y - d.r * 3.4);
        ctx.lineTo(d.x, d.y);
        ctx.stroke();

        ctx.fillStyle = `rgba(220, 240, 255, ${d.alpha * 0.72})`;
        ctx.beginPath();
        ctx.arc(d.x, d.y, d.r, 0, Math.PI * 2);
        ctx.fill();
        ctx.fillStyle = `rgba(255, 255, 255, ${d.alpha * 0.9})`;
        ctx.beginPath();
        ctx.arc(d.x - d.r * 0.3, d.y - d.r * 0.3, d.r * 0.35, 0, Math.PI * 2);
        ctx.fill();
      }
    }
    windDropTex.needsUpdate = true;
  }

  let currentColor = color;
  let currentType = type;
  let steeringWheelPivot = null;
  let shiftLeverPivot = null;
  let handbrakePivot = null;
  let pedalGasPivot = null;
  let pedalBrakePivot = null;
  let pedalClutchPivot = null;
  let mirrorMeshes = [];
  let wiperPivots = [];
  let wiperPhase = 0;
  let cockpitOffset = new THREE.Vector3(0.40, 1.54, 0.12);

  /**
   * Gerçekçi açık-direkli üst kabin + Profesyonel İç Kokpit + Silecekler + Canlı Aynalar + Hareketli Vites Kolu!
   */
  function buildOpenCabin({ w, beltY, roofY, zFrontBase, zFrontTop, zRearTop, zRearBase }) {
    const cabH = roofY - beltY;
    const hw = w * 0.5;

    // 1. Tavan sacı + koyu kumaş iç tavan döşemesi
    const roofLen = zFrontTop - zRearTop;
    const roof = new THREE.Mesh(new THREE.BoxGeometry(w - 0.04, 0.075, roofLen + 0.08), paintMat);
    roof.position.set(0, roofY, (zFrontTop + zRearTop) * 0.5);
    roof.castShadow = true;
    shellGroup.add(roof);

    if (hasCockpit) {
      const liner = new THREE.Mesh(new THREE.BoxGeometry(w - 0.12, 0.025, roofLen + 0.02), headlinerMat);
      liner.position.set(0, roofY - 0.042, (zFrontTop + zRearTop) * 0.5);
      shellGroup.add(liner);

      // Güneşlikler (tavan kenarına sıfır, ön camı kapatmaz!)
      for (const sx of [-0.38, 0.38]) {
        const visor = new THREE.Mesh(new THREE.BoxGeometry(0.46, 0.02, 0.10), headlinerMat);
        visor.position.set(sx, roofY - 0.052, zFrontTop - 0.02);
        visor.rotation.x = 0.20;
        shellGroup.add(visor);
      }
    }

    // 2. Zarif ince A/B/C direkleri (dış boya + iç koyu döşeme -> kokpitte kaba kırmızı blok yok!)
    const addPillar = (x, z0, y0, z1, y1, thickness = 0.06, isAPillar = false) => {
      const dz = z1 - z0;
      const dy = y1 - y0;
      const len = Math.hypot(dz, dy);
      const pMat = isAPillar && hasCockpit ? headlinerMat : paintMat;
      const mesh = new THREE.Mesh(new THREE.BoxGeometry(thickness, len, thickness), pMat);
      mesh.position.set(x, (y0 + y1) * 0.5, (z0 + z1) * 0.5);
      mesh.rotation.x = Math.atan2(dz, dy);
      mesh.castShadow = true;
      shellGroup.add(mesh);
      if (isAPillar && hasCockpit) {
        const outerTrim = new THREE.Mesh(new THREE.BoxGeometry(0.022, len, thickness * 0.8), paintMat);
        outerTrim.position.set(x + Math.sign(x) * (thickness * 0.45), (y0 + y1) * 0.5, (z0 + z1) * 0.5);
        outerTrim.rotation.x = Math.atan2(dz, dy);
        shellGroup.add(outerTrim);
      }
    };

    for (const sx of [-1, 1]) {
      const px = sx * (hw - 0.035);
      addPillar(px, zFrontBase, beltY, zFrontTop, roofY, 0.056, true);
      addPillar(px, zRearBase, beltY, zRearTop, roofY, 0.095, false);
      if (roofLen > 1.35) {
        const midZ = (zFrontTop + zRearTop) * 0.5 + 0.05;
        addPillar(px, midZ, beltY, midZ, roofY, 0.068, false);
      }
    }

    // 3. Ön cam, arka cam ve yan camlar + kokpit yağmur/kar damlası katmanı
    const fLen = Math.hypot(zFrontBase - zFrontTop, cabH);
    const windAngle = -Math.atan2(zFrontBase - zFrontTop, cabH);
    const wind = new THREE.Mesh(new THREE.PlaneGeometry(w - 0.12, fLen - 0.04), glassMat);
    wind.position.set(0, beltY + cabH * 0.5, (zFrontBase + zFrontTop) * 0.5);
    wind.rotation.x = windAngle;
    shellGroup.add(wind);

    if (hasCockpit && windDropMat) {
      windDropMesh = new THREE.Mesh(new THREE.PlaneGeometry(w - 0.14, fLen - 0.06), windDropMat);
      windDropMesh.position.set(0, beltY + cabH * 0.5, (zFrontBase + zFrontTop) * 0.5 - 0.015);
      windDropMesh.rotation.x = windAngle;
      windDropMesh.visible = false;
      shellGroup.add(windDropMesh);
    }

    const rLen = Math.hypot(zRearTop - zRearBase, cabH);
    const rearW = new THREE.Mesh(new THREE.PlaneGeometry(w - 0.14, rLen - 0.04), glassMat);
    rearW.position.set(0, beltY + cabH * 0.5, (zRearBase + zRearTop) * 0.5);
    rearW.rotation.x = Math.atan2(zRearTop - zRearBase, cabH);
    shellGroup.add(rearW);

    const sideLen = Math.max(0.7, (zFrontTop + zFrontBase) * 0.5 - (zRearTop + zRearBase) * 0.5);
    const sideZ = (zFrontTop + zRearTop) * 0.5;
    for (const sx of [-1, 1]) {
      const sw = new THREE.Mesh(new THREE.PlaneGeometry(sideLen, cabH - 0.07), glassMat);
      sw.position.set(sx * (hw - 0.015), beltY + cabH * 0.5, sideZ);
      sw.rotation.y = sx * Math.PI * 0.5;
      shellGroup.add(sw);
    }

    // 4. Yan Dikiz Aynaları (dışarıdan ve kokpitten CANLI ayna görüntüsü verir — sürücü görüş alanında!)
    for (const sx of [-1, 1]) {
      const mY = beltY + 0.15;
      const mZ = zFrontBase - 0.12;
      const stalk = new THREE.Mesh(new THREE.BoxGeometry(0.13, 0.035, 0.05), darkMetal);
      stalk.position.set(sx * (hw + 0.05), mY - 0.02, mZ);
      const cap = new THREE.Mesh(new THREE.BoxGeometry(0.20, 0.13, 0.09), paintMat);
      cap.position.set(sx * (hw + 0.13), mY, mZ);
      cap.castShadow = true;
      const mGlass = new THREE.Mesh(new THREE.PlaneGeometry(0.18, 0.105), hasCockpit ? liveMirrorMat : mirrorGlassMat);
      mGlass.position.set(sx * (hw + 0.13), mY, mZ - 0.048);
      mGlass.rotation.y = Math.PI + sx * 0.16;
      if (hasCockpit) mirrorMeshes.push(mGlass);
      shellGroup.add(stalk, cap, mGlass);
    }

    // 5. Ön Cam Silecekleri (yağmur ve karda canlı çalışır!)
    if (hasCockpit) {
      for (const wx of [0.36, -0.14]) {
        const wPivot = new THREE.Group();
        wPivot.position.set(wx, beltY + 0.04, zFrontBase + 0.02);
        wPivot.rotation.x = windAngle;
        const arm = new THREE.Mesh(new THREE.BoxGeometry(0.46, 0.014, 0.014), rubberMat);
        arm.position.set(-0.22, 0.02, 0.015);
        const blade = new THREE.Mesh(new THREE.BoxGeometry(0.42, 0.018, 0.010), darkMetal);
        blade.position.set(-0.26, 0.032, 0.012);
        wPivot.add(arm, blade);
        shellGroup.add(wPivot);
        wiperPivots.push(wPivot);
      }
    }

    // 6. MODERN 2026 ARAÇ İÇİ & KOKPİT (Hareketli 3D Pedallar + Modern Ön/Arka Koltuklar + Kapı Döşemeleri + Geniş Multimedya + El Freni + Ambiyans LED!)
    if (!hasCockpit) return;
    const interior = new THREE.Group();
    const dashZ = zFrontBase - 0.14;
    const footFloorY = beltY - 0.36;

    // Tam kapalı modern kabin halı zemini, ön ayak boşluğu ve yan eşikler
    const cabinFloor = new THREE.Mesh(new THREE.BoxGeometry(w - 0.06, 0.04, 2.25), headlinerMat);
    cabinFloor.position.set(0, footFloorY, dashZ - 0.85);
    const firewall = new THREE.Mesh(new THREE.BoxGeometry(w - 0.08, 0.56, 0.06), headlinerMat);
    firewall.position.set(0, beltY - 0.10, dashZ + 0.22);
    const lowerDashUnder = new THREE.Mesh(new THREE.BoxGeometry(w - 0.10, 0.04, 0.36), headlinerMat);
    lowerDashUnder.position.set(0, beltY - 0.02, dashZ + 0.02);
    interior.add(cabinFloor, firewall, lowerDashUnder);

    // CANLI HAREKETLİ 3D PEDALLAR (Debriyaj + Fren + Gaz — ayak boşluğunda bastıkça ileri-aşağı iner!)
    const buildPedal = (px, padW, padH, isGas = false) => {
      const pivot = new THREE.Group();
      pivot.position.set(px, beltY - 0.06, dashZ + 0.06);
      const arm = new THREE.Mesh(new THREE.BoxGeometry(0.016, 0.22, 0.018), darkMetal);
      arm.position.set(0, -0.11, -0.02);
      arm.rotation.x = 0.28;
      const pad = new THREE.Mesh(new THREE.BoxGeometry(padW, padH, 0.014), pedalAluMat);
      pad.position.set(0, -0.22, -0.055);
      pad.rotation.x = isGas ? -0.35 : -0.22;
      // Siyah kauçuk kaymaz şeritler
      for (const gy of [-0.025, 0, 0.025]) {
        const rib = new THREE.Mesh(new THREE.BoxGeometry(padW * 0.84, 0.010, 0.018), rubberMat);
        rib.position.set(0, -0.22 + gy, -0.058);
        rib.rotation.x = pad.rotation.x;
        pivot.add(rib);
      }
      pivot.add(arm, pad);
      interior.add(pivot);
      return pivot;
    };
    pedalClutchPivot = buildPedal(0.55, 0.068, 0.085, false); // Sol: Debriyaj
    pedalBrakePivot = buildPedal(0.42, 0.082, 0.085, false);  // Orta: Fren
    pedalGasPivot = buildPedal(0.29, 0.056, 0.125, true);     // Sağ: Uzun Spor Gaz Pedalı

    // Sol & Sağ Modern Kapı İç Döşemeleri + Kolçaklar + Cam Düğmeleri + Hoparlör Izgaraları
    for (const sx of [-1, 1]) {
      const doorX = sx * (hw - 0.045);
      const doorCard = new THREE.Mesh(new THREE.BoxGeometry(0.055, 0.44, 1.38), dashMat);
      doorCard.position.set(doorX, beltY - 0.14, dashZ - 0.56);
      const armRest = new THREE.Mesh(new THREE.BoxGeometry(0.095, 0.065, 0.56), seatLeatherMat);
      armRest.position.set(doorX - sx * 0.035, beltY - 0.08, dashZ - 0.58);
      const doorTrim = new THREE.Mesh(new THREE.BoxGeometry(0.025, 0.014, 1.15), brushedAluMat);
      doorTrim.position.set(doorX - sx * 0.024, beltY + 0.01, dashZ - 0.52);
      const doorLed = new THREE.Mesh(new THREE.BoxGeometry(0.014, 0.008, 0.92), ambientLedMat);
      doorLed.position.set(doorX - sx * 0.028, beltY - 0.006, dashZ - 0.52);
      const doorHandle = new THREE.Mesh(new THREE.BoxGeometry(0.026, 0.024, 0.095), chromeMat);
      doorHandle.position.set(doorX - sx * 0.028, beltY - 0.01, dashZ - 0.24);
      const speaker = new THREE.Mesh(new THREE.CylinderGeometry(0.075, 0.075, 0.018, 16), pianoBlackMat);
      speaker.rotation.z = Math.PI / 2;
      speaker.position.set(doorX - sx * 0.024, beltY - 0.24, dashZ - 0.22);
      interior.add(doorCard, armRest, doorTrim, doorLed, doorHandle, speaker);
    }

    // Modern Çok Katmanlı Yumuşak Deri Torpido + Ambiyans LED Şeridi + Alüminyum Çıta
    const dashMain = new THREE.Mesh(new THREE.BoxGeometry(w - 0.08, 0.16, 0.46), dashMat);
    dashMain.position.set(0, beltY + 0.06, dashZ);
    const dashUpper = new THREE.Mesh(new THREE.BoxGeometry(w - 0.10, 0.036, 0.48), seatLeatherMat);
    dashUpper.position.set(0, beltY + 0.15, dashZ + 0.01);
    const dashTrim = new THREE.Mesh(new THREE.BoxGeometry(w - 0.12, 0.018, 0.026), brushedAluMat);
    dashTrim.position.set(0, beltY + 0.098, dashZ - 0.232);
    const dashAmbientLed = new THREE.Mesh(new THREE.BoxGeometry(w - 0.16, 0.007, 0.018), ambientLedMat);
    dashAmbientLed.position.set(0, beltY + 0.084, dashZ - 0.238);
    interior.add(dashMain, dashUpper, dashTrim, dashAmbientLed);

    // Modern İnce Siperlikli Dijital+Analog Gösterge Kokpiti (direksiyon içinden %100 engelsiz!)
    const binnacleBack = new THREE.Mesh(new THREE.BoxGeometry(0.47, 0.185, 0.14), seatLeatherMat);
    binnacleBack.position.set(0.40, beltY + 0.22, dashZ - 0.02);
    const binnacleTop = new THREE.Mesh(
      new THREE.CylinderGeometry(0.24, 0.24, 0.18, 22, 1, false, -Math.PI * 0.5, Math.PI),
      seatLeatherMat
    );
    binnacleTop.rotation.x = Math.PI / 2;
    binnacleTop.scale.set(1.0, 1.0, 0.20);
    binnacleTop.position.set(0.40, beltY + 0.295, dashZ - 0.04);
    interior.add(binnacleBack, binnacleTop);

    const clusterBezel = new THREE.Mesh(new THREE.BoxGeometry(0.43, 0.165, 0.022), pianoBlackMat);
    clusterBezel.position.set(0.40, beltY + 0.22, dashZ - 0.095);
    clusterBezel.rotation.x = 0.06;
    const clusterFace = new THREE.Mesh(new THREE.PlaneGeometry(0.40, 0.145), gaugeMat);
    clusterFace.position.set(0.40, beltY + 0.22, dashZ - 0.110);
    clusterFace.rotation.y = Math.PI;
    clusterFace.rotation.x = -0.06;
    interior.add(clusterBezel, clusterFace);

    // Modern Yüzer Geniş Dokunmatik Multimedya Ekranı + İnce Klima Menfezleri + Dijital Klima Kontrolü
    const screenStand = new THREE.Mesh(new THREE.BoxGeometry(0.14, 0.06, 0.05), pianoBlackMat);
    screenStand.position.set(-0.04, beltY + 0.165, dashZ - 0.16);
    const radioBezel = new THREE.Mesh(new THREE.BoxGeometry(0.35, 0.185, 0.020), pianoBlackMat);
    radioBezel.position.set(-0.04, beltY + 0.235, dashZ - 0.19);
    radioBezel.rotation.x = 0.08;
    const radioChromeRim = new THREE.Mesh(new THREE.BoxGeometry(0.356, 0.191, 0.012), brushedAluMat);
    radioChromeRim.position.set(-0.04, beltY + 0.235, dashZ - 0.184);
    radioChromeRim.rotation.x = 0.08;
    const radioFace = new THREE.Mesh(new THREE.PlaneGeometry(0.326, 0.162), radioMat);
    radioFace.position.set(-0.04, beltY + 0.235, dashZ - 0.203);
    radioFace.rotation.y = Math.PI;
    radioFace.rotation.x = -0.08;
    interior.add(screenStand, radioBezel, radioChromeRim, radioFace);

    for (const vx of [-0.11, 0.03, 0.69, -0.69]) {
      const ventFrame = new THREE.Mesh(new THREE.BoxGeometry(0.12, 0.042, 0.022), brushedAluMat);
      ventFrame.position.set(vx, beltY + 0.112, dashZ - 0.236);
      const ventCore = new THREE.Mesh(new THREE.BoxGeometry(0.104, 0.028, 0.026), pianoBlackMat);
      ventCore.position.set(vx, beltY + 0.112, dashZ - 0.239);
      interior.add(ventFrame, ventCore);
    }

    // Modern Orta Konsol Köprüsü + Çift Bardaklık + Padded Kol Dayama + Hareketli Vites + Çekilen El Freni!
    const tunnel = new THREE.Mesh(new THREE.BoxGeometry(0.28, 0.26, 1.08), seatLeatherMat);
    tunnel.position.set(-0.02, beltY - 0.12, dashZ - 0.56);
    const tunnelTopTrim = new THREE.Mesh(new THREE.BoxGeometry(0.24, 0.018, 0.72), pianoBlackMat);
    tunnelTopTrim.position.set(-0.02, beltY + 0.015, dashZ - 0.42);
    const armRestLid = new THREE.Mesh(new THREE.BoxGeometry(0.24, 0.07, 0.42), seatLeatherMat);
    armRestLid.position.set(-0.02, beltY + 0.06, dashZ - 0.88);
    for (const czOff of [-0.54, -0.64]) {
      const cup = new THREE.Mesh(new THREE.CylinderGeometry(0.038, 0.034, 0.03, 14), brushedAluMat);
      cup.position.set(-0.02, beltY + 0.02, dashZ + czOff);
      interior.add(cup);
    }

    // Hareketli 3D Manuel Vites Kolu (1-2-3-4-5-R-N H-desen animasyonu!)
    const shiftBoot = new THREE.Mesh(new THREE.ConeGeometry(0.062, 0.085, 12), wheelGripMat);
    shiftBoot.position.set(0.02, beltY + 0.055, dashZ - 0.34);
    shiftLeverPivot = new THREE.Group();
    shiftLeverPivot.position.set(0.02, beltY + 0.05, dashZ - 0.34);
    const shiftRod = new THREE.Mesh(new THREE.CylinderGeometry(0.0085, 0.010, 0.145, 8), chromeMat);
    shiftRod.position.set(0, 0.072, 0);
    const shiftKnob = new THREE.Mesh(new THREE.SphereGeometry(0.028, 14, 12), wheelGripMat);
    shiftKnob.position.set(0, 0.148, 0);
    const shiftCap = new THREE.Mesh(new THREE.CylinderGeometry(0.019, 0.019, 0.006, 12), brushedAluMat);
    shiftCap.position.set(0, 0.172, 0);
    shiftLeverPivot.add(shiftRod, shiftKnob, shiftCap);

    // Hareketli 3D El Freni Kolu (Space / A tuşuna basınca yukarı kalkar!)
    handbrakePivot = new THREE.Group();
    handbrakePivot.position.set(-0.08, beltY + 0.02, dashZ - 0.52);
    const hbArm = new THREE.Mesh(new THREE.BoxGeometry(0.024, 0.028, 0.19), wheelGripMat);
    hbArm.position.set(0, 0.018, 0.085);
    const hbBtn = new THREE.Mesh(new THREE.CylinderGeometry(0.008, 0.008, 0.02, 8), chromeMat);
    hbBtn.rotation.x = Math.PI / 2;
    hbBtn.position.set(0, 0.018, 0.185);
    handbrakePivot.add(hbArm, hbBtn);
    interior.add(tunnel, tunnelTopTrim, armRestLid, shiftBoot, shiftLeverPivot, handbrakePivot);

    // Direksiyon Mili + Sinyal & Silecek Kolları
    const colShaft = new THREE.Mesh(new THREE.CylinderGeometry(0.038, 0.044, 0.20, 12), dashMat);
    colShaft.rotation.x = Math.PI / 2 - 0.22;
    colShaft.position.set(0.40, beltY + 0.14, dashZ - 0.18);
    const stalkL = new THREE.Mesh(new THREE.CylinderGeometry(0.007, 0.007, 0.13, 6), darkMetal);
    stalkL.rotation.z = Math.PI / 2 + 0.18;
    stalkL.position.set(0.49, beltY + 0.155, dashZ - 0.22);
    const stalkR = new THREE.Mesh(new THREE.CylinderGeometry(0.007, 0.007, 0.13, 6), darkMetal);
    stalkR.rotation.z = Math.PI / 2 - 0.18;
    stalkR.position.set(0.31, beltY + 0.155, dashZ - 0.22);
    interior.add(colShaft, stalkL, stalkR);

    // MODERN ALTI DÜZ SPOR DİREKSİYON SİMİDİ (Üst halka kadranı kapatmaz, ibreler tamamen açık!)
    steeringWheelPivot = new THREE.Group();
    steeringWheelPivot.position.set(0.40, beltY + 0.115, dashZ - 0.30);
    steeringWheelPivot.rotation.x = -0.24;

    const wheelRing = new THREE.Mesh(new THREE.TorusGeometry(0.162, 0.0155, 14, 36), wheelGripMat);
    for (const sx of [-1, 1]) {
      const grip = new THREE.Mesh(new THREE.BoxGeometry(0.025, 0.046, 0.026), seatLeatherMat);
      grip.position.set(sx * 0.150, 0.045, 0);
      grip.rotation.z = sx * 0.26;
      steeringWheelPivot.add(grip);
    }
    const topMark = new THREE.Mesh(
      new THREE.TorusGeometry(0.162, 0.0168, 10, 8, 0.14),
      new THREE.MeshStandardMaterial({ color: '#dc2626', roughness: 0.45 })
    );
    topMark.rotation.z = Math.PI * 0.5 - 0.07;
    const flatBottomTrim = new THREE.Mesh(new THREE.BoxGeometry(0.095, 0.016, 0.022), brushedAluMat);
    flatBottomTrim.position.set(0, -0.150, 0.002);

    const spokeL = new THREE.Mesh(new THREE.BoxGeometry(0.115, 0.025, 0.013), brushedAluMat);
    spokeL.position.set(0.092, -0.014, 0.004);
    spokeL.rotation.z = -0.10;
    const spokeR = new THREE.Mesh(new THREE.BoxGeometry(0.115, 0.025, 0.013), brushedAluMat);
    spokeR.position.set(-0.092, -0.014, 0.004);
    spokeR.rotation.z = 0.10;
    const spokeB1 = new THREE.Mesh(new THREE.BoxGeometry(0.018, 0.115, 0.013), brushedAluMat);
    spokeB1.position.set(0.016, -0.094, 0.004);
    spokeB1.rotation.z = 0.06;
    const spokeB2 = new THREE.Mesh(new THREE.BoxGeometry(0.018, 0.115, 0.013), brushedAluMat);
    spokeB2.position.set(-0.016, -0.094, 0.004);
    spokeB2.rotation.z = -0.06;

    const hub = new THREE.Mesh(new THREE.CylinderGeometry(0.056, 0.060, 0.036, 20), wheelGripMat);
    hub.rotation.x = Math.PI / 2;
    const hubRing = new THREE.Mesh(new THREE.TorusGeometry(0.030, 0.0045, 8, 20), chromeMat);
    hubRing.position.z = -0.019;
    const hubCore = new THREE.Mesh(new THREE.CylinderGeometry(0.018, 0.018, 0.006, 16), brushedAluMat);
    hubCore.rotation.x = Math.PI / 2;
    hubCore.position.z = -0.020;

    steeringWheelPivot.add(wheelRing, topMark, flatBottomTrim, spokeL, spokeR, spokeB1, spokeB2, hub, hubRing, hubCore);
    interior.add(steeringWheelPivot);

    // MODERN ERGONOMİK ÖN KOLTUKLAR (Minder + Sırtlık + Yan Destek Yastıkları + Krom Başlık Çubukları!)
    for (const sx of [0.40, -0.40]) {
      const seatGroup = new THREE.Group();
      seatGroup.position.set(sx, beltY - 0.24, dashZ - 0.68);
      // Oturma minderi + yan baldır destekleri
      const cushion = new THREE.Mesh(new THREE.BoxGeometry(0.46, 0.11, 0.48), seatAccentMat);
      cushion.position.set(0, 0.05, 0.06);
      for (const bs of [-1, 1]) {
        const cBolster = new THREE.Mesh(new THREE.BoxGeometry(0.08, 0.14, 0.48), seatLeatherMat);
        cBolster.position.set(bs * 0.22, 0.07, 0.06);
        seatGroup.add(cBolster);
      }
      // Sırtlık + yan omuz destekleri
      const back = new THREE.Mesh(new THREE.BoxGeometry(0.44, 0.56, 0.11), seatAccentMat);
      back.position.set(0, 0.34, -0.18);
      back.rotation.x = -0.16;
      for (const bs of [-1, 1]) {
        const bBolster = new THREE.Mesh(new THREE.BoxGeometry(0.085, 0.54, 0.14), seatLeatherMat);
        bBolster.position.set(bs * 0.21, 0.34, -0.15);
        bBolster.rotation.x = -0.16;
        bBolster.rotation.y = -bs * 0.22;
        seatGroup.add(bBolster);
      }
      // Krom başlık çubukları & ergonomik baş dayama
      for (const px of [-0.06, 0.06]) {
        const post = new THREE.Mesh(new THREE.CylinderGeometry(0.007, 0.007, 0.10, 6), chromeMat);
        post.position.set(px, 0.65, -0.23);
        seatGroup.add(post);
      }
      const headRest = new THREE.Mesh(new THREE.BoxGeometry(0.24, 0.15, 0.095), seatLeatherMat);
      headRest.position.set(0, 0.72, -0.23);
      seatGroup.add(cushion, back, headRest);
      interior.add(seatGroup);
    }

    // Modern Arka Koltuk Sırası (SUV & Toros kabinlerinde arkaya bakınca tam dolu!)
    if (roofLen > 1.25) {
      const rearSeatZ = dashZ - 1.48;
      const rearCushion = new THREE.Mesh(new THREE.BoxGeometry(w - 0.22, 0.13, 0.46), seatAccentMat);
      rearCushion.position.set(0, beltY - 0.18, rearSeatZ + 0.10);
      const rearBack = new THREE.Mesh(new THREE.BoxGeometry(w - 0.22, 0.50, 0.12), seatLeatherMat);
      rearBack.position.set(0, beltY + 0.10, rearSeatZ - 0.14);
      rearBack.rotation.x = -0.14;
      interior.add(rearCushion, rearBack);
      for (const hx of [-0.46, 0, 0.46]) {
        const rHead = new THREE.Mesh(new THREE.BoxGeometry(0.22, 0.14, 0.085), seatLeatherMat);
        rHead.position.set(hx, beltY + 0.41, rearSeatZ - 0.18);
        interior.add(rHead);
      }
    }

    // Tavan İç Aydınlatma Lambası & Tutamaklar
    const domeLight = new THREE.Mesh(new THREE.BoxGeometry(0.14, 0.018, 0.08), new THREE.MeshBasicMaterial({ color: '#e2f1ff' }));
    domeLight.position.set(0, roofY - 0.055, zFrontTop - 0.28);
    interior.add(domeLight);

    // Çerçeveli Canlı İç Dikiz Aynası (kokpit görüş alanının üst ortasında net görünür!)
    const rMirrorMount = new THREE.Mesh(new THREE.CylinderGeometry(0.01, 0.01, 0.11, 6), darkMetal);
    rMirrorMount.position.set(0.06, roofY - 0.095, zFrontTop + 0.05);
    const rMirrorFrame = new THREE.Mesh(new THREE.BoxGeometry(0.28, 0.078, 0.028), darkMetal);
    rMirrorFrame.position.set(0.06, roofY - 0.155, zFrontTop + 0.04);
    const rMirrorGlass = new THREE.Mesh(new THREE.PlaneGeometry(0.26, 0.064), liveMirrorMat);
    rMirrorGlass.position.set(0.06, roofY - 0.155, zFrontTop + 0.024);
    rMirrorGlass.rotation.y = Math.PI;
    mirrorMeshes.push(rMirrorGlass);
    interior.add(rMirrorMount, rMirrorFrame, rMirrorGlass);

    shellGroup.add(interior);
    // ETS2 / Forza ergonomik sürücü göz hizası: ön cam + kaput + iç/yan ayna + kadran + multimedya tam net!
    cockpitOffset.set(0.38, beltY + 0.42, dashZ - 0.72);
  }

  /**
   * Kokpitli oyuncu aracı için içi oyuk (ayak boşluğu & pedallar & koltuklar %100 görünür!) dış gövde alt profili.
   */
  function addLowerBodyWithOpenCabin(profilePts, bodyW, zCabFront, zCabRear, floorY, beltY) {
    if (!hasCockpit) {
      const geo = createExtrudedProfile(profilePts, bodyW, 0.065);
      const mesh = new THREE.Mesh(geo, paintMat);
      mesh.castShadow = true;
      mesh.receiveShadow = true;
      shellGroup.add(mesh);
      return;
    }
    // 1. Ön kaput & burun bloğu (zCabFront'tan ön tampona)
    const frontPts = profilePts.map(([z, y]) => [Math.max(zCabFront, z), y]);
    const frontGeo = createExtrudedProfile(
      [
        [zCabFront, floorY],
        ...profilePts.filter(([z]) => z >= zCabFront - 0.02),
        [zCabFront, beltY],
      ],
      bodyW,
      0.06
    );
    const frontMesh = new THREE.Mesh(frontGeo, paintMat);
    frontMesh.castShadow = true;
    frontMesh.receiveShadow = true;
    shellGroup.add(frontMesh);

    // 2. Arka bagaj / kasa bloğu (garantili dışbükey, kesişimsiz temiz profil!)
    let rearMinZ = zCabRear;
    for (const [z] of profilePts) {
      if (z < rearMinZ) rearMinZ = z;
    }
    if (zCabRear - rearMinZ > 0.15) {
      const rearMidY = floorY + (beltY - floorY) * 0.52;
      const rearGeo = createExtrudedProfile(
        [
          [rearMinZ + 0.02, floorY],
          [zCabRear, floorY],
          [zCabRear, beltY],
          [rearMinZ + 0.04, beltY],
          [rearMinZ, rearMidY],
        ],
        bodyW,
        0.06
      );
      const rearMesh = new THREE.Mesh(rearGeo, paintMat);
      rearMesh.castShadow = true;
      rearMesh.receiveShadow = true;
      shellGroup.add(rearMesh);
    }

    // 3. İçi açık kabin taban sacı + sol/sağ ince dış kapı panelleri (kabin içi tamamen boş -> pedallar & koltuklar net!)
    const cabLen = Math.max(0.4, zCabFront - zCabRear);
    const cabMidZ = (zCabFront + zCabRear) * 0.5;
    const underPan = new THREE.Mesh(new THREE.BoxGeometry(bodyW - 0.06, 0.14, cabLen + 0.12), darkMetal);
    underPan.position.set(0, floorY + 0.07, cabMidZ);
    shellGroup.add(underPan);

    const sideH = beltY - floorY;
    for (const sx of [-1, 1]) {
      const doorSkin = new THREE.Mesh(new THREE.BoxGeometry(0.085, sideH, cabLen + 0.14), paintMat);
      doorSkin.position.set(sx * (bodyW * 0.5 - 0.042), floorY + sideH * 0.5, cabMidZ);
      doorSkin.castShadow = true;
      doorSkin.receiveShadow = true;
      shellGroup.add(doorSkin);
    }
  }

  function buildBodyShell(vehicleType) {
    while (shellGroup.children.length > 0) {
      const ch = shellGroup.children[0];
      shellGroup.remove(ch);
      ch.traverse?.((node) => {
        if (node.isMesh && node.geometry) node.geometry.dispose();
      });
    }
    steeringWheelPivot = null;
    shiftLeverPivot = null;
    handbrakePivot = null;
    pedalGasPivot = null;
    pedalBrakePivot = null;
    pedalClutchPivot = null;
    mirrorMeshes = [];
    wiperPivots = [];

    const isToros = vehicleType === 'toros';
    const isPickup = vehicleType === 'pickup';
    const isMinibus = vehicleType === 'minibus';
    const isTruck = vehicleType === 'truck';
    const isVan = vehicleType === 'van';

    const bodyW = isTruck ? 2.26 : isMinibus || isVan ? 2.02 : isToros ? 1.80 : 1.94;
    const bodyL = isTruck ? 6.10 : isMinibus ? 5.10 : isVan ? 4.86 : isPickup ? 4.72 : isToros ? 4.38 : 4.32;

    if (isTruck) {
      // Gerçekçi Karadeniz Damperli / Odun Yüklü Kamyon (Ford Cargo / BMC tarzı!)
      const cab = new THREE.Mesh(new THREE.BoxGeometry(bodyW - 0.08, 1.92, 1.82), paintMat);
      cab.position.set(0, 1.56, 2.06);
      cab.castShadow = true;
      cab.receiveShadow = true;
      const cabWind = new THREE.Mesh(new THREE.PlaneGeometry(bodyW - 0.24, 0.82), glassMat);
      cabWind.position.set(0, 1.92, 2.98);
      cabWind.rotation.x = -0.10;
      for (const sx of [-1, 1]) {
        const sideW = new THREE.Mesh(new THREE.BoxGeometry(0.03, 0.72, 1.15), glassMat);
        sideW.position.set(sx * (bodyW * 0.5 - 0.03), 1.92, 2.15);
        shellGroup.add(sideW);
      }
      // Kamyon şasisi & yüksek ahşap/çelik kasa + odun/çakıl yükü
      const chassis = new THREE.Mesh(new THREE.BoxGeometry(bodyW - 0.22, 0.34, 5.75), darkMetal);
      chassis.position.set(0, 0.66, 0.0);
      const cargoBox = new THREE.Mesh(new THREE.BoxGeometry(bodyW + 0.04, 1.25, 3.85), trimMat);
      cargoBox.position.set(0, 1.50, -0.95);
      cargoBox.castShadow = true;
      cargoBox.receiveShadow = true;
      // Kasa içi çam tomruk yükü
      const tLogGeo = new THREE.CylinderGeometry(0.18, 0.19, 3.6, 8);
      tLogGeo.rotateX(Math.PI / 2);
      for (const [lx, ly] of [[-0.65, 2.18], [-0.22, 2.22], [0.22, 2.22], [0.65, 2.18], [-0.40, 2.46], [0.0, 2.50], [0.40, 2.46]]) {
        const lg = new THREE.Mesh(tLogGeo, woodMat);
        lg.position.set(lx, ly, -0.95);
        lg.castShadow = true;
        shellGroup.add(lg);
      }
      // Kamyon üst turuncu tepe lambaları
      const amberMat = new THREE.MeshBasicMaterial({ color: '#f59e0b' });
      for (const ax of [-0.65, 0.65]) {
        const beacon = new THREE.Mesh(new THREE.BoxGeometry(0.16, 0.10, 0.12), amberMat);
        beacon.position.set(ax, 2.56, 2.75);
        shellGroup.add(beacon);
      }
      shellGroup.add(cab, cabWind, chassis, cargoBox);
    } else if (isVan) {
      // Yayla Panelvan / Yük Minibüsü (Ford Transit / Doblo tarzı!)
      const vanGeo = createExtrudedProfile(
        [
          [-2.38, 0.52],
          [2.38, 0.52],
          [2.42, 1.15],
          [1.92, 2.14],
          [-2.36, 2.14],
          [-2.40, 1.24],
        ],
        bodyW,
        0.07
      );
      const vanBody = new THREE.Mesh(vanGeo, paintMat);
      vanBody.castShadow = true;
      vanBody.receiveShadow = true;
      const frontGlass = new THREE.Mesh(new THREE.PlaneGeometry(bodyW - 0.20, 0.80), glassMat);
      frontGlass.position.set(0, 1.66, 2.18);
      frontGlass.rotation.x = -0.38;
      for (const sx of [-1, 1]) {
        const cabGlass = new THREE.Mesh(new THREE.BoxGeometry(0.03, 0.64, 1.12), glassMat);
        cabGlass.position.set(sx * (bodyW * 0.5 + 0.005), 1.64, 1.24);
        shellGroup.add(cabGlass);
      }
      shellGroup.add(vanBody, frontGlass);
    } else if (isMinibus) {
      // Trabzon - Tonya - Erikbeli Beyaz Yayla Dolmuşu / Minibüsü!
      const vanGeo = createExtrudedProfile(
        [
          [-2.52, 0.56],
          [2.52, 0.56],
          [2.54, 1.24],
          [2.16, 2.24],
          [-2.48, 2.24],
          [-2.54, 1.32],
        ],
        bodyW,
        0.07
      );
      const vanBody = new THREE.Mesh(vanGeo, paintMat);
      vanBody.castShadow = true;
      vanBody.receiveShadow = true;
      shellGroup.add(vanBody);

      // Mavi dolmuş yan şeridi + cam kuşağı + ışıklı güzergâh tabelası
      for (const sx of [-1, 1]) {
        const stripe = new THREE.Mesh(new THREE.BoxGeometry(0.03, 0.18, 4.75), blueStripeMat);
        stripe.position.set(sx * (bodyW * 0.5 + 0.005), 1.04, -0.02);
        const sideGlass = new THREE.Mesh(new THREE.BoxGeometry(0.03, 0.68, 4.15), glassMat);
        sideGlass.position.set(sx * (bodyW * 0.5 + 0.006), 1.68, -0.18);
        shellGroup.add(stripe, sideGlass);
      }
      const frontGlass = new THREE.Mesh(new THREE.PlaneGeometry(bodyW - 0.18, 0.86), glassMat);
      frontGlass.position.set(0, 1.72, 2.36);
      frontGlass.rotation.x = -0.34;
      const signBoard = new THREE.Mesh(
        new THREE.BoxGeometry(1.45, 0.24, 0.10),
        new THREE.MeshBasicMaterial({ map: createDolmusSignTexture() })
      );
      signBoard.position.set(0, 2.32, 2.02);
      shellGroup.add(frontGlass, signBoard);
    } else if (isPickup) {
      addLowerBodyWithOpenCabin(
        [
          [-2.28, 0.56],
          [2.24, 0.56],
          [2.28, 0.86],
          [2.10, 1.12],
          [1.04, 1.16],
          [-2.26, 1.16],
          [-2.30, 0.88],
        ],
        bodyW,
        1.06,
        -0.42,
        0.56,
        1.16
      );

      // Kaput kası (kokpitten ön camda gerçekçi kaput kabartması!)
      const hoodRidge = new THREE.Mesh(new THREE.BoxGeometry(1.12, 0.045, 0.96), paintMat);
      hoodRidge.position.set(0, 1.17, 1.56);
      hoodRidge.rotation.x = 0.035;
      shellGroup.add(hoodRidge);

      buildOpenCabin({
        w: 1.72,
        beltY: 1.16,
        roofY: 1.84,
        zFrontBase: 1.04,
        zFrontTop: 0.66,
        zRearTop: -0.34,
        zRearBase: -0.40,
      });

      const bedFloor = new THREE.Mesh(new THREE.BoxGeometry(1.56, 0.14, 1.70), bedMat);
      bedFloor.position.set(0, 1.14, -1.36);
      shellGroup.add(bedFloor);

      const rbL = new THREE.Mesh(new THREE.CylinderGeometry(0.048, 0.048, 0.72, 8), darkMetal);
      rbL.position.set(0.76, 1.52, -0.54);
      const rbR = rbL.clone();
      rbR.position.x = -0.76;
      const rbTop = new THREE.Mesh(new THREE.CylinderGeometry(0.048, 0.048, 1.58, 8), darkMetal);
      rbTop.rotation.z = Math.PI / 2;
      rbTop.position.set(0, 1.86, -0.54);
      shellGroup.add(rbL, rbR, rbTop);

      const logGeo = new THREE.CylinderGeometry(0.14, 0.155, 1.52, 9);
      logGeo.rotateX(Math.PI / 2);
      for (const [lx, ly, lz] of [[-0.24, 1.32, -1.36], [0.14, 1.32, -1.38], [-0.05, 1.55, -1.36]]) {
        const log = new THREE.Mesh(logGeo, woodMat);
        log.position.set(lx, ly, lz);
        log.castShadow = true;
        shellGroup.add(log);
      }
    } else if (isToros) {
      addLowerBodyWithOpenCabin(
        [
          [-2.12, 0.44],
          [2.10, 0.44],
          [2.14, 0.72],
          [1.98, 0.94],
          [0.92, 1.00],
          [-2.08, 1.00],
          [-2.14, 0.72],
        ],
        bodyW,
        0.96,
        -1.65,
        0.44,
        1.00
      );

      const hoodRidge = new THREE.Mesh(new THREE.BoxGeometry(1.06, 0.036, 0.98), paintMat);
      hoodRidge.position.set(0, 1.00, 1.46);
      hoodRidge.rotation.x = 0.045;
      shellGroup.add(hoodRidge);

      buildOpenCabin({
        w: 1.62,
        beltY: 1.00,
        roofY: 1.64,
        zFrontBase: 0.92,
        zFrontTop: 0.48,
        zRearTop: -1.78,
        zRearBase: -2.06,
      });

      const rL = new THREE.Mesh(new THREE.BoxGeometry(0.05, 0.06, 2.05), chromeMat);
      rL.position.set(0.60, 1.70, -0.65);
      const rR = rL.clone();
      rR.position.x = -0.60;
      shellGroup.add(rL, rR);
    } else {
      addLowerBodyWithOpenCabin(
        [
          [-2.08, 0.54],
          [2.08, 0.54],
          [2.12, 0.86],
          [1.94, 1.14],
          [0.98, 1.18],
          [-2.06, 1.18],
          [-2.10, 0.86],
        ],
        bodyW,
        1.02,
        -1.62,
        0.54,
        1.18
      );

      const hoodRidge = new THREE.Mesh(new THREE.BoxGeometry(1.16, 0.048, 0.90), paintMat);
      hoodRidge.position.set(0, 1.185, 1.48);
      hoodRidge.rotation.x = 0.038;
      shellGroup.add(hoodRidge);

      buildOpenCabin({
        w: 1.74,
        beltY: 1.18,
        roofY: 1.88,
        zFrontBase: 0.98,
        zFrontTop: 0.54,
        zRearTop: -1.80,
        zRearBase: -2.04,
      });

      // Tavan portbagaj & anten
      const rackL = new THREE.Mesh(new THREE.BoxGeometry(0.065, 0.075, 1.95), trimMat);
      rackL.position.set(0.68, 1.95, -0.62);
      const rackR = rackL.clone();
      rackR.position.x = -0.68;
      const bar1 = new THREE.Mesh(new THREE.BoxGeometry(1.42, 0.045, 0.07), trimMat);
      bar1.position.set(0, 1.97, 0.08);
      const bar2 = bar1.clone();
      bar2.position.z = -1.26;
      const antenna = new THREE.Mesh(new THREE.CylinderGeometry(0.006, 0.010, 0.42, 6), darkMetal);
      antenna.position.set(0, 2.08, -1.55);
      antenna.rotation.x = -0.35;
      shellGroup.add(rackL, rackR, bar1, bar2, antenna);

      // Arka kapı stepne lastiği (plakalı ve göbekli)
      const spare = new THREE.Mesh(new THREE.CylinderGeometry(0.39, 0.39, 0.24, 18), tireMat);
      spare.rotation.x = Math.PI / 2;
      spare.position.set(0.24, 1.14, -2.26);
      const spareRim = new THREE.Mesh(new THREE.CylinderGeometry(0.22, 0.22, 0.26, 14), rimMat);
      spareRim.rotation.x = Math.PI / 2;
      spareRim.position.set(0.24, 1.14, -2.26);
      shellGroup.add(spare, spareRim);
    }

    // Tamponlar, Çamurluk Dodikleri, Kapı Kolları, Paçalıklar, Çok-Elemanlı Far/Stop & 61 Plaka
    const frontZ = bodyL * 0.5 + 0.01;
    const rearZ = -(bodyL * 0.5 + 0.01);
    const bY = isToros ? 0.50 : 0.60;

    const bumperF = new THREE.Mesh(new THREE.BoxGeometry(bodyW + 0.12, 0.24, 0.26), darkMetal);
    bumperF.position.set(0, bY, frontZ + 0.04);
    const bumperR = new THREE.Mesh(new THREE.BoxGeometry(bodyW + 0.12, 0.24, 0.26), darkMetal);
    bumperR.position.set(0, bY, rearZ - 0.04);
    shellGroup.add(bumperF, bumperR);

    // Ön krom koruma plakası (SUV / Pickup)
    if (!isToros && !isMinibus && !isTruck && !isVan) {
      const skid = new THREE.Mesh(new THREE.BoxGeometry(0.96, 0.14, 0.08), brushedAluMat);
      skid.position.set(0, bY - 0.10, frontZ + 0.14);
      skid.rotation.x = 0.28;
      shellGroup.add(skid);
    }

    // Çok çıtalı ön panjur + merkez amblem
    const grilleY = isToros ? 0.74 : isTruck ? 1.04 : isMinibus || isVan ? 0.96 : 0.90;
    const grille = new THREE.Mesh(new THREE.BoxGeometry(1.14, 0.26, 0.07), pianoBlackMat);
    grille.position.set(0, grilleY, frontZ + 0.02);
    shellGroup.add(grille);
    for (const dy of [-0.06, 0, 0.06]) {
      const gBar = new THREE.Mesh(new THREE.BoxGeometry(1.08, 0.022, 0.09), chromeMat);
      gBar.position.set(0, grilleY + dy, frontZ + 0.03);
      shellGroup.add(gBar);
    }
    const badge = new THREE.Mesh(new THREE.CylinderGeometry(0.055, 0.055, 0.03, 12), chromeMat);
    badge.rotation.x = Math.PI / 2;
    badge.position.set(0, grilleY, frontZ + 0.065);
    shellGroup.add(badge);

    // Çamurluk dodikleri, kapı kolları, yan basamak ve arka paçalıklar
    const fenderGeo = new THREE.BoxGeometry(0.11, 0.15, 0.94);
    const handleGeo = new THREE.BoxGeometry(0.04, 0.045, 0.18);
    const flapGeo = new THREE.BoxGeometry(0.28, 0.22, 0.035);
    for (const sx of [-1, 1]) {
      for (const sz of [1.40, -1.38]) {
        const fnd = new THREE.Mesh(fenderGeo, rubberMat);
        fnd.position.set(sx * (bodyW * 0.5 + 0.02), isToros ? 0.66 : 0.78, sz);
        shellGroup.add(fnd);
      }
      // Ön & arka kapı kolları
      for (const hz of [0.16, -0.78]) {
        if ((isPickup || isTruck || isVan) && hz < 0) continue;
        const hnd = new THREE.Mesh(handleGeo, isToros ? chromeMat : darkMetal);
        hnd.position.set(sx * (bodyW * 0.5 + 0.015), isToros ? 0.88 : isTruck ? 1.38 : 1.04, isTruck ? 1.92 : hz);
        shellGroup.add(hnd);
      }
      // Arka kauçuk paçalıklar
      const flap = new THREE.Mesh(flapGeo, rubberMat);
      flap.position.set(sx * 0.86, 0.34, -1.84);
      shellGroup.add(flap);

      if (!isToros) {
        const step = new THREE.Mesh(new THREE.BoxGeometry(0.16, 0.055, 1.88), trimMat);
        step.position.set(sx * (bodyW * 0.5 + 0.03), 0.44, 0.0);
        shellGroup.add(step);
      }
    }

    const exhaust = new THREE.Mesh(new THREE.CylinderGeometry(0.048, 0.048, 0.32, 10), chromeMat);
    exhaust.rotation.x = Math.PI / 2;
    exhaust.position.set(-0.56, bY - 0.10, rearZ - 0.12);
    shellGroup.add(exhaust);

    // Çok-elemanlı ön farlar + sis farları
    const hlBezelGeo = new THREE.BoxGeometry(0.40, 0.21, 0.07);
    const hlGeo = new THREE.BoxGeometry(0.34, 0.15, 0.09);
    const fogGeo = new THREE.CylinderGeometry(0.06, 0.06, 0.06, 10);
    fogGeo.rotateX(Math.PI / 2);
    for (const sx of [1, -1]) {
      const bezel = new THREE.Mesh(hlBezelGeo, darkMetal);
      bezel.position.set(sx * 0.69, grilleY + 0.02, frontZ + 0.015);
      const hl = new THREE.Mesh(hlGeo, headMat);
      hl.position.set(sx * 0.69, grilleY + 0.02, frontZ + 0.03);
      const fog = new THREE.Mesh(fogGeo, fogLampMat);
      fog.position.set(sx * 0.66, bY, frontZ + 0.14);
      shellGroup.add(bezel, hl, fog);
    }

    // 3 Bölgeli Arka Stop (Kırmızı fren + Kehribar sinyal + Beyaz geri vites!)
    const tailY = isToros ? 0.78 : isMinibus ? 0.96 : 0.92;
    for (const [sx, sMat] of [[1, signalLMat], [-1, signalRMat]]) {
      const tailFrame = new THREE.Mesh(new THREE.BoxGeometry(0.56, 0.21, 0.07), pianoBlackMat);
      tailFrame.position.set(sx * 0.65, tailY, rearZ - 0.015);
      const tl = new THREE.Mesh(new THREE.BoxGeometry(0.32, 0.16, 0.085), brakeMat);
      tl.position.set(sx * 0.56, tailY, rearZ - 0.028);
      const rev = new THREE.Mesh(new THREE.BoxGeometry(0.14, 0.06, 0.088), reverseMat);
      rev.position.set(sx * 0.56, tailY - 0.05, rearZ - 0.032);
      const sigR = new THREE.Mesh(new THREE.BoxGeometry(0.16, 0.16, 0.085), sMat);
      sigR.position.set(sx * 0.83, tailY, rearZ - 0.028);
      const sigF = new THREE.Mesh(new THREE.BoxGeometry(0.14, 0.15, 0.095), sMat);
      sigF.position.set(sx * 0.88, grilleY + 0.02, frontZ + 0.02);
      shellGroup.add(tailFrame, tl, rev, sigR, sigF);
    }

    // 61 Trabzon Plakalar (hem arka hem ön tamponda!)
    const plateR = new THREE.Mesh(new THREE.BoxGeometry(0.70, 0.18, 0.04), plateMat);
    plateR.position.set(-0.22, bY + 0.04, rearZ - 0.17);
    const plateF = new THREE.Mesh(new THREE.BoxGeometry(0.68, 0.17, 0.04), plateMat);
    plateF.position.set(0, bY + 0.01, frontZ + 0.17);
    shellGroup.add(plateR, plateF);
  }

  buildBodyShell(currentType);

  // 5 Kollu Yıldız Alaşım Jantlı + Kırmızı Fren Kaliperli Geniş Lastikler!
  const wheelRadius = 0.42;
  const wheelWidth = 0.30;
  const tireGeo = new THREE.CylinderGeometry(wheelRadius, wheelRadius, wheelWidth, 24);
  tireGeo.rotateZ(Math.PI / 2);
  const rimRingGeo = new THREE.CylinderGeometry(wheelRadius * 0.64, wheelRadius * 0.64, wheelWidth + 0.015, 18);
  rimRingGeo.rotateZ(Math.PI / 2);
  const rimCoreGeo = new THREE.CylinderGeometry(wheelRadius * 0.56, wheelRadius * 0.56, wheelWidth + 0.022, 16);
  rimCoreGeo.rotateZ(Math.PI / 2);
  const spokeGeo = new THREE.BoxGeometry(wheelWidth + 0.032, 0.052, wheelRadius * 1.18);
  const hubCapGeo = new THREE.CylinderGeometry(0.08, 0.08, wheelWidth + 0.04, 12);
  hubCapGeo.rotateZ(Math.PI / 2);
  const caliperGeo = new THREE.BoxGeometry(0.09, 0.16, 0.11);

  const wxAxle = type === 'truck' ? 1.06 : 0.96;
  const wzFront = type === 'truck' ? 2.02 : 1.40;
  const wzRear = type === 'truck' ? -1.68 : -1.38;
  const wheelDefs = [
    { name: 'FL', x: wxAxle, z: wzFront, front: true },
    { name: 'FR', x: -wxAxle, z: wzFront, front: true },
    { name: 'RL', x: wxAxle, z: wzRear, front: false },
    { name: 'RR', x: -wxAxle, z: wzRear, front: false },
  ];

  const wheels = [];
  for (const wd of wheelDefs) {
    const steerPivot = new THREE.Group();
    steerPivot.position.set(wd.x, wheelRadius, wd.z);
    const spinPivot = new THREE.Group();
    const tireMesh = new THREE.Mesh(tireGeo, tireMat);
    tireMesh.castShadow = true;
    const rimRing = new THREE.Mesh(rimRingGeo, rimMat);
    const rimCore = new THREE.Mesh(rimCoreGeo, darkMetal);
    const hubCap = new THREE.Mesh(hubCapGeo, chromeMat);
    spinPivot.add(tireMesh, rimRing, rimCore, hubCap);
    for (let s = 0; s < 5; s++) {
      const sp = new THREE.Mesh(spokeGeo, rimMat);
      sp.rotation.x = (s * Math.PI) / 5;
      spinPivot.add(sp);
    }
    if (!isTraffic) {
      const caliper = new THREE.Mesh(caliperGeo, caliperMat);
      caliper.position.set(Math.sign(wd.x) * 0.06, 0.06, -0.14);
      steerPivot.add(caliper);
    }
    steerPivot.add(spinPivot);
    root.add(steerPivot);
    wheels.push({ steerPivot, spinPivot, front: wd.front });
  }

  // Gerçekçi Dağılan Far Işığı (Koni YOK!) + Lens Parıltısı + Yola Yayılan Işık Havuzu + Selektör (Online Dahil!)
  const spotlights = [];
  const headHaloSprites = [];
  const haloMat = new THREE.SpriteMaterial({
    map: getHeadlightHaloTexture(),
    color: '#fff6d8',
    transparent: true,
    opacity: 0.72,
    depthWrite: false,
    blending: THREE.AdditiveBlending,
  });
  for (const side of [-0.69, 0.69]) {
    const sp = new THREE.Sprite(haloMat);
    sp.position.set(side, 0.92, 2.38);
    sp.scale.set(1.15, 0.85, 1);
    sp.visible = false;
    bodyTilt.add(sp);
    headHaloSprites.push(sp);
  }

  // Yol üstünde yumuşak dağılan gerçekçi far ışığı havuzu (hem yerel hem online kuzen araçlarında görünür!)
  let groundBeamMesh = null;
  let groundBeamMat = null;
  if (!isTraffic) {
    groundBeamMat = new THREE.MeshBasicMaterial({
      map: getGroundBeamTexture(),
      color: '#fff4d4',
      transparent: true,
      opacity: 0.42,
      depthWrite: false,
      blending: THREE.AdditiveBlending,
      polygonOffset: true,
      polygonOffsetFactor: -2,
      polygonOffsetUnits: -2,
    });
    const gbGeo = new THREE.PlaneGeometry(14.5, 34);
    gbGeo.rotateX(-Math.PI / 2);
    groundBeamMesh = new THREE.Mesh(gbGeo, groundBeamMat);
    groundBeamMesh.position.set(0, 0.28, 18.8);
    groundBeamMesh.visible = false;
    bodyTilt.add(groundBeamMesh);
  }

  if (enableSpotlights) {
    for (const side of [-0.68, 0.68]) {
      const spot = new THREE.SpotLight('#fff4d2', 0, 140, Math.PI / 2.85, 0.92, 1.32);
      spot.position.set(side, 0.94, 2.32);
      const target = new THREE.Object3D();
      target.position.set(side * 1.5, -0.5, 28);
      bodyTilt.add(spot, target);
      spot.target = target;
      spotlights.push(spot);
    }
  }

  let headlightsOn = false;
  let highBeamOn = false;
  let signalMode = 0;

  function applyLightVisuals() {
    const active = headlightsOn || highBeamOn;
    headMat.color.set(highBeamOn ? '#ffffff' : active ? '#fffbe6' : '#e6eee6');
    haloMat.color.set(highBeamOn ? '#e8f4ff' : '#fff5d6');
    haloMat.opacity = highBeamOn ? 0.95 : 0.68;
    for (const sp of headHaloSprites) {
      sp.visible = active;
      sp.scale.set(highBeamOn ? 1.85 : 1.15, highBeamOn ? 1.35 : 0.85, 1);
    }
    if (groundBeamMesh && groundBeamMat) {
      groundBeamMesh.visible = active;
      groundBeamMat.color.set(highBeamOn ? '#e6f2ff' : '#fff2ce');
      groundBeamMat.opacity = highBeamOn ? 0.62 : 0.38;
      groundBeamMesh.scale.set(highBeamOn ? 1.18 : 1.0, 1, highBeamOn ? 1.58 : 1.0);
      groundBeamMesh.position.z = highBeamOn ? 27.5 : 18.8;
    }
    for (const s of spotlights) {
      s.color.set(highBeamOn ? '#edf6ff' : '#fff4d2');
      s.intensity = highBeamOn ? 54 : headlightsOn ? 26 : 0;
      s.distance = highBeamOn ? 225 : 140;
      s.angle = highBeamOn ? Math.PI / 3.2 : Math.PI / 2.85;
    }
  }

  let nameTag = null;
  if (label) {
    nameTag = createNameTagSprite(label, color);
    root.add(nameTag.sprite);
  }

  let chatSprite = null;
  let chatTimer = 0;
  function showChatBubble(text) {
    if (!text) return;
    if (chatSprite) {
      root.remove(chatSprite);
      chatSprite.material.map?.dispose();
      chatSprite.material.dispose();
      chatSprite = null;
    }
    const c = document.createElement('canvas');
    c.width = 360;
    c.height = 84;
    const ctx = c.getContext('2d');
    ctx.font = 'bold 28px "Segoe UI", sans-serif';
    const tw = Math.min(310, ctx.measureText(text).width);
    const bw = Math.max(120, tw + 44);
    const bx = (360 - bw) * 0.5;
    ctx.fillStyle = 'rgba(255, 255, 255, 0.94)';
    ctx.strokeStyle = '#16a34a';
    ctx.lineWidth = 4;
    ctx.beginPath();
    ctx.roundRect(bx, 8, bw, 54, 16);
    ctx.fill();
    ctx.stroke();
    ctx.fillStyle = '#0f172a';
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    ctx.fillText(text, 180, 36, 300);

    const tex = new THREE.CanvasTexture(c);
    tex.colorSpace = THREE.SRGBColorSpace;
    const mat = new THREE.SpriteMaterial({ map: tex, transparent: true, depthWrite: false });
    chatSprite = new THREE.Sprite(mat);
    chatSprite.position.set(0, 3.65, 0);
    chatSprite.scale.set(4.8, 1.12, 1);
    root.add(chatSprite);
    chatTimer = 4.2;
  }

  return {
    root,
    bodyTilt,
    wheelRadius,
    getCockpitLocalOffset: () => cockpitOffset,
    setColor(hex) {
      currentColor = hex || '#d94832';
      paintMat.color.set(currentColor);
      if (nameTag && label) nameTag.redraw(label, currentColor);
    },
    setPlateText(code) {
      plateObj.redraw(code);
    },
    setVehicleType(nextType) {
      if (!nextType || nextType === currentType) return;
      currentType = nextType;
      buildBodyShell(currentType);
    },
    getVehicleType: () => currentType,
    setLabel(newName, hex, distText = '') {
      if (!newName) return;
      if (!nameTag) {
        nameTag = createNameTagSprite(newName, hex || currentColor);
        root.add(nameTag.sprite);
      }
      nameTag.redraw(newName, hex || currentColor, distText);
    },
    updateNameTag(newName, hex, distMeters = 0) {
      const distText =
        typeof distMeters === 'number' && Number.isFinite(distMeters) && distMeters > 1
          ? distMeters >= 1000
            ? `${(distMeters / 1000).toFixed(1)} km`
            : `${Math.round(distMeters)} m`
          : '';
      this.setLabel(newName, hex, distText);
    },
    setHeadlights(on) {
      headlightsOn = Boolean(on);
      applyLightVisuals();
    },
    getHeadlights: () => headlightsOn,
    setHighBeam(on) {
      const next = Boolean(on);
      if (next === highBeamOn) return;
      highBeamOn = next;
      applyLightVisuals();
    },
    getHighBeam: () => highBeamOn,
    setMirrorTexture(tex) {
      if (!tex || !hasCockpit) return;
      tex.wrapS = THREE.RepeatWrapping;
      tex.repeat.set(-1, 1);
      tex.offset.set(1, 0);
      liveMirrorMat = new THREE.MeshBasicMaterial({ map: tex });
      for (const m of mirrorMeshes) {
        m.material = liveMirrorMat;
      }
    },
    setSignalMode(mode) {
      signalMode = Number(mode) || 0;
    },
    getSignalMode: () => signalMode,
    showChatBubble,
    updateVisuals(arg0, speedArg = 0, dtArg = 0.016, isBrakingArg = false, bodyPitchArg = 0, bodyRollArg = 0) {
      let steerAngle = 0;
      let speed = 0;
      let dt = 0.016;
      let isBraking = false;
      let bodyPitch = 0;
      let bodyRoll = 0;
      let rpm = 900;
      let gear = 'N';
      let wiperActive = false;
      let rainIntensity = 0;
      let snowIntensity = 0;
      let inCockpit = false;
      let odometerKm = 0;
      let throttleInput = 0;
      let brakeInput = 0;
      let clutchInput = 0;
      let handbrakeInput = false;

      if (arg0 && typeof arg0 === 'object') {
        steerAngle = Number(arg0.steerVisual ?? arg0.steerAngle ?? 0) || 0;
        speed = Number(arg0.speed ?? 0) || 0;
        dt = Number(arg0.dt ?? 0.016) || 0.016;
        isBraking = Boolean(arg0.braking ?? arg0.isBraking);
        bodyPitch = Number(arg0.pitchVisual ?? arg0.bodyPitch ?? 0) || 0;
        bodyRoll = Number(arg0.rollVisual ?? arg0.bodyRoll ?? 0) || 0;
        rpm = Number(arg0.rpm ?? 900) || 900;
        gear = arg0.gear ?? 'N';
        wiperActive = Boolean(arg0.wiperActive);
        rainIntensity = Number(arg0.rainIntensity ?? 0) || 0;
        snowIntensity = Number(arg0.snowIntensity ?? 0) || 0;
        inCockpit = Boolean(arg0.inCockpit);
        odometerKm = Number(arg0.odometerKm ?? 0) || 0;
        throttleInput = Number(arg0.throttleInput ?? 0) || 0;
        brakeInput = Number(arg0.brakeInput ?? 0) || 0;
        clutchInput = Number(arg0.clutchInput ?? 0) || 0;
        handbrakeInput = Boolean(arg0.handbrakeInput);
      } else {
        steerAngle = Number(arg0) || 0;
        speed = Number(speedArg) || 0;
        dt = Number(dtArg) || 0.016;
        isBraking = Boolean(isBrakingArg);
        bodyPitch = Number(bodyPitchArg) || 0;
        bodyRoll = Number(bodyRollArg) || 0;
      }

      const spinDelta = (speed * dt) / wheelRadius;
      for (const w of wheels) {
        if (w.front) w.steerPivot.rotation.y = -steerAngle * 0.54;
        if (Number.isFinite(spinDelta)) w.spinPivot.rotation.x += spinDelta;
      }
      if (steeringWheelPivot) {
        steeringWheelPivot.rotation.z = steerAngle * 2.25;
      }
      // Araç içi canlı H-vites kolu animasyonu (1-2-3-4-5-R-N!)
      if (shiftLeverPivot) {
        const gStr = String(gear);
        let tX = 0;
        let tZ = 0;
        if (gStr === '1') { tX = 0.28; tZ = -0.22; }
        else if (gStr === '2') { tX = -0.28; tZ = -0.22; }
        else if (gStr === '3') { tX = 0.28; tZ = 0; }
        else if (gStr === '4') { tX = -0.28; tZ = 0; }
        else if (gStr === '5') { tX = 0.28; tZ = 0.22; }
        else if (gStr === 'R') { tX = -0.28; tZ = 0.24; }
        const shiftBlend = Math.min(1, dt * 16);
        shiftLeverPivot.rotation.x += (tX - shiftLeverPivot.rotation.x) * shiftBlend;
        shiftLeverPivot.rotation.z += (tZ - shiftLeverPivot.rotation.z) * shiftBlend;
      }
      // Canlı 3D Pedallar (Gaz, Fren, Debriyaj) & El Freni Kolu Animasyonu (net ve senkronize hareket!)
      const pedBlend = Math.min(1, dt * 20);
      if (pedalGasPivot) {
        const gPress = Math.max(0, Math.min(1, throttleInput));
        pedalGasPivot.rotation.x += (-gPress * 0.56 - pedalGasPivot.rotation.x) * pedBlend;
      }
      if (pedalBrakePivot) {
        const bPress = Math.max(0, Math.min(1, brakeInput || (isBraking ? 0.85 : 0)));
        pedalBrakePivot.rotation.x += (-bPress * 0.48 - pedalBrakePivot.rotation.x) * pedBlend;
      }
      if (pedalClutchPivot) {
        const cPress = Math.max(0, Math.min(1, clutchInput));
        pedalClutchPivot.rotation.x += (-cPress * 0.58 - pedalClutchPivot.rotation.x) * pedBlend;
      }
      if (handbrakePivot) {
        const targetHb = handbrakeInput ? -0.48 : 0;
        handbrakePivot.rotation.x += (targetHb - handbrakePivot.rotation.x) * pedBlend;
      }

      // Yağmur / Kar yağışında ön cam silecekleri + cam damlaları canlı çalışır!
      let wipeFrac = 0;
      if (wiperPivots.length > 0) {
        if (wiperActive) {
          wiperPhase += dt * 4.4;
          wipeFrac = 0.5 - 0.5 * Math.cos(wiperPhase);
          const sweep = wipeFrac * 1.18;
          for (const wp of wiperPivots) wp.rotation.z = -sweep;
        } else {
          for (const wp of wiperPivots) {
            wp.rotation.z += (0 - wp.rotation.z) * Math.min(1, dt * 6);
          }
        }
      }
      updateWindshieldDrops(dt, rainIntensity, snowIntensity, speed, wipeFrac, inCockpit);

      brakeMat.color.set(isBraking ? '#ff2a2a' : headlightsOn ? '#b91c1c' : '#8a1a1a');
      reverseMat.color.set(String(gear) === 'R' || speed < -0.35 ? '#ffffff' : '#94a3b8');

      const blinkOn = Math.floor(performance.now() / 420) % 2 === 0;
      const leftLit = (signalMode === 1 || signalMode === 3) && blinkOn;
      const rightLit = (signalMode === 2 || signalMode === 3) && blinkOn;
      signalLMat.color.set(leftLit ? '#ffb300' : '#6b420a');
      signalRMat.color.set(rightLit ? '#ffb300' : '#6b420a');

      // Canlı Kokpit Kadran Güncellemesi (sadece kokpitteyken çiz -> dış kamerada 0 GPU yükü!)
      if (liveCluster && inCockpit) {
        liveCluster.redraw({
          rpm,
          kmh: Math.abs(speed) * 3.6,
          gear,
          leftSig: leftLit,
          rightSig: rightLit,
          lights: headlightsOn,
          highBeam: highBeamOn,
          odometerKm,
        });
      }

      if (chatSprite) {
        chatTimer -= dt;
        if (chatTimer <= 0) {
          root.remove(chatSprite);
          chatSprite.material.map?.dispose();
          chatSprite.material.dispose();
          chatSprite = null;
        } else if (chatTimer < 0.7) {
          chatSprite.material.opacity = chatTimer / 0.7;
        }
      }

      bodyTilt.rotation.x = bodyPitch;
      bodyTilt.rotation.z = bodyRoll;
    },
    dispose() {
      if (nameTag) nameTag.dispose();
      if (chatSprite) {
        chatSprite.material.map?.dispose();
        chatSprite.material.dispose();
      }
      if (liveCluster) liveCluster.tex.dispose();
    },
  };
}
