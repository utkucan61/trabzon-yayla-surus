/**
 * RTX-TARZI PRO ATMOSFER MOTORU:
 * - PMREMGenerator ile gerçek zamanlı gökyüzü / gün batımı ortam yansıması (IBL)
 * - 2048x2048 yumuşak güneş gölgeleri + Grafik Kalite profili (Düşük / Orta / Yüksek / Ultra)
 * - 24 Saatlik Gerçek Zaman Döngüsü, Parlayan Güneş/Ay, Yıldızlar, Süzülen Bulutlar ve Yayla Kuşları
 * - Yağmur (Çisenti / Yağmur) + 3D Kar Yağışı (Hafif Kar / Yoğun Kar)
 * - Zamanla Beyazlayan Kar Birikimi (snowAmount: dağlar, çatılar, çamlar, çimenler, yollar!) + Islak Yol Parlaması
 */

import * as THREE from '../../vendor/three.module.min.js';
import { createSunGlowTexture, createSnowflakeTexture, createSoftCloudTexture } from './textures.js';

export const FOG_PRESETS = {
  clear: { label: 'Açık Hava', density: 0.00016 },
  light: { label: 'Hafif Yayla Sisi', density: 0.00042 },
  thick: { label: 'Yoğun Karadeniz Sisi', density: 0.00135 },
};

export const WEATHER_PRESETS = {
  off: { label: 'Açık', rain: 0, snow: 0 },
  rain_light: { label: 'Çisenti', rain: 0.45, snow: 0 },
  rain_heavy: { label: 'Yağmur', rain: 1.0, snow: 0 },
  snow_light: { label: 'Hafif Kar', rain: 0, snow: 0.50 },
  snow_heavy: { label: 'Yoğun Kar', rain: 0, snow: 1.0 },
};

// Eski çağrılarla uyumluluk
export const RAIN_PRESETS = WEATHER_PRESETS;

export const QUALITY_PRESETS = {
  low: { label: 'Akıcı (Mobil)', pixelRatio: 1.05, shadowSize: 512, shadowExtent: 65, shadows: false, ibl: false },
  medium: { label: 'Orta', pixelRatio: 1.15, shadowSize: 1024, shadowExtent: 90, shadows: true, ibl: true },
  high: { label: 'Yüksek', pixelRatio: 1.25, shadowSize: 1024, shadowExtent: 115, shadows: true, ibl: true },
  ultra: { label: 'Ultra', pixelRatio: 1.45, shadowSize: 1536, shadowExtent: 135, shadows: true, ibl: true },
};

// 24 saatlik yüksek kontrastlı sinematik atmosfer anahtar kareleri (güçlü yönlü güneş + derin serin gölgeler!)
const TIME_KEYS = [
  { h: 0.0, top: '#040917', hor: '#0e1b30', fog: '#0b1628', hemiS: '#2d4670', hemiG: '#0b130f', hemiI: 0.34, sunC: '#90b8ec', sunI: 0.44, cloudC: '#1c2b42', stars: 0.95, night: 1.0 },
  { h: 5.2, top: '#0e1734', hor: '#3a3f62', fog: '#28314b', hemiS: '#616f9e', hemiG: '#172018', hemiI: 0.44, sunC: '#ffa66b', sunI: 0.60, cloudC: '#555d78', stars: 0.55, night: 0.8 },
  { h: 6.5, top: '#284f8c', hor: '#ee9b60', fog: '#d6ac8b', hemiS: '#f5cfa8', hemiG: '#2e402a', hemiI: 0.62, sunC: '#ff9e4c', sunI: 1.95, cloudC: '#ffdcc0', stars: 0.05, night: 0.25 },
  { h: 9.0, top: '#1d5db8', hor: '#b2d4ea', fog: '#b6d5ea', hemiS: '#c8e4ff', hemiG: '#2f4d28', hemiI: 0.66, sunC: '#fff2d0', sunI: 2.28, cloudC: '#f6faff', stars: 0.0, night: 0.0 },
  { h: 13.5, top: '#1854ad', hor: '#b4d6ec', fog: '#b9d8ec', hemiS: '#cfe8ff', hemiG: '#32522c', hemiI: 0.68, sunC: '#fff6de', sunI: 2.42, cloudC: '#ffffff', stars: 0.0, night: 0.0 },
  { h: 17.5, top: '#24549c', hor: '#deb98a', fog: '#d2bf9f', hemiS: '#f5d9b2', hemiG: '#304426', hemiI: 0.62, sunC: '#ffc16b', sunI: 2.15, cloudC: '#ffebd0', stars: 0.0, night: 0.05 },
  { h: 19.2, top: '#20285a', hor: '#ec7c3c', fog: '#d18b64', hemiS: '#f0af7e', hemiG: '#302822', hemiI: 0.54, sunC: '#ff7d26', sunI: 1.85, cloudC: '#ffc292', stars: 0.28, night: 0.55 },
  { h: 20.6, top: '#091128', hor: '#242a48', fog: '#171f34', hemiS: '#40507a', hemiG: '#121a14', hemiI: 0.38, sunC: '#8ab2ea', sunI: 0.48, cloudC: '#2b3752', stars: 0.82, night: 0.95 },
  { h: 24.0, top: '#040917', hor: '#0e1b30', fog: '#0b1628', hemiS: '#2d4670', hemiG: '#0b130f', hemiI: 0.34, sunC: '#90b8ec', sunI: 0.44, cloudC: '#1c2b42', stars: 0.95, night: 1.0 },
];

function lerpHex(hexA, hexB, t, outColor) {
  const cA = new THREE.Color(hexA);
  const cB = new THREE.Color(hexB);
  return outColor.copy(cA).lerp(cB, t);
}

function createCloudSystem(isMobile = false) {
  // Gerçekçi yumuşak kümülüs bulut katmanları (mobilde hafif 10 bulut -> overdraw sıfıra iner!)
  const group = new THREE.Group();
  const cloudTex = createSoftCloudTexture();
  const mat = new THREE.SpriteMaterial({
    map: cloudTex,
    color: '#ffffff',
    transparent: true,
    opacity: 0.82,
    depthWrite: false,
    fog: true,
  });
  const clouds = [];
  const totalClouds = isMobile ? 16 : 42;

  for (let i = 0; i < totalClouds; i++) {
    const c = new THREE.Group();
    const puffs = isMobile ? 1 + (i % 2) : 3 + (i % 3);
    for (let p = 0; p < puffs; p++) {
      const sp = new THREE.Sprite(mat);
      const sx = 175 + ((i * 37 + p * 61) % 140);
      const sy = 68 + ((i * 23 + p * 31) % 48);
      sp.scale.set(sx, sy, 1);
      sp.position.set(
        (p - (puffs - 1) * 0.5) * 84,
        ((p % 2) - 0.5) * 18,
        ((p * 29) % 46) - 23
      );
      c.add(sp);
    }
    const ox = ((i * 419) % 4400) - 2200;
    const oz = ((i * 613) % 4400) - 2200;
    const oy = 320 + ((i * 71) % 240);
    c.position.set(ox, oy, oz);
    group.add(c);
    clouds.push({ mesh: c, ox, oy, oz, speed: 4.0 + (i % 6) * 1.3 });
  }
  return { group, mat, clouds };
}

function createBirdFlock(isMobile = false) {
  const group = new THREE.Group();
  group.name = 'YaylaBirds';
  const birds = [];
  if (isMobile) return { group, birds };

  const bodyMat = new THREE.MeshStandardMaterial({ color: '#2b2623', roughness: 0.85 });
  const wingGeo = new THREE.BoxGeometry(1.15, 0.06, 0.36);
  const bodyGeo = new THREE.BoxGeometry(0.24, 0.18, 0.85);

  for (let i = 0; i < 18; i++) {
    const bird = new THREE.Group();
    bird.add(new THREE.Mesh(bodyGeo, bodyMat));

    const leftPivot = new THREE.Group();
    leftPivot.position.set(0.12, 0.04, 0);
    const wingL = new THREE.Mesh(wingGeo, bodyMat);
    wingL.position.x = 0.55;
    leftPivot.add(wingL);

    const rightPivot = new THREE.Group();
    rightPivot.position.set(-0.12, 0.04, 0);
    const wingR = new THREE.Mesh(wingGeo, bodyMat);
    wingR.position.x = -0.55;
    rightPivot.add(wingR);

    bird.add(leftPivot, rightPivot);
    bird.scale.setScalar(0.9 + (i % 4) * 0.25);
    group.add(bird);

    birds.push({
      mesh: bird,
      leftPivot,
      rightPivot,
      radius: 45 + (i % 6) * 28,
      height: 36 + (i % 7) * 18,
      angle: (i / 18) * Math.PI * 2,
      angSpeed: (0.16 + (i % 5) * 0.04) * (i % 2 === 0 ? 1 : -1),
      centerOx: ((i * 97) % 240) - 120,
      centerOz: ((i * 131) % 240) - 120,
      flapPhase: i * 1.7,
      flapSpeed: 5.5 + (i % 4) * 1.1,
    });
  }
  return { group, birds };
}

function createRainSystem(isMobile = false) {
  const COUNT = isMobile ? 320 : 950;
  const positions = new Float32Array(COUNT * 2 * 3);
  const drops = [];
  for (let i = 0; i < COUNT; i++) {
    drops.push({
      x: (Math.random() - 0.5) * 90,
      y: Math.random() * 44,
      z: (Math.random() - 0.5) * 90,
      speed: 30 + Math.random() * 14,
    });
  }
  const geo = new THREE.BufferGeometry();
  geo.setAttribute('position', new THREE.BufferAttribute(positions, 3));
  const mat = new THREE.LineBasicMaterial({
    color: '#c8def0',
    transparent: true,
    opacity: 0.45,
    depthWrite: false,
  });
  const lines = new THREE.LineSegments(geo, mat);
  lines.visible = false;
  lines.frustumCulled = false;
  return { lines, geo, mat, drops, positions };
}

/**
 * 3D Süzülen Karadeniz Kar Yağışı Sistemi (1.500 kar tanesi, tek draw call!).
 */
function createSnowSystem(isMobile = false) {
  const COUNT = isMobile ? 420 : 1500;
  const positions = new Float32Array(COUNT * 3);
  const flakes = [];
  for (let i = 0; i < COUNT; i++) {
    const x = (Math.random() - 0.5) * 95;
    const y = Math.random() * 42;
    const z = (Math.random() - 0.5) * 95;
    flakes.push({
      x,
      y,
      z,
      speed: 2.6 + Math.random() * 2.4,
      phase: Math.random() * Math.PI * 2,
      drift: 1.0 + Math.random() * 1.4,
    });
    positions[i * 3] = x;
    positions[i * 3 + 1] = y;
    positions[i * 3 + 2] = z;
  }
  const geo = new THREE.BufferGeometry();
  geo.setAttribute('position', new THREE.BufferAttribute(positions, 3));
  const mat = new THREE.PointsMaterial({
    map: createSnowflakeTexture(),
    color: '#f5faff',
    size: 0.58,
    sizeAttenuation: true,
    transparent: true,
    opacity: 0.88,
    depthWrite: false,
  });
  const points = new THREE.Points(geo, mat);
  points.visible = false;
  points.frustumCulled = false;
  return { points, geo, mat, flakes, positions };
}

export function createYaylaEnvironment(scene, renderer = null, baseElevation = 1200, options = {}) {
  const isMobile = Boolean(options?.isMobile);
  let hour = 13.0;
  let clockSpeed = 0;
  let fogMode = 'light';
  let weatherMode = 'off';
  let qualityMode = isMobile ? 'low' : 'ultra';
  let currentNightLevel = 0;
  let snowAmount = 0.0; // 0..1 canlı kar birikimi
  let wetness = 0.0; // 0..1 ıslak yol parlaması
  let elapsedTime = 0;

  // Tüm PBR materyal shader'larının (arazi, yol, çatı, ağaç, çimen) paylaştığı canlı uniform'lar
  const weatherUniforms = {
    uSnow: { value: 0.0 },
    uWet: { value: 0.0 },
    uTime: { value: 0.0 },
    uWind: { value: 0.15 },
    uBaseElev: { value: baseElevation },
  };

  const fogColor = new THREE.Color('#c4dfef');
  scene.background = fogColor.clone();
  scene.fog = new THREE.FogExp2(fogColor, FOG_PRESETS[fogMode].density);

  // 1. Gelişmiş Gökyüzü Kubbesi (Güneş etrafında atmosferik saçılma + sıcak ufuk geçişi)
  const skyGeo = new THREE.SphereGeometry(5200, 28, 16);
  const skyMat = new THREE.ShaderMaterial({
    side: THREE.BackSide,
    depthWrite: false,
    uniforms: {
      topColor: { value: new THREE.Color('#2265be') },
      horizonColor: { value: new THREE.Color('#c4dfef') },
      bottomColor: { value: new THREE.Color('#8fb49a') },
      sunDir: { value: new THREE.Vector3(0.4, 0.7, 0.5).normalize() },
      sunTint: { value: new THREE.Color('#fff5d6') },
      sunGlowStrength: { value: 0.45 },
    },
    vertexShader: `
      varying vec3 vWorldDir;
      void main() {
        vec4 wp = modelMatrix * vec4(position, 1.0);
        vWorldDir = normalize(position);
        gl_Position = projectionMatrix * viewMatrix * wp;
      }
    `,
    fragmentShader: `
      uniform vec3 topColor;
      uniform vec3 horizonColor;
      uniform vec3 bottomColor;
      uniform vec3 sunDir;
      uniform vec3 sunTint;
      uniform float sunGlowStrength;
      varying vec3 vWorldDir;
      void main() {
        vec3 dir = normalize(vWorldDir);
        float h = dir.y;
        vec3 col = h >= 0.0
          ? mix(horizonColor, topColor, pow(clamp(h, 0.0, 1.0), 0.52))
          : mix(horizonColor, bottomColor, clamp(-h * 3.0, 0.0, 1.0));
        // Güneş etrafında atmosferik ışık saçılması (Mie glow)
        float sunCos = max(0.0, dot(dir, normalize(sunDir)));
        col += sunTint * (pow(sunCos, 10.0) * 0.22 + pow(sunCos, 96.0) * 0.48) * sunGlowStrength;
        gl_FragColor = vec4(col, 1.0);
      }
    `,
  });
  const skyDome = new THREE.Mesh(skyGeo, skyMat);
  scene.add(skyDome);

  // 2. PMREMGenerator IBL (Gerçek Gökyüzü & Gün Batımı Yansımaları!)
  const pmremGen = renderer ? new THREE.PMREMGenerator(renderer) : null;
  if (pmremGen) pmremGen.compileEquirectangularShader();
  const iblScene = new THREE.Scene();
  const iblSkyMat = skyMat.clone();
  const iblDome = new THREE.Mesh(new THREE.SphereGeometry(20, 16, 10), iblSkyMat);
  iblScene.add(iblDome);
  let currentEnvRT = null;
  let lastIblKey = '';

  function rebuildIBL(force = false) {
    if (!pmremGen) return;
    if (!QUALITY_PRESETS[qualityMode]?.ibl) {
      scene.environment = null;
      return;
    }
    // Saat / hava durumu anlamlı değiştiğinde IBL ortam haritasını tazele
    const wPres = WEATHER_PRESETS[weatherMode] || WEATHER_PRESETS.off;
    const key = `${Math.round(hour * 2)}_${wPres.rain > 0 ? 1 : 0}_${wPres.snow > 0 ? 1 : 0}`;
    if (!force && key === lastIblKey) return;
    lastIblKey = key;

    iblSkyMat.uniforms.topColor.value.copy(skyMat.uniforms.topColor.value);
    iblSkyMat.uniforms.horizonColor.value.copy(skyMat.uniforms.horizonColor.value);
    iblSkyMat.uniforms.bottomColor.value.copy(skyMat.uniforms.bottomColor.value);
    iblSkyMat.uniforms.sunDir.value.copy(skyMat.uniforms.sunDir.value);
    iblSkyMat.uniforms.sunTint.value.copy(skyMat.uniforms.sunTint.value);
    iblSkyMat.uniforms.sunGlowStrength.value = skyMat.uniforms.sunGlowStrength.value;

    const nextRT = pmremGen.fromScene(iblScene, 0.04);
    scene.environment = nextRT.texture;
    if (currentEnvRT) currentEnvRT.dispose();
    currentEnvRT = nextRT;
  }

  // 3. Güneş & Ay
  const sunGlowMat = new THREE.SpriteMaterial({
    map: createSunGlowTexture('#ffffff', 'rgba(255, 232, 168, 0.45)'),
    color: new THREE.Color('#fffbe6'),
    transparent: true,
    depthWrite: false,
    fog: false,
    blending: THREE.AdditiveBlending,
  });
  const sunSprite = new THREE.Sprite(sunGlowMat);
  sunSprite.scale.set(520, 520, 1);
  scene.add(sunSprite);

  const sunCore = new THREE.Mesh(
    new THREE.SphereGeometry(52, 16, 12),
    new THREE.MeshBasicMaterial({ color: '#fffbe6', fog: false })
  );
  scene.add(sunCore);

  // 4. Yıldızlar
  const starCount = 520;
  const starPos = new Float32Array(starCount * 3);
  for (let i = 0; i < starCount; i++) {
    const theta = ((i * 73.137) % 1) * Math.PI * 2;
    const phi = Math.acos(0.14 + ((i * 41.719) % 0.85));
    const r = 4600;
    starPos[i * 3] = r * Math.sin(phi) * Math.cos(theta);
    starPos[i * 3 + 1] = r * Math.cos(phi);
    starPos[i * 3 + 2] = r * Math.sin(phi) * Math.sin(theta);
  }
  const starGeo = new THREE.BufferGeometry();
  starGeo.setAttribute('position', new THREE.BufferAttribute(starPos, 3));
  const starMat = new THREE.PointsMaterial({
    color: '#e8f1ff',
    size: 18,
    sizeAttenuation: true,
    transparent: true,
    opacity: 0,
    fog: false,
    depthWrite: false,
  });
  const starField = new THREE.Points(starGeo, starMat);
  scene.add(starField);

  // 5. Bulutlar, Kuşlar, Yağmur ve Kar
  const cloudSys = createCloudSystem(isMobile);
  scene.add(cloudSys.group);

  const birdFlock = createBirdFlock(isMobile);
  scene.add(birdFlock.group);

  const rainSys = createRainSystem(isMobile);
  scene.add(rainSys.lines);

  const snowSys = createSnowSystem(isMobile);
  scene.add(snowSys.points);

  // 6. Işıklar & Yumuşak Dinamik Gölge Haritası (mobilde gölgesiz ultra-akıcı başlar!)
  const hemiLight = new THREE.HemisphereLight('#e4f4ff', '#446d3d', 1.0);
  scene.add(hemiLight);

  const sunLight = new THREE.DirectionalLight('#fff6df', 1.9);
  sunLight.position.set(150, 210, 110);
  sunLight.castShadow = !isMobile;
  sunLight.shadow.mapSize.width = isMobile ? 512 : 2048;
  sunLight.shadow.mapSize.height = isMobile ? 512 : 2048;
  sunLight.shadow.camera.near = 20;
  sunLight.shadow.camera.far = 650;
  const shadowExtent = 145;
  sunLight.shadow.camera.left = -shadowExtent;
  sunLight.shadow.camera.right = shadowExtent;
  sunLight.shadow.camera.top = shadowExtent;
  sunLight.shadow.camera.bottom = -shadowExtent;
  sunLight.shadow.bias = -0.00045;
  sunLight.shadow.normalBias = 0.04;
  scene.add(sunLight);
  scene.add(sunLight.target);

  const tmpTop = new THREE.Color();
  const tmpHor = new THREE.Color();
  const tmpFog = new THREE.Color();
  const tmpCloud = new THREE.Color();
  const overcastGrey = new THREE.Color('#6a7b8a');
  const snowSkyGrey = new THREE.Color('#b6c5d4');
  const sunDir = new THREE.Vector3();
  let sunOffset = [150, 210, 110];

  function applyAtmosphere() {
    const h = ((hour % 24) + 24) % 24;
    let k0 = TIME_KEYS[0];
    let k1 = TIME_KEYS[TIME_KEYS.length - 1];
    for (let i = 0; i < TIME_KEYS.length - 1; i++) {
      if (h >= TIME_KEYS[i].h && h <= TIME_KEYS[i + 1].h) {
        k0 = TIME_KEYS[i];
        k1 = TIME_KEYS[i + 1];
        break;
      }
    }
    const span = Math.max(0.001, k1.h - k0.h);
    const t = (h - k0.h) / span;

    lerpHex(k0.top, k1.top, t, tmpTop);
    lerpHex(k0.hor, k1.hor, t, tmpHor);
    lerpHex(k0.fog, k1.fog, t, tmpFog);
    lerpHex(k0.cloudC, k1.cloudC, t, tmpCloud);

    const wPres = WEATHER_PRESETS[weatherMode] || WEATHER_PRESETS.off;
    const rainInt = wPres.rain || 0;
    const snowInt = wPres.snow || 0;
    const precip = Math.max(rainInt, snowInt);

    if (rainInt > 0) {
      tmpTop.lerp(overcastGrey, rainInt * 0.56);
      tmpHor.lerp(overcastGrey, rainInt * 0.45);
      tmpFog.lerp(overcastGrey, rainInt * 0.50);
      tmpCloud.lerp(new THREE.Color('#5a6672'), rainInt * 0.65);
    } else if (snowInt > 0) {
      const wintry = snowSkyGrey.clone().multiplyScalar(1 - currentNightLevel * 0.65);
      tmpTop.lerp(wintry, snowInt * 0.52);
      tmpHor.lerp(wintry, snowInt * 0.58);
      tmpFog.lerp(wintry, snowInt * 0.62);
      tmpCloud.lerp(new THREE.Color('#d2dce6'), snowInt * 0.45);
    }

    // Kar örtüsü varken yerden yansıyan ışık soğuk beyazlaşır (gerçek kış atmosferi!)
    skyMat.uniforms.topColor.value.copy(tmpTop);
    skyMat.uniforms.horizonColor.value.copy(tmpHor);
    skyMat.uniforms.bottomColor.value.copy(tmpFog).multiplyScalar(0.75 + snowAmount * 0.22);

    scene.background.copy(tmpFog);
    scene.fog.color.copy(tmpFog);
    const baseFog = FOG_PRESETS[fogMode]?.density || 0.00042;
    scene.fog.density = baseFog + rainInt * 0.00052 + snowInt * 0.00072;

    lerpHex(k0.hemiS, k1.hemiS, t, hemiLight.color);
    lerpHex(k0.hemiG, k1.hemiG, t, hemiLight.groundColor);
    if (snowAmount > 0.02) {
      hemiLight.groundColor.lerp(new THREE.Color('#c8d8e8'), snowAmount * 0.65);
    }
    const noIblBoost = !QUALITY_PRESETS[qualityMode]?.ibl ? 1.18 : 1.0;
    hemiLight.intensity = (k0.hemiI + (k1.hemiI - k0.hemiI) * t) * (1 - rainInt * 0.16) * noIblBoost;

    lerpHex(k0.sunC, k1.sunC, t, sunLight.color);
    sunLight.intensity = (k0.sunI + (k1.sunI - k0.sunI) * t) * (1 - precip * 0.44);

    currentNightLevel = k0.night + (k1.night - k0.night) * t;
    const isDayArc = h >= 5.6 && h <= 19.8;
    if (isDayArc) {
      const dayFrac = (h - 5.6) / (19.8 - 5.6);
      const elevAng = Math.sin(dayFrac * Math.PI) * 1.12 + 0.14;
      const azim = Math.PI * 0.5 - dayFrac * Math.PI;
      sunOffset = [
        Math.sin(azim) * Math.cos(elevAng) * 280,
        Math.sin(elevAng) * 280,
        Math.cos(azim) * Math.cos(elevAng) * 280,
      ];
      sunCore.material.color.copy(sunLight.color);
      sunGlowMat.color.copy(sunLight.color);
      const lowSun = 1 - Math.sin(dayFrac * Math.PI);
      sunSprite.scale.setScalar((480 + lowSun * 280) * (1 - precip * 0.65));
      sunCore.scale.setScalar(1.0 + lowSun * 0.45);
      skyMat.uniforms.sunGlowStrength.value = (0.55 + lowSun * 0.45) * (1 - precip * 0.72);
    } else {
      sunOffset = [-115, 180, -95];
      sunCore.material.color.set('#e6f0ff');
      sunGlowMat.color.set('#c6dcff');
      sunSprite.scale.setScalar(340 * (1 - precip * 0.65));
      sunCore.scale.setScalar(0.75);
      skyMat.uniforms.sunGlowStrength.value = 0.15 * (1 - precip * 0.7);
    }

    sunDir.set(sunOffset[0], sunOffset[1], sunOffset[2]).normalize();
    skyMat.uniforms.sunDir.value.copy(sunDir);
    skyMat.uniforms.sunTint.value.copy(sunLight.color);

    cloudSys.mat.color.copy(tmpCloud);
    cloudSys.mat.opacity = 0.92 - currentNightLevel * 0.25;

    const starsOp = (k0.stars + (k1.stars - k0.stars) * t) * (1 - precip * 0.85);
    starMat.opacity = starsOp;
    starField.visible = starsOp > 0.02;

    birdFlock.group.visible = currentNightLevel < 0.72 && precip < 0.7;

    rainSys.lines.visible = rainInt > 0.05;
    rainSys.mat.opacity = 0.28 + rainInt * 0.34;

    snowSys.points.visible = snowInt > 0.05;
    snowSys.mat.opacity = 0.65 + snowInt * 0.3;

    weatherUniforms.uWind.value = 0.16 + rainInt * 0.5 + snowInt * 0.75;
    rebuildIBL(false);
  }

  function applyQuality(mode) {
    const q = QUALITY_PRESETS[mode];
    if (!q) return null;
    qualityMode = mode;
    if (renderer) {
      renderer.setPixelRatio(Math.min(window.devicePixelRatio || 1, q.pixelRatio));
      renderer.shadowMap.enabled = q.shadows;
    }
    sunLight.castShadow = q.shadows;
    if (sunLight.shadow.mapSize.width !== q.shadowSize) {
      sunLight.shadow.mapSize.width = q.shadowSize;
      sunLight.shadow.mapSize.height = q.shadowSize;
      if (sunLight.shadow.map) {
        sunLight.shadow.map.dispose();
        sunLight.shadow.map = null;
      }
    }
    sunLight.shadow.camera.left = -q.shadowExtent;
    sunLight.shadow.camera.right = q.shadowExtent;
    sunLight.shadow.camera.top = q.shadowExtent;
    sunLight.shadow.camera.bottom = -q.shadowExtent;
    sunLight.shadow.camera.updateProjectionMatrix();
    rebuildIBL(true);
    return q;
  }

  applyAtmosphere();
  applyQuality(isMobile ? 'low' : 'ultra');

  return {
    skyDome,
    sunLight,
    hemiLight,
    weatherUniforms,
    getHour: () => hour,
    getFormattedTime() {
      const hInt = Math.floor(((hour % 24) + 24) % 24);
      const mInt = Math.floor((hour - Math.floor(hour)) * 60);
      return `${String(hInt).padStart(2, '0')}:${String(mInt).padStart(2, '0')}`;
    },
    getClockSpeed: () => clockSpeed,
    getFogMode: () => fogMode,
    getWeatherMode: () => weatherMode,
    getRainMode: () => weatherMode,
    getQualityMode: () => qualityMode,
    getRainIntensity: () => WEATHER_PRESETS[weatherMode]?.rain || 0,
    getSnowIntensity: () => WEATHER_PRESETS[weatherMode]?.snow || 0,
    getSnowAmount: () => snowAmount,
    getWetness: () => wetness,
    getNightLevel: () => currentNightLevel,
    isNight: () => currentNightLevel > 0.68,
    getTimeMode() {
      if (hour >= 18.0 && hour <= 20.1) return 'sunset';
      if (hour > 20.1 || hour < 5.8) return 'night';
      return 'day';
    },
    setHour(h) {
      hour = ((Number(h) % 24) + 24) % 24;
      applyAtmosphere();
    },
    setClockSpeed(speed) {
      clockSpeed = Number(speed) || 0;
    },
    setTimeMode(mode) {
      if (mode === 'day') hour = 13.0;
      else if (mode === 'sunset') hour = 19.1;
      else if (mode === 'night') hour = 23.0;
      applyAtmosphere();
      return {
        label: mode === 'day' ? 'Gündüz (13:00)' : mode === 'sunset' ? 'Gün Batımı (19:06)' : 'Gece (23:00)',
      };
    },
    setFogMode(mode) {
      if (!FOG_PRESETS[mode]) return null;
      fogMode = mode;
      applyAtmosphere();
      return FOG_PRESETS[mode];
    },
    setWeatherMode(mode) {
      // Eski 'light' / 'heavy' isimlerini de otomatik destekle
      const mapped = mode === 'light' ? 'rain_light' : mode === 'heavy' ? 'rain_heavy' : mode;
      if (!WEATHER_PRESETS[mapped]) return null;
      weatherMode = mapped;
      applyAtmosphere();
      return WEATHER_PRESETS[mapped];
    },
    setRainMode(mode) {
      return this.setWeatherMode(mode);
    },
    setSnowAmount(val) {
      snowAmount = Math.max(0, Math.min(1, Number(val) || 0));
      weatherUniforms.uSnow.value = snowAmount;
      applyAtmosphere();
    },
    setQualityMode(mode) {
      return applyQuality(mode);
    },
    updateFocus(targetPos, dt = 0.016) {
      elapsedTime += dt;
      weatherUniforms.uTime.value = elapsedTime;

      // 24 saat otomatik zaman akışı
      if (clockSpeed > 0) {
        const hoursPerSec = clockSpeed === 1 ? 1 / 45 : 1 / 8;
        hour = (hour + hoursPerSec * dt) % 24;
        applyAtmosphere();
      }

      // Canlı Kar Birikimi & Islak Yol Parlaması
      const wPres = WEATHER_PRESETS[weatherMode] || WEATHER_PRESETS.off;
      const rainInt = wPres.rain || 0;
      const snowInt = wPres.snow || 0;

      if (snowInt > 0) {
        // Kar yağdıkça dağlar, çatılar, çamlar ve yollar zamanla beyaza bürünür!
        const rate = snowInt > 0.7 ? 0.042 : 0.018;
        snowAmount = Math.min(1.0, snowAmount + rate * dt);
        wetness = Math.max(0.0, wetness - 0.06 * dt);
      } else if (rainInt > 0) {
        wetness = Math.min(1.0, wetness + (0.14 + rainInt * 0.22) * dt);
        // Yağmur karı hızla eritir
        if (snowAmount > 0) snowAmount = Math.max(0.0, snowAmount - 0.04 * dt);
      } else {
        wetness = Math.max(0.0, wetness - 0.05 * dt);
        // Güneş çıkınca kar çok yavaşça erir (istersen sürgüyle sabit kalması için çok yumuşak hız)
        if (snowAmount > 0 && currentNightLevel < 0.5) {
          snowAmount = Math.max(0.0, snowAmount - 0.004 * dt);
        }
      }
      weatherUniforms.uSnow.value = snowAmount;
      weatherUniforms.uWet.value = wetness;

      skyDome.position.set(targetPos.x, targetPos.y, targetPos.z);
      starField.position.set(targetPos.x, targetPos.y, targetPos.z);

      sunDir.set(sunOffset[0], sunOffset[1], sunOffset[2]).normalize();
      const skyDist = 3600;
      sunCore.position.set(
        targetPos.x + sunDir.x * skyDist,
        targetPos.y + sunDir.y * skyDist,
        targetPos.z + sunDir.z * skyDist
      );
      sunSprite.position.copy(sunCore.position);

      // Gölge titremesini önlemek için gölge kamerasını 1m adımla hizala
      const snapX = Math.round(targetPos.x);
      const snapY = Math.round(targetPos.y);
      const snapZ = Math.round(targetPos.z);
      sunLight.position.set(snapX + sunOffset[0], snapY + sunOffset[1], snapZ + sunOffset[2]);
      sunLight.target.position.set(snapX, snapY, snapZ);
      sunLight.target.updateMatrixWorld();

      // Bulutlar
      cloudSys.group.position.set(targetPos.x, targetPos.y, targetPos.z);
      const windMult = 1 + Math.max(rainInt, snowInt) * 1.4;
      for (let i = 0; i < cloudSys.clouds.length; i++) {
        const cl = cloudSys.clouds[i];
        cl.ox += cl.speed * windMult * dt;
        if (cl.ox > 1800) cl.ox = -1800;
        cl.mesh.position.x = cl.ox;
      }

      // Kuşlar
      if (birdFlock.group.visible) {
        birdFlock.group.position.set(targetPos.x, targetPos.y, targetPos.z);
        for (let i = 0; i < birdFlock.birds.length; i++) {
          const b = birdFlock.birds[i];
          b.angle += b.angSpeed * dt;
          b.flapPhase += b.flapSpeed * dt;
          const bx = b.centerOx + Math.cos(b.angle) * b.radius;
          const bz = b.centerOz + Math.sin(b.angle) * b.radius;
          const by = b.height + Math.sin(b.flapPhase * 0.25) * 3.5;
          b.mesh.position.set(bx, by, bz);
          const tx = -Math.sin(b.angle) * b.angSpeed;
          const tz = Math.cos(b.angle) * b.angSpeed;
          b.mesh.rotation.y = Math.atan2(tx, tz);
          const flap = Math.sin(b.flapPhase) * 0.45;
          b.leftPivot.rotation.z = flap;
          b.rightPivot.rotation.z = -flap;
        }
      }

      // 3D Karadeniz Yağmuru
      if (rainInt > 0.05) {
        rainSys.lines.position.set(targetPos.x, targetPos.y, targetPos.z);
        const pos = rainSys.positions;
        const activeDrops = Math.floor(rainSys.drops.length * (0.45 + rainInt * 0.55));
        for (let i = 0; i < rainSys.drops.length; i++) {
          const d = rainSys.drops[i];
          const idx = i * 6;
          if (i >= activeDrops) {
            pos[idx + 1] = -999;
            pos[idx + 4] = -999;
            continue;
          }
          d.y -= d.speed * dt;
          d.x += 2.8 * dt;
          if (d.y < -4) {
            d.y = 36 + Math.random() * 10;
            d.x = (Math.random() - 0.5) * 90;
            d.z = (Math.random() - 0.5) * 90;
          }
          pos[idx] = d.x;
          pos[idx + 1] = d.y;
          pos[idx + 2] = d.z;
          pos[idx + 3] = d.x - 0.22;
          pos[idx + 4] = d.y + 1.45;
          pos[idx + 5] = d.z;
        }
        rainSys.geo.attributes.position.needsUpdate = true;
      }

      // 3D Süzülen Karadeniz Kar Yağışı
      if (snowInt > 0.05) {
        snowSys.points.position.set(targetPos.x, targetPos.y, targetPos.z);
        const pos = snowSys.positions;
        const activeFlakes = Math.floor(snowSys.flakes.length * (0.45 + snowInt * 0.55));
        const windX = 2.2 + snowInt * 3.8;
        for (let i = 0; i < snowSys.flakes.length; i++) {
          const f = snowSys.flakes[i];
          const idx = i * 3;
          if (i >= activeFlakes) {
            pos[idx + 1] = -999;
            continue;
          }
          f.y -= f.speed * (0.8 + snowInt * 0.5) * dt;
          f.x += (windX + Math.sin(elapsedTime * 1.4 + f.phase) * f.drift) * dt;
          f.z += Math.cos(elapsedTime * 1.1 + f.phase) * f.drift * 0.8 * dt;
          if (f.y < -4) {
            f.y = 34 + Math.random() * 10;
            f.x = (Math.random() - 0.5) * 95;
            f.z = (Math.random() - 0.5) * 95;
          }
          if (f.x > 48) f.x -= 96;
          if (f.z > 48) f.z -= 96;
          if (f.z < -48) f.z += 96;
          pos[idx] = f.x;
          pos[idx + 1] = f.y;
          pos[idx + 2] = f.z;
        }
        snowSys.geo.attributes.position.needsUpdate = true;
      }
    },
  };
}
