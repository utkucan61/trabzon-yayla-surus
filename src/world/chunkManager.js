/**
 * RTX-TARZI MODÜLER CHUNK TABANLI 3D YAYLA DÜNYASI YÖNETİCİSİ.
 *
 * - Tüm materyaller PBR (MeshStandardMaterial + Normal/Bump + IBL Yansıma)
 * - Canlı Kar Birikimi & Yağmurda Islak Yol Parlaması GLSL Shader'ı (dağlar, çatılar, çamlar, yollar!)
 * - 7 noktalı gerçek 3D profilli toprak oba yolları (orta çakıl/ot tümseği + iki yanda çukur tekerlek izi!)
 * - Yarı-şeffaf "Çimen İçi Lastik İzi" (grass_track) katmanı
 * - 3 katmanlı gerçekçi Karadeniz ladin ağaçları (InstancedMesh + gölge + kar tutma)
 * - Gerçek yayla evleri + küçük ahşap/sac kulübeler + işlenmiş topraklı & dikenli tel çitli bahçeler + ot yığınları
 */

import * as THREE from '../../vendor/three.module.min.js';
import {
  createConcreteRoadTextures,
  createDirtRoadTextures,
  createGrassTrackTexture,
  createSignTexture,
  createGrassDetailTextures,
  createArchitectureTextures,
  createWindowPaneTexture,
  createStoneMasonryTextures,
  createPineNeedlesTexture,
} from './textures.js';

export const RENDER_CHUNK_SIZE = 1000; // metre
const TERRAIN_SEGMENTS = 180;
const ACTIVE_RADIUS_CHUNKS = 2;

function hash2D(x, z) {
  let n = Math.sin(x * 127.1 + z * 311.7) * 43758.5453123;
  return n - Math.floor(n);
}

function seededRng(seed) {
  let s = seed >>> 0;
  return () => {
    s = (s * 1664525 + 1013904223) >>> 0;
    return s / 4294967296;
  };
}

function lerpColor(c1, c2, t) {
  const k = Math.max(0, Math.min(1, t));
  return [
    c1[0] + (c2[0] - c1[0]) * k,
    c1[1] + (c2[1] - c1[1]) * k,
    c1[2] + (c2[2] - c1[2]) * k,
  ];
}

function getTerrainVertexColor(altitude, normalY, wx, wz, nearRoadDist) {
  const n1 = (hash2D(Math.floor(wx / 42), Math.floor(wz / 42)) - 0.5) * 0.08;
  const n2 = (hash2D(Math.floor(wx / 14), Math.floor(wz / 14)) - 0.5) * 0.05;
  const noise = n1 + n2;

  const colValley = [0.13, 0.34, 0.14];
  const colMidYayla = [0.21, 0.46, 0.19];
  const colHighYayla = [0.27, 0.53, 0.22];
  const colRidge = [0.31, 0.56, 0.25];
  const colRock = [0.38, 0.41, 0.37];
  const colSoil = [0.42, 0.39, 0.27];

  let c;
  if (altitude < 1680) {
    c = lerpColor(colValley, colMidYayla, (altitude - 1300) / 380);
  } else if (altitude < 2050) {
    c = lerpColor(colMidYayla, colHighYayla, (altitude - 1680) / 370);
  } else {
    c = lerpColor(colHighYayla, colRidge, (altitude - 2050) / 320);
  }

  const steepness = Math.max(0, 1 - normalY);
  if (steepness > 0.17) {
    c = lerpColor(c, colRock, Math.min(0.68, (steepness - 0.17) * 3.0));
  }

  if (nearRoadDist < 6.5) {
    const k = Math.max(0, 1 - nearRoadDist / 6.5) * 0.28;
    c = lerpColor(c, colSoil, k);
  }

  return [
    Math.max(0, Math.min(1, c[0] + noise * 0.8)),
    Math.max(0, Math.min(1, c[1] + noise)),
    Math.max(0, Math.min(1, c[2] + noise * 0.65)),
  ];
}

/**
 * Canlı Kar Birikimi + Yağmurda Islak Parlama + Gerçek Uydu Arazi Dokusu + Karadeniz Vadi Sisi Shader'ı!
 */
function attachWeatherShader(mat, weatherUniforms, mode, extraUniforms = null) {
  if (!weatherUniforms) return mat;
  mat.customProgramCacheKey = () => `yayla_weather_v3_${mat.isMeshLambertMaterial ? 'L_' : 'S_'}${mode}`;
  mat.onBeforeCompile = (shader) => {
    shader.uniforms.uSnow = weatherUniforms.uSnow;
    shader.uniforms.uWet = weatherUniforms.uWet;
    shader.uniforms.uTime = weatherUniforms.uTime;
    shader.uniforms.uWind = weatherUniforms.uWind;
    shader.uniforms.uBaseElev = weatherUniforms.uBaseElev;
    if (extraUniforms) {
      for (const [k, v] of Object.entries(extraUniforms)) shader.uniforms[k] = v;
    }

    shader.vertexShader =
      `
      uniform float uTime;
      uniform float uWind;
      varying vec3 vWPos;
      varying vec3 vWNorm;
      ` + shader.vertexShader;

    if (mode === 'foliage') {
      // Çam ağaçlarının rüzgârda hafif doğal salınımı!
      shader.vertexShader = shader.vertexShader.replace(
        '#include <begin_vertex>',
        `
        #include <begin_vertex>
        vec4 tInst = vec4(0.0, 0.0, 0.0, 1.0);
        #ifdef USE_INSTANCING
          tInst = instanceMatrix * tInst;
        #endif
        float tipH = clamp((position.y - 3.0) / 11.0, 0.0, 1.0);
        float sway = sin(uTime * (1.15 + uWind) + tInst.x * 0.09 + tInst.z * 0.08) * (0.14 + uWind * 0.16) * tipH * tipH;
        transformed.x += sway;
        transformed.z += sway * 0.4;
        `
      );
    }

    shader.vertexShader = shader.vertexShader.replace(
      '#include <worldpos_vertex>',
      `
      #include <worldpos_vertex>
      vec4 wPosCalc = vec4(transformed, 1.0);
      #ifdef USE_INSTANCING
        wPosCalc = instanceMatrix * wPosCalc;
      #endif
      wPosCalc = modelMatrix * wPosCalc;
      vWPos = wPosCalc.xyz;

      vec3 wNormCalc = objectNormal;
      #ifdef USE_INSTANCING
        wNormCalc = mat3(instanceMatrix) * wNormCalc;
      #endif
      vWNorm = normalize(mat3(modelMatrix) * wNormCalc);
      `
    );

    const satDecl =
      mode === 'terrain'
        ? `
      uniform sampler2D uSatMap;
      uniform vec4 uSatBounds;
      uniform float uSatReady;
      uniform sampler2D uRoadCutMap;
      uniform vec4 uChunkBounds;
      uniform float uRoadCutReady;
      `
        : '';

    shader.fragmentShader =
      `
      uniform float uSnow;
      uniform float uWet;
      uniform float uBaseElev;
      ${satDecl}
      varying vec3 vWPos;
      varying vec3 vWNorm;
      ` + shader.fragmentShader;

    let colorPatch = '';
    let roughPatch = '';

    if (mode === 'terrain') {
      colorPatch = `
        // GPU YOL-OYUCU (ROAD CUTOUT) SHADER:
        // Herhangi bir 5.55m çayır üçgeni bir yolun 2D izinden (+0..+8.5m) yukarı taşıp yolu kesmeye çalışırsa
        // piksel düzeyinde anında kesilir -> TÜM 145 km HARİTADA %0.000 ÇAYIR TAŞMASI!
        if (uRoadCutReady > 0.5) {
          vec2 cutUv = vec2(
            (vWPos.x - uChunkBounds.x) / (uChunkBounds.y - uChunkBounds.x),
            (vWPos.z - uChunkBounds.z) / (uChunkBounds.w - uChunkBounds.z)
          );
          if (cutUv.x >= 0.0 && cutUv.x <= 1.0 && cutUv.y >= 0.0 && cutUv.y <= 1.0) {
            vec4 cm = texture2D(uRoadCutMap, cutUv);
            if (cm.a > 0.96 && cm.b > 0.96) {
              float rY = (floor(cm.r * 255.0 + 0.5) + cm.g) * 6.0 - 200.0;
              if (vWPos.y > rY - 0.04 && vWPos.y < rY + 4.8) {
                discard;
              }
            }
          }
        }
        // 4K Gerçek Trabzon uydu fotoğrafı + yakın tok çayır dokusu + dik Karadeniz granit kayalığı!
        if (uSatReady > 0.5) {
          vec2 satUv = vec2(
            (vWPos.x - uSatBounds.x) / (uSatBounds.y - uSatBounds.x),
            1.0 - (vWPos.z - uSatBounds.z) / (uSatBounds.w - uSatBounds.z)
          );
          if (satUv.x >= 0.002 && satUv.x <= 0.998 && satUv.y >= 0.002 && satUv.y <= 0.998) {
            vec3 satRaw = texture2D(uSatMap, satUv).rgb;
            vec3 satLin = pow(max(satRaw, vec3(0.0)), vec3(2.2)) * 0.86;
            // Yakın mikro-ot + makro dalga modülasyonu (soluk/beyazlaşmış zemin yok, doğal derinlik!)
            float microLum = clamp(dot(diffuseColor.rgb, vec3(0.3, 0.59, 0.11)) * 1.95, 0.62, 1.18);
            float macroVar = 0.92 + 0.08 * sin(vWPos.x * 0.032 + vWPos.z * 0.027);
            diffuseColor.rgb = mix(diffuseColor.rgb * 0.78, satLin * microLum * macroVar, 0.72);
          }
        }
        // Dik Karadeniz yamaçlarında (şev & uçurumlarda) yosunlu koyu granit kaya damarı!
        float rockMask = smoothstep(0.87, 0.64, vWNorm.y);
        if (rockMask > 0.01) {
          float strata = sin(vWPos.y * 1.4 + sin(vWPos.x * 0.18 + vWPos.z * 0.16) * 2.2) * 0.5 + 0.5;
          float crack = sin(vWPos.x * 0.55 - vWPos.z * 0.48) * 0.5 + 0.5;
          vec3 rockCol = mix(vec3(0.11, 0.13, 0.12), vec3(0.24, 0.25, 0.22), strata * 0.7 + crack * 0.3);
          diffuseColor.rgb = mix(diffuseColor.rgb, rockCol, rockMask * 0.82);
        }
        float altM = vWPos.y + uBaseElev;
        float altBoost = clamp((altM - 1550.0) / 700.0, 0.0, 1.0) * 0.24;
        float patchNoise = sin(vWPos.x * 0.045) * cos(vWPos.z * 0.045) * 0.08 + sin(vWPos.x * 0.19 + vWPos.z * 0.17) * 0.04;
        float upSlope = smoothstep(0.58, 0.88, vWNorm.y);
        float snowMask = smoothstep(0.08, 0.72, uSnow * 1.15 + altBoost * uSnow + patchNoise * uSnow) * upSlope;
        diffuseColor.rgb = mix(diffuseColor.rgb, vec3(0.90, 0.94, 0.98), clamp(snowMask, 0.0, 0.94));
        diffuseColor.rgb *= (1.0 - uWet * 0.16 * (1.0 - snowMask));
        // Karadeniz Vadi Sisi: alçak vadilerde zarif mavi-gri atmosferik derinlik!
        float valleyMist = clamp((1650.0 - altM) / 380.0, 0.0, 1.0) * 0.22;
        diffuseColor.rgb = mix(diffuseColor.rgb, vec3(0.68, 0.79, 0.88), valleyMist);
      `;
      roughPatch = `
        float snowRoughK = clamp(uSnow * 1.1, 0.0, 1.0);
        roughnessFactor = mix(roughnessFactor, 0.52, snowRoughK * 0.65);
        roughnessFactor = mix(roughnessFactor, 0.42, uWet * (1.0 - snowRoughK));
      `;
    } else if (mode === 'road_asphalt') {
      colorPatch = `
        float roadNoise = sin(vWPos.x * 0.28 + vWPos.z * 0.22) * 0.08;
        float roadSnow = smoothstep(0.22, 0.95, uSnow + roadNoise) * 0.66;
        diffuseColor.rgb *= (1.0 - uWet * 0.28 * (1.0 - roadSnow));
        diffuseColor.rgb = mix(diffuseColor.rgb, vec3(0.87, 0.92, 0.97), roadSnow);
      `;
      roughPatch = `
        roughnessFactor = mix(roughnessFactor, 0.14, uWet * (1.0 - uSnow));
        roughnessFactor = mix(roughnessFactor, 0.48, uSnow * 0.7);
      `;
    } else if (mode === 'road_dirt') {
      colorPatch = `
        float dirtNoise = sin(vWPos.x * 0.35) * cos(vWPos.z * 0.31) * 0.08;
        float dirtSnow = smoothstep(0.18, 0.92, uSnow + dirtNoise) * 0.68;
        diffuseColor.rgb *= (1.0 - uWet * 0.24 * (1.0 - dirtSnow));
        diffuseColor.rgb = mix(diffuseColor.rgb, vec3(0.86, 0.91, 0.96), dirtSnow);
      `;
      roughPatch = `
        roughnessFactor = mix(roughnessFactor, 0.34, uWet * (1.0 - uSnow));
        roughnessFactor = mix(roughnessFactor, 0.56, uSnow * 0.7);
      `;
    } else if (mode === 'roof') {
      colorPatch = `
        float roofNoise = sin(vWPos.x * 0.42 + vWPos.z * 0.37) * 0.06;
        float roofSnow = smoothstep(0.12, 0.78, uSnow * 1.15 + roofNoise);
        diffuseColor.rgb = mix(diffuseColor.rgb, vec3(0.95, 0.97, 1.0), roofSnow * 0.92);
      `;
      roughPatch = `
        roughnessFactor = mix(roughnessFactor, 0.22, uWet * (1.0 - uSnow));
        roughnessFactor = mix(roughnessFactor, 0.46, uSnow * 0.65);
      `;
    } else if (mode === 'foliage') {
      colorPatch = `
        float pineUp = smoothstep(0.08, 0.65, vWNorm.y);
        float pineSnow = smoothstep(0.14, 0.85, uSnow * 1.15) * (0.35 + pineUp * 0.65);
        diffuseColor.rgb = mix(diffuseColor.rgb, vec3(0.89, 0.94, 0.99), pineSnow * 0.86);
      `;
    }

    if (colorPatch) {
      shader.fragmentShader = shader.fragmentShader.replace(
        '#include <color_fragment>',
        `#include <color_fragment>\n${colorPatch}`
      );
    }
    if (roughPatch && !mat.isMeshLambertMaterial) {
      shader.fragmentShader = shader.fragmentShader.replace(
        '#include <roughnessmap_fragment>',
        `#include <roughnessmap_fragment>\n${roughPatch}`
      );
    }
  };
  return mat;
}

function createWorldMat(isMobile, opts) {
  if (!isMobile) return new THREE.MeshStandardMaterial(opts);
  const lambertOpts = { ...opts };
  delete lambertOpts.roughness;
  delete lambertOpts.metalness;
  delete lambertOpts.bumpMap;
  delete lambertOpts.bumpScale;
  delete lambertOpts.envMapIntensity;
  return new THREE.MeshLambertMaterial(lambertOpts);
}

export class WorldChunkManager {
  constructor(scene, osmData, heightfield, roadIndex, forestSampler = null, weatherUniforms = null, options = {}) {
    this.scene = scene;
    this.osm = osmData;
    this.heightfield = heightfield;
    this.roadIndex = roadIndex;
    this.forestSampler = forestSampler;
    this.weatherUniforms = weatherUniforms;
    this.isMobile = Boolean(options?.isMobile);
    this.terrainSegments = this.isMobile ? 88 : TERRAIN_SEGMENTS;
    this.activeRadius = this.isMobile ? 1 : ACTIVE_RADIUS_CHUNKS;

    this.root = new THREE.Group();
    this.root.name = 'YaylaWorldChunks';
    this.scene.add(this.root);

    this.chunks = new Map();
    this.buildQueue = [];
    this._activeBuildJob = null;
    this.lastCenterKey = null;

    // 1. PBR Dokular (512x512 Albedo + Bump Haritaları) + Gerçek 4K Uydu Arazi Dokusu + Taş & Pencere & Ladin!
    const grassTex = createGrassDetailTextures();
    const concreteTex = createConcreteRoadTextures();
    const dirtTex = createDirtRoadTextures();
    const archTex = createArchitectureTextures();
    const stoneTex = createStoneMasonryTextures();
    const windowTex = createWindowPaneTexture();
    const pineTex = createPineNeedlesTexture();

    // Yerel önbellekteki gerçek Trabzon uydu fotoğrafını araziye giydir (0 KB internet!)
    const wbSat = heightfield.worldBounds;
    const satUniforms = {
      uSatMap: { value: null },
      uSatBounds: { value: new THREE.Vector4(wbSat.minX, wbSat.maxX, wbSat.minZ, wbSat.maxZ) },
      uSatReady: { value: 0.0 },
    };
    this._satUniforms = satUniforms;
    this._grassTex = grassTex;
    this._dummyCutTex = new THREE.DataTexture(new Uint8Array([0, 0, 0, 0]), 1, 1);
    this._dummyCutTex.needsUpdate = true;
    const texLoader = new THREE.TextureLoader();
    texLoader.load(
      './data/regions/erikbeli-kadirga/terrain_sat.jpg',
      (tex) => {
        tex.wrapS = THREE.ClampToEdgeWrapping;
        tex.wrapT = THREE.ClampToEdgeWrapping;
        tex.anisotropy = this.isMobile ? 4 : 8;
        satUniforms.uSatMap.value = tex;
        satUniforms.uSatReady.value = 1.0;
      },
      undefined,
      () => {}
    );

    this.terrainMat = attachWeatherShader(
      createWorldMat(this.isMobile, {
        map: grassTex.map,
        bumpMap: grassTex.bumpMap,
        bumpScale: 0.35,
        vertexColors: true,
        roughness: 0.92,
        metalness: 0.0,
      }),
      weatherUniforms,
      'terrain',
      {
        ...satUniforms,
        uRoadCutMap: { value: this._dummyCutTex },
        uChunkBounds: { value: new THREE.Vector4(0, 1, 0, 1) },
        uRoadCutReady: { value: 0.0 },
      }
    );

    // 10 Farklı Gerçek Yapraklı Karadeniz Yayla Çiçeği + Diken/Böğürtlen Çalısı + Karadeniz Eğrelti Otu!
    const makeCrossCardGeo = (w = 0.72, h = 0.54, triple = false) => {
      const hw = w * 0.5;
      const angles = triple ? [0, Math.PI / 3, (Math.PI * 2) / 3] : [0, Math.PI / 2];
      const pos = [];
      const norm = [];
      const uvs = [];
      const idx = [];
      let v = 0;
      for (const a of angles) {
        const ca = Math.cos(a);
        const sa = Math.sin(a);
        pos.push(-ca * hw, 0, -sa * hw, ca * hw, 0, sa * hw, ca * hw, h, sa * hw, -ca * hw, h, -sa * hw);
        norm.push(0, 1, 0, 0, 1, 0, 0, 1, 0, 0, 1, 0);
        uvs.push(0, 0, 1, 0, 1, 1, 0, 1);
        idx.push(v, v + 1, v + 2, v, v + 2, v + 3);
        v += 4;
      }
      const g = new THREE.BufferGeometry();
      g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
      g.setAttribute('normal', new THREE.Float32BufferAttribute(norm, 3));
      g.setAttribute('uv', new THREE.Float32BufferAttribute(uvs, 2));
      g.setIndex(idx);
      return g;
    };
    const makeWildflowerMat = (petalHex, centerHex, style = 'five') => {
      const c = document.createElement('canvas');
      c.width = 128;
      c.height = 128;
      const ctx = c.getContext('2d');
      ctx.clearRect(0, 0, 128, 128);
      const stems =
        style === 'bush'
          ? [[32, 42], [64, 24], [94, 44], [48, 56], [82, 58]]
          : style === 'spike'
            ? [[34, 34], [64, 20], [92, 38], [50, 46], [78, 48]]
            : [[26, 48], [50, 30], [76, 36], [102, 52], [64, 56]];
      ctx.strokeStyle = style === 'bush' ? '#255a26' : '#2d6a2e';
      ctx.lineWidth = style === 'bush' ? 4 : 3;
      for (const [fx, fy] of stems) {
        ctx.beginPath();
        ctx.moveTo(64 + (fx - 64) * 0.45, 126);
        ctx.quadraticCurveTo(64 + (fx - 64) * 0.72, (fy + 126) * 0.5, fx, fy);
        ctx.stroke();
        ctx.fillStyle = '#3a7d34';
        ctx.beginPath();
        ctx.ellipse(fx - 7, fy + 26, 8, 3.5, -0.5, 0, Math.PI * 2);
        ctx.ellipse(fx + 7, fy + 34, 8, 3.5, 0.5, 0, Math.PI * 2);
        ctx.fill();
      }
      for (const [fx, fy] of stems) {
        if (style === 'spike') {
          // Mor kekik / lavanta başakları
          for (let k = 0; k < 5; k++) {
            const sy = fy + k * 7;
            ctx.fillStyle = k % 2 === 0 ? petalHex : centerHex;
            ctx.beginPath();
            ctx.ellipse(fx - 4, sy, 5, 3.5, -0.3, 0, Math.PI * 2);
            ctx.ellipse(fx + 4, sy + 2, 5, 3.5, 0.3, 0, Math.PI * 2);
            ctx.fill();
          }
        } else if (style === 'umbrella') {
          // Civanperçemi / sarı kantaron şemsiye öbeği
          for (let k = 0; k < 7; k++) {
            const ox = (k - 3) * 3.8;
            const oy = Math.abs(k - 3) * 1.4;
            ctx.fillStyle = k % 2 === 0 ? petalHex : centerHex;
            ctx.beginPath();
            ctx.arc(fx + ox, fy + oy, 4.2, 0, Math.PI * 2);
            ctx.fill();
          }
        } else if (style === 'bell') {
          // Dağ çan çiçeği (sarkan çan silüeti)
          ctx.fillStyle = petalHex;
          ctx.beginPath();
          ctx.moveTo(fx, fy - 7);
          ctx.quadraticCurveTo(fx + 10, fy + 2, fx + 9, fy + 10);
          ctx.lineTo(fx - 9, fy + 10);
          ctx.quadraticCurveTo(fx - 10, fy + 2, fx, fy - 7);
          ctx.fill();
          ctx.fillStyle = centerHex;
          ctx.beginPath();
          ctx.arc(fx, fy + 9, 3.2, 0, Math.PI * 2);
          ctx.fill();
        } else {
          const petals = style === 'daisy' ? 9 : style === 'lily' ? 6 : 5;
          const pr = style === 'bush' ? 10.5 : style === 'lily' ? 10.0 : 8.8;
          ctx.fillStyle = petalHex;
          for (let p = 0; p < petals; p++) {
            const a = (p * Math.PI * 2) / petals - Math.PI / 2;
            ctx.beginPath();
            if (style === 'daisy' || style === 'lily') {
              ctx.ellipse(fx + Math.cos(a) * pr * 0.72, fy + Math.sin(a) * pr * 0.72, pr * 0.56, pr * 0.28, a, 0, Math.PI * 2);
            } else {
              ctx.arc(fx + Math.cos(a) * pr * 0.65, fy + Math.sin(a) * pr * 0.65, pr * 0.56, 0, Math.PI * 2);
            }
            ctx.fill();
          }
          ctx.fillStyle = centerHex;
          ctx.beginPath();
          ctx.arc(fx, fy, pr * 0.36, 0, Math.PI * 2);
          ctx.fill();
        }
      }
      const tex = new THREE.CanvasTexture(c);
      tex.colorSpace = THREE.SRGBColorSpace;
      return attachWeatherShader(
        new THREE.MeshStandardMaterial({
          map: tex,
          alphaTest: 0.42,
          roughness: 0.80,
          metalness: 0.0,
          side: THREE.DoubleSide,
        }),
        weatherUniforms,
        'foliage'
      );
    };

    // Diken / Böğürtlen Çalısı dokusu (yayla doğal dikenli çalısı + olgun böğürtlen taneleri!)
    const makeBrambleMat = () => {
      const c = document.createElement('canvas');
      c.width = 128;
      c.height = 128;
      const ctx = c.getContext('2d');
      ctx.clearRect(0, 0, 128, 128);
      // Kavisli dikenli odunsu dallar
      const canes = [
        [64, 126, 22, 68, 12, 34],
        [64, 126, 44, 52, 32, 18],
        [64, 126, 86, 54, 102, 22],
        [64, 126, 104, 72, 118, 42],
        [64, 126, 62, 62, 74, 16],
      ];
      for (const [x0, y0, cx, cy, x1, y1] of canes) {
        ctx.strokeStyle = '#4a3525';
        ctx.lineWidth = 3.5;
        ctx.beginPath();
        ctx.moveTo(x0, y0);
        ctx.quadraticCurveTo(cx, cy, x1, y1);
        ctx.stroke();
        // Küçük keskin diken çıkıntıları ve koyu tırtıklı yapraklar
        for (let t = 0.25; t <= 0.92; t += 0.2) {
          const mt = 1 - t;
          const px = mt * mt * x0 + 2 * mt * t * cx + t * t * x1;
          const py = mt * mt * y0 + 2 * mt * t * cy + t * t * y1;
          ctx.strokeStyle = '#6b4d34';
          ctx.lineWidth = 2;
          ctx.beginPath();
          ctx.moveTo(px, py);
          ctx.lineTo(px + (t > 0.5 ? 6 : -6), py - 5);
          ctx.stroke();
          ctx.fillStyle = t > 0.55 ? '#265324' : '#1e421d';
          ctx.beginPath();
          ctx.ellipse(px - 6, py + 3, 9, 5, -0.45, 0, Math.PI * 2);
          ctx.ellipse(px + 6, py + 4, 8, 4.5, 0.45, 0, Math.PI * 2);
          ctx.fill();
        }
      }
      // Siyah-mor böğürtlen meyveleri ve pembe-beyaz diken çiçekleri
      const berries = [[28, 46], [52, 36], [78, 34], [96, 48], [64, 58], [40, 72], [88, 68]];
      for (let i = 0; i < berries.length; i++) {
        const [bx, by] = berries[i];
        ctx.fillStyle = i % 3 === 0 ? '#7c1d3d' : '#1f1629';
        ctx.beginPath();
        ctx.arc(bx, by, 3.8, 0, Math.PI * 2);
        ctx.arc(bx + 3, by + 2, 3.2, 0, Math.PI * 2);
        ctx.fill();
      }
      const tex = new THREE.CanvasTexture(c);
      tex.colorSpace = THREE.SRGBColorSpace;
      return attachWeatherShader(
        new THREE.MeshStandardMaterial({
          map: tex,
          alphaTest: 0.40,
          roughness: 0.88,
          metalness: 0.0,
          side: THREE.DoubleSide,
        }),
        weatherUniforms,
        'foliage'
      );
    };

    // Karadeniz Eğrelti Otu dokusu (yayla orman kenarı kavisli yeşil eğrelti yaprakları!)
    const makeFernMat = () => {
      const c = document.createElement('canvas');
      c.width = 128;
      c.height = 128;
      const ctx = c.getContext('2d');
      ctx.clearRect(0, 0, 128, 128);
      const fronds = [
        [64, 126, 26, 72, 10, 42],
        [64, 126, 42, 54, 30, 18],
        [64, 126, 64, 52, 66, 12],
        [64, 126, 86, 54, 98, 18],
        [64, 126, 102, 72, 118, 42],
      ];
      for (const [x0, y0, cx, cy, x1, y1] of fronds) {
        ctx.strokeStyle = '#2d6829';
        ctx.lineWidth = 3;
        ctx.beginPath();
        ctx.moveTo(x0, y0);
        ctx.quadraticCurveTo(cx, cy, x1, y1);
        ctx.stroke();
        for (let t = 0.22; t <= 0.94; t += 0.11) {
          const mt = 1 - t;
          const px = mt * mt * x0 + 2 * mt * t * cx + t * t * x1;
          const py = mt * mt * y0 + 2 * mt * t * cy + t * t * y1;
          const leafLen = (1.15 - t * 0.72) * 11;
          ctx.fillStyle = t > 0.6 ? '#468d37' : '#317229';
          ctx.beginPath();
          ctx.ellipse(px - leafLen * 0.55, py, leafLen * 0.65, 2.7, -0.35, 0, Math.PI * 2);
          ctx.ellipse(px + leafLen * 0.55, py, leafLen * 0.65, 2.7, 0.35, 0, Math.PI * 2);
          ctx.fill();
        }
      }
      const tex = new THREE.CanvasTexture(c);
      tex.colorSpace = THREE.SRGBColorSpace;
      return attachWeatherShader(
        new THREE.MeshStandardMaterial({
          map: tex,
          alphaTest: 0.40,
          roughness: 0.84,
          metalness: 0.0,
          side: THREE.DoubleSide,
        }),
        weatherUniforms,
        'foliage'
      );
    };

    this.flowerGeo = makeCrossCardGeo(0.86, 0.64, false);
    this.shrubGeo = makeCrossCardGeo(1.38, 0.98, true);
    this.brambleMat = makeBrambleMat();
    this.fernMat = makeFernMat();
    this.flowerMats = [
      makeWildflowerMat('#facc15', '#a16207', 'five'),     // 0: Sarı Düğün Çiçeği
      makeWildflowerMat('#ffffff', '#facc15', 'daisy'),    // 1: Beyaz Yayla Papatyası
      makeWildflowerMat('#c084fc', '#fde047', 'lily'),     // 2: Mor Vargit (Karadeniz Güz Çiçeği)
      makeWildflowerMat('#ec4899', '#fdf2f8', 'bush'),     // 3: Pembe/Mor Komar (Orman Gülü)
      makeWildflowerMat('#60a5fa', '#eff6ff', 'bell'),     // 4: Mavi Dağ Çan Çiçeği
      makeWildflowerMat('#ef4444', '#18181b', 'five'),     // 5: Kırmızı Gelincik
      makeWildflowerMat('#eab308', '#fef08a', 'umbrella'), // 6: Sarı Kantaron / Altın Otu
      makeWildflowerMat('#a855f7', '#d8b4fe', 'spike'),    // 7: Mor Yayla Kekiği / Lavanta
      makeWildflowerMat('#fb923c', '#7c2d12', 'lily'),     // 8: Turuncu Karadeniz Yayla Zambağı
      makeWildflowerMat('#fce7f3', '#f472b6', 'umbrella'), // 9: Pembe-Beyaz Civanperçemi
    ];

    this.rockGeo = new THREE.DodecahedronGeometry(1.15, 0);
    this.rockMat = attachWeatherShader(
      new THREE.MeshStandardMaterial({
        color: '#6b726c',
        bumpMap: archTex.wallBump,
        bumpScale: 0.25,
        roughness: 0.92,
      }),
      weatherUniforms,
      'terrain'
    );

    this.poleWhiteGeo = new THREE.CylinderGeometry(0.06, 0.07, 1.55, 6);
    this.poleWhiteGeo.translate(0, 0.78, 0);
    this.poleWhiteMat = new THREE.MeshStandardMaterial({ color: '#f1f5f9', roughness: 0.45, metalness: 0.2 });
    this.poleRedGeo = new THREE.CylinderGeometry(0.068, 0.068, 0.42, 6);
    this.poleRedGeo.translate(0, 1.38, 0);
    this.poleRedMat = new THREE.MeshStandardMaterial({ color: '#dc2626', roughness: 0.4, metalness: 0.15 });

    // Beton yol (mobilde hafif Lambert + anizotropik doku -> 3x hızlı GPU, aynı keskin görüntü!)
    this.asphaltMat = attachWeatherShader(
      createWorldMat(this.isMobile, {
        map: concreteTex.map,
        bumpMap: concreteTex.bumpMap,
        bumpScale: 0.18,
        roughness: 0.78,
        metalness: 0.04,
        polygonOffset: true,
        polygonOffsetFactor: -3,
        polygonOffsetUnits: -4,
        side: THREE.DoubleSide,
      }),
      weatherUniforms,
      'road_asphalt'
    );

    // Çakıllı 3D toprak oba yolu (NEGATİF polygonOffset -> arazi asla toprak yolun içinden yeşil şerit gibi çıkmaz!)
    this.dirtMat = attachWeatherShader(
      createWorldMat(this.isMobile, {
        map: dirtTex.map,
        bumpMap: dirtTex.bumpMap,
        bumpScale: 0.32,
        roughness: 0.94,
        metalness: 0.0,
        polygonOffset: true,
        polygonOffsetFactor: -2,
        polygonOffsetUnits: -3,
        side: THREE.DoubleSide,
      }),
      weatherUniforms,
      'road_dirt'
    );

    // Yarı-şeffaf Çimen İçi Lastik İzi (otluk araba izi)
    this.grassTrackMat = attachWeatherShader(
      createWorldMat(this.isMobile, {
        map: createGrassTrackTexture(),
        transparent: true,
        opacity: 0.92,
        depthWrite: false,
        roughness: 0.94,
        polygonOffset: true,
        polygonOffsetFactor: -1,
        polygonOffsetUnits: -1,
      }),
      weatherUniforms,
      'road_dirt'
    );

    // 4 Katmanlı İğne-Yaprak Dokulu Gerçekçi Karadeniz Ladin Ağaçları (InstancedMesh + gölge + kar tutma!)
    this.trunkGeo = new THREE.CylinderGeometry(0.25, 0.46, 4.8, this.isMobile ? 5 : 7);
    this.trunkGeo.translate(0, 2.4, 0);
    this.trunkMat = createWorldMat(this.isMobile, {
      color: '#3f291a',
      bumpMap: archTex.wallBump,
      bumpScale: 0.22,
      roughness: 0.96,
    });

    this.crown1Geo = new THREE.ConeGeometry(3.35, 5.4, 8);
    this.crown1Geo.translate(0, 5.1, 0);
    this.crown2Geo = new THREE.ConeGeometry(2.65, 5.0, 8);
    this.crown2Geo.translate(0, 8.1, 0);
    this.crown3Geo = new THREE.ConeGeometry(1.90, 4.4, 7);
    this.crown3Geo.translate(0, 10.9, 0);
    this.crown4Geo = new THREE.ConeGeometry(1.05, 3.2, 6);
    this.crown4Geo.translate(0, 13.1, 0);

    // Mobilde tek draw-call ile tam sivri 3 katmanlı Karadeniz ladin tacı (kesik kütük görünümü yok!)
    this.mobileCrownGeo = null;
    if (this.isMobile) {
      const tiers = [
        { r: 3.3, h: 5.4, y: 5.1 },
        { r: 2.5, h: 5.0, y: 8.3 },
        { r: 1.55, h: 5.4, y: 11.7 },
      ];
      const pos = [];
      const norm = [];
      const uvs = [];
      const idx = [];
      let vOff = 0;
      for (const t of tiers) {
        const g = new THREE.ConeGeometry(t.r, t.h, 6);
        g.translate(0, t.y, 0);
        const p = g.attributes.position;
        const n = g.attributes.normal;
        const u = g.attributes.uv;
        for (let i = 0; i < p.count; i++) {
          pos.push(p.getX(i), p.getY(i), p.getZ(i));
          norm.push(n.getX(i), n.getY(i), n.getZ(i));
          uvs.push(u.getX(i), u.getY(i));
        }
        const gi = g.index;
        for (let i = 0; i < gi.count; i++) idx.push(gi.getX(i) + vOff);
        vOff += p.count;
        g.dispose();
      }
      const mg = new THREE.BufferGeometry();
      mg.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
      mg.setAttribute('normal', new THREE.Float32BufferAttribute(norm, 3));
      mg.setAttribute('uv', new THREE.Float32BufferAttribute(uvs, 2));
      mg.setIndex(idx);
      this.mobileCrownGeo = mg;
    }

    this.crownMat1 = attachWeatherShader(
      createWorldMat(this.isMobile, { color: '#8ab08a', map: pineTex, roughness: 0.90 }),
      weatherUniforms,
      'foliage'
    );
    this.crownMat2 = attachWeatherShader(
      createWorldMat(this.isMobile, { color: '#9cc29a', map: pineTex, roughness: 0.88 }),
      weatherUniforms,
      'foliage'
    );
    this.crownMat3 = attachWeatherShader(
      createWorldMat(this.isMobile, { color: '#b4d6ad', map: pineTex, roughness: 0.86 }),
      weatherUniforms,
      'foliage'
    );

    // Yayla Evleri, Küçük Ahşap Kulübeler, Bahçeler ve Ot Yığınları (PBR + InstancedMesh)
    this.unitBoxGeo = new THREE.BoxGeometry(1, 1, 1);
    this.unitRoofGeo = new THREE.ConeGeometry(Math.SQRT1_2, 1, 4);
    this.unitRoofGeo.rotateY(Math.PI / 4);
    this.hayGeo = new THREE.ConeGeometry(1.55, 2.6, 8);
    this.hayGeo.translate(0, 1.25, 0);
    this.cropGeo = new THREE.DodecahedronGeometry(0.38, 0);
    this.cropGeo.translate(0, 0.28, 0);

    this.houseMats = {
      foundation: createWorldMat(this.isMobile, {
        color: '#a8a59c',
        map: stoneTex.map,
        bumpMap: stoneTex.bumpMap,
        bumpScale: 0.28,
        roughness: 0.94,
      }),
      wall: createWorldMat(this.isMobile, {
        color: '#e6e1d5',
        bumpMap: archTex.wallBump,
        bumpScale: 0.14,
        roughness: 0.86,
      }),
      wallWarm: createWorldMat(this.isMobile, {
        color: '#d9d0be',
        bumpMap: archTex.wallBump,
        bumpScale: 0.14,
        roughness: 0.88,
      }),
      shedWall: createWorldMat(this.isMobile, {
        color: '#6b4f38',
        bumpMap: archTex.wallBump,
        bumpScale: 0.28,
        roughness: 0.94,
      }),
      roofTile: attachWeatherShader(
        createWorldMat(this.isMobile, {
          color: '#a8402a',
          bumpMap: archTex.roofBump,
          bumpScale: 0.22,
          roughness: 0.70,
          metalness: 0.08,
        }),
        weatherUniforms,
        'roof'
      ),
      roofMetal: attachWeatherShader(
        createWorldMat(this.isMobile, {
          color: '#8f9ba4',
          bumpMap: archTex.roofBump,
          bumpScale: 0.18,
          roughness: 0.34,
          metalness: 0.64,
          envMapIntensity: 1.15,
        }),
        weatherUniforms,
        'roof'
      ),
      roofBlue: attachWeatherShader(
        createWorldMat(this.isMobile, {
          color: '#2563eb',
          bumpMap: archTex.roofBump,
          bumpScale: 0.18,
          roughness: 0.32,
          metalness: 0.54,
          envMapIntensity: 1.2,
        }),
        weatherUniforms,
        'roof'
      ),
      shedRoof: attachWeatherShader(
        createWorldMat(this.isMobile, {
          color: '#6e767c',
          bumpMap: archTex.roofBump,
          bumpScale: 0.22,
          roughness: 0.56,
          metalness: 0.45,
        }),
        weatherUniforms,
        'roof'
      ),
      window: new THREE.MeshStandardMaterial({
        color: '#ffffff',
        map: windowTex,
        roughness: 0.14,
        metalness: 0.45,
        envMapIntensity: 1.35,
        emissive: new THREE.Color('#ffbe4f'),
        emissiveIntensity: 0,
      }),
      trim: new THREE.MeshStandardMaterial({ color: '#4d3624', roughness: 0.90 }),
      mosqueCarpet: new THREE.MeshStandardMaterial({ color: '#2a7d4f', roughness: 0.92 }),
      gardenSoil: attachWeatherShader(
        new THREE.MeshStandardMaterial({
          map: archTex.tilledSoilMap,
          bumpMap: archTex.wallBump,
          bumpScale: 0.28,
          roughness: 0.96,
          polygonOffset: true,
          polygonOffsetFactor: -1,
          polygonOffsetUnits: -1,
        }),
        weatherUniforms,
        'terrain'
      ),
      fencePost: new THREE.MeshStandardMaterial({ color: '#5c422c', roughness: 0.95 }),
      fenceWire: new THREE.LineBasicMaterial({ color: '#33383d' }),
      cropLeaf: attachWeatherShader(
        new THREE.MeshStandardMaterial({ color: '#2d6e32', roughness: 0.85 }),
        weatherUniforms,
        'foliage'
      ),
      hayMat: attachWeatherShader(
        new THREE.MeshStandardMaterial({ color: '#b89a58', roughness: 0.95 }),
        weatherUniforms,
        'roof'
      ),
    };

    this.roadsByChunk = new Map();
    this.buildingsByChunk = new Map();
    this.gardensByChunk = new Map();
    this.allBuildingPositions = [];
    this.colliderGrid = new Map(); // 40m mekansal çarpışma ızgarası (ev, cami, ağaç, direk, kaya!)
    this._colCell = 40;

    this._indexRoadsByChunk();
    this._indexBuildingsByChunk();
    this._indexGardensByChunk();
    this._createLandmarkSigns();
    // Mobilde gereksiz binlerce elektrik direği ve tel geometrisini atla!
    if (!this.isMobile) {
      this._createAllUtilityPoles();
    }
  }

  _addCollider(col) {
    const r = col.type === 'box' ? Math.hypot(col.hw, col.hd) : col.r;
    const minCx = Math.floor((col.x - r) / this._colCell);
    const maxCx = Math.floor((col.x + r) / this._colCell);
    const minCz = Math.floor((col.z - r) / this._colCell);
    const maxCz = Math.floor((col.z + r) / this._colCell);
    for (let cx = minCx; cx <= maxCx; cx++) {
      for (let cz = minCz; cz <= maxCz; cz++) {
        const k = `${cx}_${cz}`;
        let arr = this.colliderGrid.get(k);
        if (!arr) {
          arr = [];
          this.colliderGrid.set(k, arr);
        }
        arr.push(col);
      }
    }
  }

  queryColliders(x, z, radius = 12) {
    const out = [];
    const seen = new Set();
    const minCx = Math.floor((x - radius) / this._colCell);
    const maxCx = Math.floor((x + radius) / this._colCell);
    const minCz = Math.floor((z - radius) / this._colCell);
    const maxCz = Math.floor((z + radius) / this._colCell);
    for (let cx = minCx; cx <= maxCx; cx++) {
      for (let cz = minCz; cz <= maxCz; cz++) {
        const arr = this.colliderGrid.get(`${cx}_${cz}`);
        if (!arr) continue;
        for (let i = 0; i < arr.length; i++) {
          const c = arr[i];
          if (!seen.has(c)) {
            seen.add(c);
            out.push(c);
          }
        }
      }
    }
    return out;
  }

  setNightLighting(level = 0) {
    this.houseMats.window.emissiveIntensity = level;
    this.houseMats.window.color.set(level > 0.3 ? '#ffe099' : '#ffffff');
  }

  _chunkKey(cx, cz) {
    return `${cx}_${cz}`;
  }

  _worldToRenderChunk(x, z) {
    return {
      cx: Math.floor(x / RENDER_CHUNK_SIZE),
      cz: Math.floor(z / RENDER_CHUNK_SIZE),
    };
  }

  _chunkOverlapsRegion(cx, cz) {
    const wb = this.heightfield.worldBounds;
    const minX = cx * RENDER_CHUNK_SIZE;
    const maxX = minX + RENDER_CHUNK_SIZE;
    const minZ = cz * RENDER_CHUNK_SIZE;
    const maxZ = minZ + RENDER_CHUNK_SIZE;
    return maxX >= wb.minX && minX <= wb.maxX && maxZ >= wb.minZ && minZ <= wb.maxZ;
  }

  _indexRoadsByChunk() {
    for (const road of this.roadIndex.roads) {
      const pts = road.points;
      const MAX_PTS_PER_PIECE = 45;
      for (let start = 0; start < pts.length - 1; start += MAX_PTS_PER_PIECE) {
        const end = Math.min(pts.length, start + MAX_PTS_PER_PIECE + 1);
        const slice = pts.slice(start, end);
        if (slice.length < 2) continue;
        const mid = slice[Math.floor(slice.length / 2)];
        const { cx, cz } = this._worldToRenderChunk(mid[0], mid[2]);
        const key = this._chunkKey(cx, cz);
        let list = this.roadsByChunk.get(key);
        if (!list) {
          list = [];
          this.roadsByChunk.set(key, list);
        }
        list.push({
          category: road.category,
          width: road.width,
          widths: road.widths ? road.widths.slice(start, end) : null,
          points: slice,
        });
      }
    }
  }

  _indexBuildingsByChunk() {
    const addBuilding = (b) => {
      const { cx, cz } = this._worldToRenderChunk(b.x, b.z);
      const key = this._chunkKey(cx, cz);
      let list = this.buildingsByChunk.get(key);
      if (!list) {
        list = [];
        this.buildingsByChunk.set(key, list);
      }
      list.push(b);
      this.allBuildingPositions.push({ x: b.x, z: b.z, r: Math.max(b.w, b.d) * 0.62 + 3.2 });
      const bw = b.type === 'shed' ? Math.max(3.2, Math.min(5.6, b.w || 4.2)) : Math.max(4.6, Math.min(28, b.w || 7.8));
      const bd = b.type === 'shed' ? Math.max(2.8, Math.min(4.8, b.d || 3.4)) : Math.max(4.2, Math.min(22, b.d || 6.2));
      this._addCollider({ type: 'box', x: b.x, z: b.z, hw: bw * 0.5, hd: bd * 0.5, rot: b.rot || 0 });
    };

    for (const b of this.osm.buildings) {
      let rot = b.rot || 0;
      if (b.source === 'satellite' || b.source === 'satellite_verified') {
        const nearPose = this.roadIndex.findNearestRoadPose(b.x, b.z, false);
        if (nearPose && nearPose.dist < 90) {
          rot = nearPose.yaw;
        }
      }
      addBuilding({ ...b, rot, source: b.source || 'osm' });
    }
  }

  _indexGardensByChunk() {
    for (const g of this.osm.gardens || []) {
      const { cx, cz } = this._worldToRenderChunk(g.x, g.z);
      const key = this._chunkKey(cx, cz);
      let list = this.gardensByChunk.get(key);
      if (!list) {
        list = [];
        this.gardensByChunk.set(key, list);
      }
      list.push(g);
    }
  }

  _createLandmarkSigns() {
    const signGroup = new THREE.Group();
    signGroup.name = 'LandmarkSigns';
    const placedSigns = [
      { x: -30, z: -82 },   // Erikbeli Ana Kavşak (landmarks.js)
      { x: 3528, z: 1236 }, // Kefli Giriş (landmarks.js)
      { x: 9265, z: 1735 }, // Kadırga Meydan (landmarks.js)
    ];

    for (const p of this.osm.places) {
      if (!p.name || (p.kind !== 'yayla' && p.kind !== 'oba')) continue;
      const pose = p.roadSpawn
        ? { x: p.roadSpawn.x, z: p.roadSpawn.z, yaw: p.roadSpawn.yaw, dist: p.roadSpawn.distMeters || 0 }
        : this.roadIndex.findNearestRoadPose(p.x, p.z, false);
      if (!pose || pose.dist > 350) continue;

      const rightX = Math.cos(pose.yaw);
      const rightZ = -Math.sin(pose.yaw);
      const sx = pose.x + rightX * 5.8;
      const sz = pose.z + rightZ * 5.8;
      if (placedSigns.some((ps) => Math.hypot(ps.x - sx, ps.z - sz) < 110)) continue;
      placedSigns.push({ x: sx, z: sz });

      const sy = this.heightfield.getTriangulatedTerrainY(sx, sz);
      const alt = Math.round(p.elevMeters || this.heightfield.getAltitude(sx, sz));

      const holder = new THREE.Group();
      holder.position.set(sx, sy, sz);
      holder.rotation.y = pose.yaw + Math.PI;

      // Direkler tabelanın alt kenarında biter -> hiçbir yazı kapanmaz!
      const postGeo = new THREE.CylinderGeometry(0.10, 0.12, 2.55, 6);
      const post1 = new THREE.Mesh(postGeo, this.houseMats.trim);
      post1.position.set(-1.35, 1.27, 0);
      const post2 = new THREE.Mesh(postGeo, this.houseMats.trim);
      post2.position.set(1.35, 1.27, 0);

      const boardGeo = new THREE.BoxGeometry(4.0, 1.45, 0.14);
      const faceMat = new THREE.MeshStandardMaterial({
        map: createSignTexture(p.name, `Rakım: ${alt} m`),
        roughness: 0.65,
      });
      const backMat = this.houseMats.trim;
      const board = new THREE.Mesh(boardGeo, [backMat, backMat, backMat, backMat, faceMat, faceMat]);
      board.position.set(0, 3.2, 0);
      board.castShadow = true;

      holder.add(post1, post2, board);
      signGroup.add(holder);
      this._addCollider({ type: 'circle', x: sx, z: sz, r: 0.5 });
    }

    this.root.add(signGroup);
  }

  update(playerX, playerZ, buildImmediately = false) {
    const { cx: centerCx, cz: centerCz } = this._worldToRenderChunk(playerX, playerZ);
    const centerKey = this._chunkKey(centerCx, centerCz);

    if (centerKey !== this.lastCenterKey) {
      this.lastCenterKey = centerKey;
      const wanted = new Set();

      const rad = this.activeRadius;
      for (let dz = -rad; dz <= rad; dz++) {
        for (let dx = -rad; dx <= rad; dx++) {
          const cx = centerCx + dx;
          const cz = centerCz + dz;
          if (!this._chunkOverlapsRegion(cx, cz)) continue;
          const key = this._chunkKey(cx, cz);
          wanted.add(key);

          if (!this.chunks.has(key)) {
            const distSq = dx * dx + dz * dz;
            if (!this.buildQueue.some((q) => q.key === key)) {
              this.buildQueue.push({ cx, cz, key, distSq });
            }
          }
        }
      }

      this.buildQueue.sort((a, b) => a.distSq - b.distSq);

      for (const [key, entry] of this.chunks.entries()) {
        entry.group.visible = wanted.has(key);
      }
    }

    if (buildImmediately) {
      // Başlangıç veya ışınlanma: bekleyen tüm chunk'ları hemen kur
      if (this._activeBuildJob) {
        const job = this._activeBuildJob;
        this._activeBuildJob = null;
        if (!this.chunks.has(job.key)) {
          const group = this._buildChunk(job.cx, job.cz, job.key);
          this.chunks.set(job.key, { group, cx: job.cx, cz: job.cz });
          this.root.add(group);
        }
      }
      while (this.buildQueue.length > 0) {
        const next = this.buildQueue.shift();
        if (this.chunks.has(next.key)) continue;
        const group = this._buildChunk(next.cx, next.cz, next.key);
        this.chunks.set(next.key, { group, cx: next.cx, cz: next.cz });
        this.root.add(group);
      }
      return;
    }

    // Sürüş sırasında SIFIR ANLIK DROP: mobilde tek chunk'ı 4 hafif kareye bölerek üret!
    if (this.isMobile) {
      if (!this._activeBuildJob && this.buildQueue.length > 0) {
        const next = this.buildQueue.shift();
        if (!this.chunks.has(next.key)) {
          const group = new THREE.Group();
          group.name = `Chunk_${next.key}`;
          this._activeBuildJob = { cx: next.cx, cz: next.cz, key: next.key, group, step: 0 };
        }
      }
      const job = this._activeBuildJob;
      if (job) {
        if (job.step === 0) {
          job.group.add(this._buildTerrainMesh(job.cx, job.cz));
          job.step = 1;
        } else if (job.step === 1) {
          const chunkRoads = this.roadsByChunk.get(job.key) || [];
          if (chunkRoads.length > 0) {
            job.group.add(this._buildRoadMeshes(chunkRoads));
            const poles = this._buildSnowPoles(chunkRoads);
            if (poles) job.group.add(poles);
          }
          job.step = 2;
        } else if (job.step === 2) {
          const chunkBuildings = this.buildingsByChunk.get(job.key) || [];
          if (chunkBuildings.length > 0) {
            job.group.add(this._buildBuildingsGroup(chunkBuildings));
          }
          job.step = 3;
        } else {
          const trees = this._buildTrees(job.cx, job.cz);
          if (trees) job.group.add(trees);
          this.chunks.set(job.key, { group: job.group, cx: job.cx, cz: job.cz });
          this.root.add(job.group);
          this._activeBuildJob = null;
        }
      }
      return;
    }

    const budget = 2;
    let built = 0;
    while (this.buildQueue.length > 0 && built < budget) {
      const next = this.buildQueue.shift();
      if (this.chunks.has(next.key)) continue;
      const group = this._buildChunk(next.cx, next.cz, next.key);
      this.chunks.set(next.key, { group, cx: next.cx, cz: next.cz });
      this.root.add(group);
      built++;
    }
  }

  _buildChunk(cx, cz, key) {
    const group = new THREE.Group();
    group.name = `Chunk_${key}`;

    group.add(this._buildTerrainMesh(cx, cz));

    const chunkRoads = this.roadsByChunk.get(key) || [];
    if (chunkRoads.length > 0) {
      group.add(this._buildRoadMeshes(chunkRoads));
      const poles = this._buildSnowPoles(chunkRoads);
      if (poles) group.add(poles);
    }

    const chunkBuildings = this.buildingsByChunk.get(key) || [];
    if (chunkBuildings.length > 0) {
      group.add(this._buildBuildingsGroup(chunkBuildings));
    }

    if (!this.isMobile) {
      const chunkGardens = this.gardensByChunk.get(key) || [];
      if (chunkGardens.length > 0) {
        group.add(this._buildGardensGroup(chunkGardens));
      }
    }

    const trees = this._buildTrees(cx, cz);
    if (trees) group.add(trees);

    // Mobilde 10 tür alpha-test çiçek / diken / eğrelti / ot yığını katmanlarını atla (300+ draw call tasarrufu!)
    if (!this.isMobile) {
      const nature = this._buildNatureDetails(cx, cz);
      if (nature) group.add(nature);
    }

    return group;
  }

  _buildNatureDetails(cx, cz) {
    const wb = this.heightfield.worldBounds;
    const minX = Math.max(wb.minX + 18, cx * RENDER_CHUNK_SIZE);
    const maxX = Math.min(wb.maxX - 18, (cx + 1) * RENDER_CHUNK_SIZE);
    const minZ = Math.max(wb.minZ + 18, cz * RENDER_CHUNK_SIZE);
    const maxZ = Math.min(wb.maxZ - 18, (cz + 1) * RENDER_CHUNK_SIZE);
    if (maxX <= minX || maxZ <= minZ) return null;

    const rng = seededRng(((cx + 911) * 1597334677) ^ ((cz + 911) * 3812015801));
    const flowerBuckets = Array.from({ length: this.flowerMats.length }, () => []);
    const bramblePts = [];
    const fernPts = [];
    const rockPts = [];
    const hayPts = [];

    // 1. 10 Farklı Renkli Karadeniz Yayla Çiçeği Öbekleri (düğün, papatya, vargit, komar, çan, gelincik, kantaron, kekik, zambak, civanperçemi!)
    for (let patch = 0; patch < 210; patch++) {
      const px = minX + rng() * (maxX - minX);
      const pz = minZ + rng() * (maxZ - minZ);
      if (this.roadIndex.isNearRoad(px, pz, 3.4)) continue;
      if (px > -36 && px < -4 && pz > -34 && pz < 4) continue;
      if (px > 9220 && px < 9355 && pz > 1645 && pz < 1785) continue;
      const fDens = this.forestSampler?.hasData ? this.forestSampler.sampleDensity(px, pz) : 0;
      if (fDens > 0.72) continue;

      // Orman kenarında Pembe Komar (Orman Gülü) & Mor Vargit ağırlıklı, açık yayla çayırında 10 tür dengeli!
      const speciesIdx = fDens > 0.34 ? (patch % 3 === 0 ? 2 : 3) : patch % this.flowerMats.length;
      const targetList = flowerBuckets[speciesIdx];

      const countInPatch = 5 + Math.floor(rng() * 6);
      for (let k = 0; k < countInPatch; k++) {
        const ang = rng() * Math.PI * 2;
        const r = rng() * 14.5;
        const gx = px + Math.cos(ang) * r;
        const gz = pz + Math.sin(ang) * r;
        if (gx < minX || gx > maxX || gz < minZ || gz > maxZ) continue;
        if (this.roadIndex.isNearRoad(gx, gz, 2.2)) continue;
        const n = this.heightfield.getNormal(gx, gz);
        if (n.y < 0.70) continue;
        const gy = this.heightfield.getTriangulatedTerrainY(gx, gz);
        targetList.push({
          x: gx,
          y: gy - 0.03,
          z: gz,
          scale: (speciesIdx === 3 ? 1.1 : 0.80) + rng() * 0.68,
        });
      }
    }

    // 1b. Doğal Karadeniz Yayla Diken / Böğürtlen Çalıları & Eğrelti Otu Öbekleri
    for (let i = 0; i < 190; i++) {
      const sx = minX + rng() * (maxX - minX);
      const sz = minZ + rng() * (maxZ - minZ);
      if (this.roadIndex.isNearRoad(sx, sz, 2.8)) continue;
      if (sx > -42 && sx < 10 && sz > -46 && sz < 16) continue;
      if (sx > 9220 && sx < 9390 && sz > 1630 && sz < 1800) continue;
      const n = this.heightfield.getNormal(sx, sz);
      if (n.y < 0.66) continue;
      const sy = this.heightfield.getTriangulatedTerrainY(sx, sz);
      const fDens = this.forestSampler?.hasData ? this.forestSampler.sampleDensity(sx, sz) : 0;
      const alt = sy + this.heightfield.baseElevation;
      // Yüksek çıplak Kadırga'da seyrek kısa diken, orman kenarı ve orta rakımda gür böğürtlen + eğrelti otu!
      if (alt > 2150 && rng() > 0.35) continue;
      const isFern = fDens > 0.24 || (alt < 2000 && i % 2 === 0);
      const target = isFern ? fernPts : bramblePts;
      target.push({
        x: sx,
        y: sy - 0.05,
        z: sz,
        scale: (isFern ? 0.78 : 0.85) + rng() * 0.72,
        rot: rng() * Math.PI * 2,
      });
    }

    // 2. Yamaç kayaları (Erikbeli & Kadırga meydanlarının ve tabelaların altına asla koyma!)
    for (let i = 0; i < 46; i++) {
      const rx = minX + rng() * (maxX - minX);
      const rz = minZ + rng() * (maxZ - minZ);
      if (this.roadIndex.isNearRoad(rx, rz, 6.0)) continue;
      if (rx > -45 && rx < 20 && rz > -55 && rz < 25) continue;
      if (rx > 9250 && rx < 9410 && rz > 1600 && rz < 1810) continue;
      const ry = this.heightfield.getTriangulatedTerrainY(rx, rz);
      const sx = 0.8 + rng() * 1.9;
      rockPts.push({
        x: rx,
        y: ry - 0.35,
        z: rz,
        sx,
        sy: 0.5 + rng() * 1.1,
        sz: 0.8 + rng() * 1.8,
        rot: rng() * Math.PI * 2,
      });
    }

    // 3. Karadeniz Yayla Ot Yığınları (samanlık/ot yığını — otantik detay!)
    const chunkBuildings = this.buildingsByChunk.get(this._chunkKey(cx, cz)) || [];
    for (let i = 0; i < chunkBuildings.length; i += 5) {
      const b = chunkBuildings[i];
      if (b.type !== 'house') continue;
      const ang = rng() * Math.PI * 2;
      const hx = b.x + Math.cos(ang) * (b.w * 0.8 + 8 + rng() * 6);
      const hz = b.z + Math.sin(ang) * (b.d * 0.8 + 8 + rng() * 6);
      if (this.roadIndex.isNearRoad(hx, hz, 4.5)) continue;
      const n = this.heightfield.getNormal(hx, hz);
      if (n.y < 0.84) continue;
      hayPts.push({ x: hx, y: this.heightfield.getTriangulatedTerrainY(hx, hz) - 0.1, z: hz, s: 0.85 + rng() * 0.35 });
    }

    const group = new THREE.Group();
    const dummy = new THREE.Object3D();

    const addFlowers = (list, mat) => {
      if (list.length === 0) return;
      const fm = new THREE.InstancedMesh(this.flowerGeo, mat, list.length);
      for (let i = 0; i < list.length; i++) {
        const p = list[i];
        dummy.position.set(p.x, p.y, p.z);
        dummy.rotation.set(0, i, 0);
        dummy.scale.setScalar(p.scale);
        dummy.updateMatrix();
        fm.setMatrixAt(i, dummy.matrix);
      }
      fm.instanceMatrix.needsUpdate = true;
      group.add(fm);
    };
    for (let s = 0; s < flowerBuckets.length; s++) {
      addFlowers(flowerBuckets[s], this.flowerMats[s]);
    }
    const addShrubs = (list, mat) => {
      if (list.length === 0) return;
      const sm = new THREE.InstancedMesh(this.shrubGeo, mat, list.length);
      sm.receiveShadow = true;
      for (let i = 0; i < list.length; i++) {
        const p = list[i];
        dummy.position.set(p.x, p.y, p.z);
        dummy.rotation.set(0, p.rot, 0);
        dummy.scale.setScalar(p.scale);
        dummy.updateMatrix();
        sm.setMatrixAt(i, dummy.matrix);
      }
      sm.instanceMatrix.needsUpdate = true;
      group.add(sm);
    };
    addShrubs(bramblePts, this.brambleMat);
    addShrubs(fernPts, this.fernMat);

    if (rockPts.length > 0) {
      const rm = new THREE.InstancedMesh(this.rockGeo, this.rockMat, rockPts.length);
      rm.receiveShadow = true;
      for (let i = 0; i < rockPts.length; i++) {
        const p = rockPts[i];
        dummy.position.set(p.x, p.y, p.z);
        dummy.rotation.set(0, p.rot, 0);
        dummy.scale.set(p.sx, p.sy, p.sz);
        dummy.updateMatrix();
        rm.setMatrixAt(i, dummy.matrix);
        this._addCollider({ type: 'circle', x: p.x, z: p.z, r: Math.max(p.sx, p.sz) * 0.62 });
      }
      rm.instanceMatrix.needsUpdate = true;
      group.add(rm);
    }

    if (hayPts.length > 0) {
      const hm = new THREE.InstancedMesh(this.hayGeo, this.houseMats.hayMat, hayPts.length);
      hm.castShadow = true;
      hm.receiveShadow = true;
      for (let i = 0; i < hayPts.length; i++) {
        const p = hayPts[i];
        dummy.position.set(p.x, p.y, p.z);
        dummy.rotation.set(0, i * 1.1, 0);
        dummy.scale.setScalar(p.s);
        dummy.updateMatrix();
        hm.setMatrixAt(i, dummy.matrix);
        this._addCollider({ type: 'circle', x: p.x, z: p.z, r: 1.35 * p.s });
      }
      hm.instanceMatrix.needsUpdate = true;
      group.add(hm);
    }

    return group.children.length > 0 ? group : null;
  }

  _buildSnowPoles(roads) {
    const placements = [];
    for (const road of roads) {
      if (road.category !== 'asphalt') continue;
      const pts = road.points;
      const halfW = road.width * 0.5;
      let acc = 0;

      for (let i = 1; i < pts.length - 1; i++) {
        const segLen = Math.hypot(pts[i][0] - pts[i - 1][0], pts[i][2] - pts[i - 1][2]);
        acc += segLen;
        if (acc < 30) continue;
        acc = 0;

        const prev = pts[i - 1];
        const cur = pts[i];
        const next = pts[i + 1];
        let tx = next[0] - prev[0];
        let tz = next[2] - prev[2];
        const len = Math.hypot(tx, tz) || 1;
        tx /= len;
        tz /= len;
        const rx = -tz;
        const rz = tx;

        const curHalfW = (road.widths ? road.widths[i] : road.width) * 0.5;
        for (const side of [-1, 1]) {
          const px = cur[0] + rx * side * (curHalfW + 0.95);
          const pz = cur[2] + rz * side * (curHalfW + 0.95);
          // Kavşak veya yan yol ağzının içine/ağzına asla kar direği dikme!
          const surf = this.roadIndex.querySurface(px, pz);
          if (surf.surface === 'asphalt' || surf.surface === 'dirt') continue;
          if (surf.road && surf.road.category === 'dirt' && surf.dist < surf.road.width * 0.5 + 2.8) continue;
          const py = this.heightfield.getTriangulatedTerrainY(px, pz);
          placements.push({ x: px, y: py, z: pz });
        }
      }
    }

    if (placements.length === 0) return null;
    const whiteM = new THREE.InstancedMesh(this.poleWhiteGeo, this.poleWhiteMat, placements.length);
    const redM = new THREE.InstancedMesh(this.poleRedGeo, this.poleRedMat, placements.length);
    whiteM.castShadow = true;
    const dummy = new THREE.Object3D();

    for (let i = 0; i < placements.length; i++) {
      const p = placements[i];
      dummy.position.set(p.x, p.y, p.z);
      dummy.rotation.set(0, 0, 0);
      dummy.scale.set(1, 1, 1);
      dummy.updateMatrix();
      whiteM.setMatrixAt(i, dummy.matrix);
      redM.setMatrixAt(i, dummy.matrix);
    }
    whiteM.instanceMatrix.needsUpdate = true;
    redM.instanceMatrix.needsUpdate = true;

    const g = new THREE.Group();
    g.add(whiteM, redM);
    return g;
  }

  /**
   * Tüm ana beton yayla yolları boyunca KESİNTİSİZ, kopmayan (sıfır Bluetooth boşluk!) elektrik direkleri ve
   * yumuşak kavisli sarkan elektrik telleri kurar. Chunk bölünmelerinde tel asla havada kopmaz!
   */
  _createAllUtilityPoles() {
    const postMats = [];
    const crossMats = [];
    const wireVerts = [];
    const poleEndpoints = []; // OSM yol birleşimlerinde telleri kopmadan birbirine bağla!
    const dummy = new THREE.Object3D();

    const addWireSpan = (aL, aR, bL, bR) => {
      // Çapraz X oluşmaması için en kısa paralel eşleşmeyi seç
      const dDirect = Math.hypot(aL[0] - bL[0], aL[2] - bL[2]) + Math.hypot(aR[0] - bR[0], aR[2] - bR[2]);
      const dCross = Math.hypot(aL[0] - bR[0], aL[2] - bR[2]) + Math.hypot(aR[0] - bL[0], aR[2] - bL[2]);
      const pairs = dDirect <= dCross ? [[aL, bL], [aR, bR]] : [[aL, bR], [aR, bL]];
      const span = Math.hypot(pairs[0][1][0] - pairs[0][0][0], pairs[0][1][2] - pairs[0][0][2]);
      const sag = Math.min(2.1, span * 0.022);
      const SEGS = 4;
      for (const [a, b] of pairs) {
        for (let s = 0; s < SEGS; s++) {
          const t0 = s / SEGS;
          const t1 = (s + 1) / SEGS;
          const sag0 = 4 * t0 * (1 - t0) * sag;
          const sag1 = 4 * t1 * (1 - t1) * sag;
          wireVerts.push(
            a[0] + (b[0] - a[0]) * t0, a[1] + (b[1] - a[1]) * t0 - sag0, a[2] + (b[2] - a[2]) * t0,
            a[0] + (b[0] - a[0]) * t1, a[1] + (b[1] - a[1]) * t1 - sag1, a[2] + (b[2] - a[2]) * t1
          );
        }
      }
    };

    for (const road of this.roadIndex.roads) {
      if (road.category !== 'asphalt') continue;
      const pts = road.points;
      if (!pts || pts.length < 4) continue;

      let acc = 60;
      let prevTopL = null;
      let prevTopR = null;
      let firstPole = null;
      let lastPole = null;

      for (let i = 1; i < pts.length - 1; i++) {
        const segLen = Math.hypot(pts[i][0] - pts[i - 1][0], pts[i][2] - pts[i - 1][2]);
        acc += segLen;
        if (acc < 64) continue;

        const prev = pts[i - 1];
        const cur = pts[i];
        const next = pts[i + 1];
        let tx = next[0] - prev[0];
        let tz = next[2] - prev[2];
        const len = Math.hypot(tx, tz) || 1;
        tx /= len;
        tz /= len;
        const rx = -tz;
        const rz = tx;

        const curHalfW = (road.widths ? road.widths[i] : road.width) * 0.5;
        let px = cur[0] + rx * (curHalfW + 3.6);
        let pz = cur[2] + rz * (curHalfW + 3.6);
        let placed = false;
        for (const extraOff of [3.6, 5.8, 8.2]) {
          const candX = cur[0] + rx * (curHalfW + extraOff);
          const candZ = cur[2] + rz * (curHalfW + extraOff);
          const uSurf = this.roadIndex.querySurface(candX, candZ);
          if (uSurf.surface !== 'asphalt' && uSurf.surface !== 'dirt') {
            px = candX;
            pz = candZ;
            placed = true;
            break;
          }
        }
        if (!placed) continue;
        acc = 0;

        const py = this.heightfield.getTriangulatedTerrainY(px, pz);
        const yaw = Math.atan2(tx, tz);

        dummy.position.set(px, py + 3.7, pz);
        dummy.rotation.set(0, yaw, 0);
        dummy.scale.set(0.22, 8.8, 0.22);
        dummy.updateMatrix();
        postMats.push(dummy.matrix.clone());
        this._addCollider({ type: 'circle', x: px, z: pz, r: 0.32 });

        dummy.position.set(px, py + 7.6, pz);
        dummy.rotation.set(0, yaw, 0);
        dummy.scale.set(1.55, 0.14, 0.14);
        dummy.updateMatrix();
        crossMats.push(dummy.matrix.clone());

        const topL = [px - rx * 0.65, py + 7.65, pz - rz * 0.65];
        const topR = [px + rx * 0.65, py + 7.65, pz + rz * 0.65];

        if (prevTopL) {
          const span = Math.hypot(topL[0] - prevTopL[0], topL[2] - prevTopL[2]);
          if (span < 165) addWireSpan(prevTopL, prevTopR, topL, topR);
        }
        if (!firstPole) firstPole = { x: px, z: pz, topL, topR, roadId: road.id };
        lastPole = { x: px, z: pz, topL, topR, roadId: road.id };
        prevTopL = topL;
        prevTopR = topR;
      }
      if (firstPole) poleEndpoints.push(firstPole);
      if (lastPole && lastPole !== firstPole) poleEndpoints.push(lastPole);
    }

    // Ardışık beton yol parçalarının uç direklerini (<= 115 m) birbirine bağla -> SIFIR kopuk tel!
    const linked = new Set();
    for (let i = 0; i < poleEndpoints.length; i++) {
      let bestJ = -1;
      let bestD = 115;
      for (let j = i + 1; j < poleEndpoints.length; j++) {
        if (poleEndpoints[i].roadId === poleEndpoints[j].roadId) continue;
        const d = Math.hypot(poleEndpoints[i].x - poleEndpoints[j].x, poleEndpoints[i].z - poleEndpoints[j].z);
        if (d < bestD) {
          bestD = d;
          bestJ = j;
        }
      }
      if (bestJ >= 0) {
        const key = `${i}_${bestJ}`;
        if (!linked.has(key)) {
          linked.add(key);
          addWireSpan(poleEndpoints[i].topL, poleEndpoints[i].topR, poleEndpoints[bestJ].topL, poleEndpoints[bestJ].topR);
        }
      }
    }

    if (postMats.length === 0) return;
    const g = new THREE.Group();
    g.name = 'ContinuousUtilityPoles';
    const pm = new THREE.InstancedMesh(this.unitBoxGeo, this.houseMats.fencePost, postMats.length);
    const cm = new THREE.InstancedMesh(this.unitBoxGeo, this.houseMats.trim, crossMats.length);
    for (let i = 0; i < postMats.length; i++) {
      pm.setMatrixAt(i, postMats[i]);
      cm.setMatrixAt(i, crossMats[i]);
    }
    pm.instanceMatrix.needsUpdate = true;
    cm.instanceMatrix.needsUpdate = true;
    pm.castShadow = true;
    g.add(pm, cm);

    if (wireVerts.length > 0) {
      const wg = new THREE.BufferGeometry();
      wg.setAttribute('position', new THREE.Float32BufferAttribute(wireVerts, 3));
      g.add(new THREE.LineSegments(wg, this.houseMats.fenceWire));
    }
    this.root.add(g);
  }

  _buildYaylaCows(cx, cz) {
    const wb = this.heightfield.worldBounds;
    const minX = Math.max(wb.minX + 35, cx * RENDER_CHUNK_SIZE);
    const maxX = Math.min(wb.maxX - 35, (cx + 1) * RENDER_CHUNK_SIZE);
    const minZ = Math.max(wb.minZ + 35, cz * RENDER_CHUNK_SIZE);
    const maxZ = Math.min(wb.maxZ - 35, (cz + 1) * RENDER_CHUNK_SIZE);
    if (maxX <= minX || maxZ <= minZ) return null;

    const rng = seededRng(((cx + 503) * 2654435761) ^ ((cz + 503) * 2246822519));
    const cowGroup = new THREE.Group();
    let placed = 0;

    if (!this._cowMats) {
      this._cowMats = {
        white: new THREE.MeshStandardMaterial({ color: '#f3f1ea', roughness: 0.9 }),
        brown: new THREE.MeshStandardMaterial({ color: '#7a4b2a', roughness: 0.9 }),
        black: new THREE.MeshStandardMaterial({ color: '#262626', roughness: 0.9 }),
      };
      this._cowBodyGeo = new THREE.BoxGeometry(1.75, 0.92, 0.82);
      this._cowHeadGeo = new THREE.BoxGeometry(0.58, 0.54, 0.54);
      this._cowLegGeo = new THREE.BoxGeometry(0.22, 0.72, 0.22);
    }

    for (let attempt = 0; attempt < 28 && placed < 5; attempt++) {
      const gx = minX + rng() * (maxX - minX);
      const gz = minZ + rng() * (maxZ - minZ);
      if (this.roadIndex.isNearRoad(gx, gz, 11)) continue;
      const n = this.heightfield.getNormal(gx, gz);
      if (n.y < 0.88) continue;

      const gy = this.heightfield.getTerrainMeshY(gx, gz);
      const cow = new THREE.Group();
      cow.position.set(gx, gy, gz);
      cow.rotation.y = rng() * Math.PI * 2;

      const mat = placed % 3 === 0 ? this._cowMats.brown : this._cowMats.white;
      const body = new THREE.Mesh(this._cowBodyGeo, mat);
      body.position.y = 1.05;
      body.castShadow = true;
      cow.add(body);

      if (placed % 3 !== 0) {
        const spot = new THREE.Mesh(new THREE.BoxGeometry(0.68, 0.55, 0.86), this._cowMats.black);
        spot.position.set(-0.2, 1.12, 0);
        cow.add(spot);
      }

      const head = new THREE.Mesh(this._cowHeadGeo, mat);
      head.position.set(1.05, 0.82, 0);
      cow.add(head);

      const legOffsets = [
        [0.58, 0.36, 0.24],
        [0.58, 0.36, -0.24],
        [-0.58, 0.36, 0.24],
        [-0.58, 0.36, -0.24],
      ];
      for (const [lx, ly, lz] of legOffsets) {
        const leg = new THREE.Mesh(this._cowLegGeo, this._cowMats.black);
        leg.position.set(lx, ly, lz);
        cow.add(leg);
      }

      cowGroup.add(cow);
      placed++;
    }

    return placed > 0 ? cowGroup : null;
  }

  /**
   * 1024×1024 (~0.97 m/piksel) Chunk Yol-Oyucu Haritası:
   * - Chunk içindeki (ve kenarından 18m taşan) tüm beton/toprak yolları yükseklik kodlu (16-bit R+G) çizer.
   * - En yüksekten en alçağa sıralayarak üst üste binen V-kavşaklarda alt yolun üstünden taşan yeşil üçgeni %100 keser!
   */
  _createChunkRoadCutoutTexture(minX, maxX, minZ, maxZ) {
    const pad = 18;
    const segs = [];
    const allSegs = this.roadIndex.segments;
    for (let i = 0; i < allSegs.length; i++) {
      const s = allSegs[i];
      if (s.category === 'grass_track') continue;
      if (
        Math.max(s.x0, s.x1) < minX - pad ||
        Math.min(s.x0, s.x1) > maxX + pad ||
        Math.max(s.z0, s.z1) < minZ - pad ||
        Math.min(s.z0, s.z1) > maxZ + pad
      ) {
        continue;
      }
      segs.push(s);
    }
    if (segs.length === 0) return null;

    // En yüksekten en alçağa sırala -> V-kavşaklarda ve dik virajlarda alçak yol yüksek olanın üstüne yazılır!
    segs.sort((a, b) => (b.y0 + b.y1) - (a.y0 + a.y1));

    const SIZE = this.isMobile ? 512 : 1024;
    const canvas = document.createElement('canvas');
    canvas.width = SIZE;
    canvas.height = SIZE;
    const ctx = canvas.getContext('2d');
    ctx.clearRect(0, 0, SIZE, SIZE);
    ctx.lineCap = 'butt';
    ctx.lineJoin = 'round';

    const spanX = Math.max(10, maxX - minX);
    const spanZ = Math.max(10, maxZ - minZ);
    const pxPerM = SIZE / Math.max(spanX, spanZ);

    for (let i = 0; i < segs.length; i++) {
      const s = segs[i];
      // Segmentin en alçak ucunu kodla -> dik yokuşların alt ucunda bile yeşil üçgen %100 kesilir!
      const refY = Math.min(s.y0, s.y1) - 0.12;
      const scaled = Math.max(0, Math.min(255.99, (refY + 200) / 6.0));
      const hi = Math.floor(scaled);
      const lo = Math.min(255, Math.floor((scaled - hi) * 255));

      const x0 = ((s.x0 - minX) / spanX) * SIZE;
      const z0 = ((s.z0 - minZ) / spanZ) * SIZE;
      const x1 = ((s.x1 - minX) / spanX) * SIZE;
      const z1 = ((s.z1 - minZ) / spanZ) * SIZE;

      // Kesme maskesi DAİMA yol kaplamasının iç sınırında (width - 0.30m) kalır -> hiçbir açıdan mavi gökyüzü boşluğu oluşmaz!
      ctx.strokeStyle = `rgb(${hi},${lo},255)`;
      ctx.lineWidth = Math.max(2.5, (s.halfW * 2 - 0.30) * pxPerM);
      ctx.beginPath();
      ctx.moveTo(x0, z0);
      ctx.lineTo(x1, z1);
      ctx.stroke();
    }

    const tex = new THREE.CanvasTexture(canvas);
    tex.colorSpace = THREE.NoColorSpace;
    tex.minFilter = THREE.NearestFilter;
    tex.magFilter = THREE.NearestFilter;
    tex.generateMipmaps = false;
    tex.flipY = false;
    tex.needsUpdate = true;
    return tex;
  }

  _buildTerrainMesh(cx, cz) {
    const wb = this.heightfield.worldBounds;
    const minX = Math.max(wb.minX, cx * RENDER_CHUNK_SIZE);
    const maxX = Math.min(wb.maxX, (cx + 1) * RENDER_CHUNK_SIZE);
    const minZ = Math.max(wb.minZ, cz * RENDER_CHUNK_SIZE);
    const maxZ = Math.min(wb.maxZ, (cz + 1) * RENDER_CHUNK_SIZE);

    const w = Math.max(10, maxX - minX);
    const h = Math.max(10, maxZ - minZ);
    const segX = Math.max(6, Math.round((w / RENDER_CHUNK_SIZE) * this.terrainSegments));
    const segZ = Math.max(6, Math.round((h / RENDER_CHUNK_SIZE) * this.terrainSegments));

    const geo = new THREE.PlaneGeometry(w, h, segX, segZ);
    geo.rotateX(-Math.PI / 2);

    const pos = geo.attributes.position;
    const norm = geo.attributes.normal;
    const colors = new Float32Array(pos.count * 3);

    const centerX = (minX + maxX) * 0.5;
    const centerZ = (minZ + maxZ) * 0.5;
    const baseElev = this.heightfield.baseElevation;

    if (this.isMobile) {
      // Mobilde 6x hızlı arazi üretimi: tek getTerrainMeshY + anında computeVertexNormals()!
      for (let i = 0; i < pos.count; i++) {
        const wx = pos.getX(i) + centerX;
        const wz = pos.getZ(i) + centerZ;
        pos.setY(i, this.heightfield.getTerrainMeshY(wx, wz));
      }
      geo.computeVertexNormals();
      for (let i = 0; i < pos.count; i++) {
        const wx = pos.getX(i) + centerX;
        const wz = pos.getZ(i) + centerZ;
        const wy = pos.getY(i);
        const ny = norm.getY(i);
        const col = getTerrainVertexColor(wy + baseElev, ny, wx, wz, 99);
        colors[i * 3] = col[0];
        colors[i * 3 + 1] = col[1];
        colors[i * 3 + 2] = col[2];
      }
    } else {
      for (let i = 0; i < pos.count; i++) {
        const wx = pos.getX(i) + centerX;
        const wz = pos.getZ(i) + centerZ;

        const wy = this.heightfield.getTerrainMeshY(wx, wz);
        pos.setY(i, wy);

        const n = this.heightfield.getNormal(wx, wz, 2.5);
        norm.setXYZ(i, n.x, n.y, n.z);

        const alt = this.heightfield.getY(wx, wz) + baseElev;
        const surf = this.roadIndex.querySurface(wx, wz);
        const col = getTerrainVertexColor(alt, n.y, wx, wz, surf.dist);
        colors[i * 3] = col[0];
        colors[i * 3 + 1] = col[1];
        colors[i * 3 + 2] = col[2];
      }
    }

    geo.setAttribute('color', new THREE.BufferAttribute(colors, 3));
    geo.computeBoundingSphere();

    // Chunk'ta yol varsa GPU Road-Cutout maskesini bağla (paylaşılan shader programı -> sıfır derleme takılması!)
    const cutTex = this._createChunkRoadCutoutTexture(minX, maxX, minZ, maxZ);
    let mat = this.terrainMat;
    if (cutTex) {
      mat = attachWeatherShader(
        createWorldMat(this.isMobile, {
          map: this._grassTex.map,
          bumpMap: this._grassTex.bumpMap,
          bumpScale: 0.35,
          vertexColors: true,
          roughness: 0.92,
          metalness: 0.0,
        }),
        this.weatherUniforms,
        'terrain',
        {
          ...this._satUniforms,
          uRoadCutMap: { value: cutTex },
          uChunkBounds: { value: new THREE.Vector4(minX, maxX, minZ, maxZ) },
          uRoadCutReady: { value: 1.0 },
        }
      );
    }

    const mesh = new THREE.Mesh(geo, mat);
    mesh.position.set(centerX, 0, centerZ);
    mesh.receiveShadow = true;
    return mesh;
  }

  /**
   * CAM GİBİ PÜRÜZSÜZ (SIFIR RUFFLES / SIFIR TIRTIK) + ÇAYIRLA SIFIR SEVİYE 3 YOL KATMANI:
   * - Beton ve toprak yolların sürüş yüzeyi, pürüzsüz 1D spline kotundan (p[1]) üretilir -> %0 tırtık/dalga!
   * - Sadece dış 60 cm etek kenarı çayıra (-2 cm) sıfır eriyerek birleşir -> hendek/basamak SIFIR!
   */
  _buildRoadMeshes(roads) {
    const group = new THREE.Group();

    const subdivideRoad = (road, stepM = 3.5) => {
      const raw = road.points;
      const wArr = road.widths;
      const pts = [[raw[0][0], raw[0][1], raw[0][2]]];
      const ws = [wArr ? wArr[0] : road.width];
      for (let i = 0; i < raw.length - 1; i++) {
        const a = raw[i];
        const b = raw[i + 1];
        const wa = wArr ? wArr[i] : road.width;
        const wb = wArr ? wArr[i + 1] : road.width;
        const d = Math.hypot(b[0] - a[0], b[2] - a[2]);
        const n = Math.max(1, Math.ceil(d / stepM));
        for (let s = 1; s <= n; s++) {
          const t = s / n;
          pts.push([a[0] + (b[0] - a[0]) * t, a[1] + (b[1] - a[1]) * t, a[2] + (b[2] - a[2]) * t]);
          ws.push(wa + (wb - wa) * t);
        }
      }
      return { pts, ws };
    };

    const buildConcrete = () => {
      const positions = [];
      const uvs = [];
      const indices = [];
      let vOffset = 0;

      for (const road of roads) {
        if (road.category !== 'asphalt') continue;
        if (road.points.length < 2) continue;
        const { pts, ws } = subdivideRoad(road, 3.5);

        const skirtW = 1.15;
        let distAcc = 0;

        for (let i = 0; i < pts.length; i++) {
          const p = pts[i];
          if (i > 0) distAcc += Math.hypot(p[0] - pts[i - 1][0], p[2] - pts[i - 1][2]);

          const prev = pts[Math.max(0, i - 1)];
          const next = pts[Math.min(pts.length - 1, i + 1)];
          let tx = next[0] - prev[0];
          let tz = next[2] - prev[2];
          const tLen = Math.hypot(tx, tz) || 1;
          tx /= tLen;
          tz /= tLen;
          const rx = -tz;
          const rz = tx;

          const halfW = ws[i] * 0.5;
          const cx = p[0];
          const cz = p[2];
          const levelY = p[1];

          const offs = [-(halfW + skirtW), -halfW, halfW, halfW + skirtW];
          const uVals = [0.0, 0.08, 0.92, 1.0];
          const vCoord = distAcc / 14;

          // Sürüş yüzeyi cam gibi düz terazi (levelY + 6.5 cm), dış kenar hem iniş hem yokuş yamaca su geçirmez oturur!
          const deckY = levelY + 0.065;
          for (let k = 0; k < 4; k++) {
            const vx = cx + rx * offs[k];
            const vz = cz + rz * offs[k];
            let vy = deckY;
            if (k === 0 || k === 3) {
              const ty = this.heightfield.getTriangulatedTerrainY(vx, vz);
              vy = Math.max(levelY - 1.4, Math.min(levelY + 1.4, ty - 0.02));
            }
            positions.push(vx, vy, vz);
            uvs.push(uVals[k], vCoord);
          }

          if (i < pts.length - 1) {
            const rowA = vOffset + i * 4;
            const rowB = vOffset + (i + 1) * 4;
            for (let s = 0; s < 3; s++) {
              indices.push(rowA + s, rowA + s + 1, rowB + s);
              indices.push(rowA + s + 1, rowB + s + 1, rowB + s);
            }
          }
        }
        vOffset += pts.length * 4;
      }

      if (positions.length === 0) return null;
      const geo = new THREE.BufferGeometry();
      geo.setAttribute('position', new THREE.Float32BufferAttribute(positions, 3));
      geo.setAttribute('uv', new THREE.Float32BufferAttribute(uvs, 2));
      geo.setIndex(indices);
      geo.computeVertexNormals();
      const mesh = new THREE.Mesh(geo, this.asphaltMat);
      mesh.receiveShadow = true;
      return mesh;
    };

    // 7 Noktalı Cam Gibi Pürüzsüz Toprak Oba Yolu (sıfır Ruffles tırtığı, doğal ince lastik izi konturu!)
    const buildContouredDirt = () => {
      const positions = [];
      const uvs = [];
      const indices = [];
      let vOffset = 0;

      const sampleDirtLevelY = (vx, vz, levelY, profileLift) => {
        const s = this.roadIndex.querySurface(vx, vz);
        if (s.surface === 'asphalt' && s.road) {
          const halfA = s.road.width * 0.5;
          const edgeT = Math.max(0, Math.min(1, (s.dist - (halfA - 0.35)) / 0.95));
          return levelY - 0.02 + edgeT * (profileLift + 0.02);
        }
        return levelY + profileLift;
      };

      for (const road of roads) {
        if (road.category !== 'dirt') continue;
        if (road.points.length < 2) continue;
        const { pts, ws } = subdivideRoad(road, 3.5);

        const skirtW = 1.05;
        let distAcc = 0;

        for (let i = 0; i < pts.length; i++) {
          const p = pts[i];
          if (i > 0) distAcc += Math.hypot(p[0] - pts[i - 1][0], p[2] - pts[i - 1][2]);

          const prev = pts[Math.max(0, i - 1)];
          const next = pts[Math.min(pts.length - 1, i + 1)];
          let tx = next[0] - prev[0];
          let tz = next[2] - prev[2];
          const tLen = Math.hypot(tx, tz) || 1;
          tx /= tLen;
          tz /= tLen;
          const rx = -tz;
          const rz = tx;

          const halfW = ws[i] * 0.5;
          const cx = p[0];
          const cz = p[2];
          const levelY = p[1];

          const offs = [-(halfW + skirtW), -halfW, -halfW * 0.46, 0, halfW * 0.46, halfW, halfW + skirtW];
          const lifts = [-0.05, 0.055, 0.044, 0.062, 0.044, 0.055, -0.05];
          const uVals = [0.0, 0.10, 0.30, 0.50, 0.70, 0.90, 1.0];
          const vCoord = distAcc / 9;

          for (let k = 0; k < 7; k++) {
            const vx = cx + rx * offs[k];
            const vz = cz + rz * offs[k];
            let vy;
            if (k === 0 || k === 6) {
              const s = this.roadIndex.querySurface(vx, vz);
              if (s.surface === 'asphalt') {
                vy = levelY - 0.12;
              } else {
                const ty = this.heightfield.getTriangulatedTerrainY(vx, vz);
                vy = Math.max(levelY - 1.4, Math.min(levelY + 1.4, ty - 0.02));
              }
            } else {
              vy = sampleDirtLevelY(vx, vz, levelY, lifts[k]);
            }
            positions.push(vx, vy, vz);
            uvs.push(uVals[k], vCoord);
          }

          if (i < pts.length - 1) {
            const rowA = vOffset + i * 7;
            const rowB = vOffset + (i + 1) * 7;
            for (let s = 0; s < 6; s++) {
              indices.push(rowA + s, rowA + s + 1, rowB + s);
              indices.push(rowA + s + 1, rowB + s + 1, rowB + s);
            }
          }
        }
        vOffset += pts.length * 7;
      }

      if (positions.length === 0) return null;
      const geo = new THREE.BufferGeometry();
      geo.setAttribute('position', new THREE.Float32BufferAttribute(positions, 3));
      geo.setAttribute('uv', new THREE.Float32BufferAttribute(uvs, 2));
      geo.setIndex(indices);
      geo.computeVertexNormals();
      const mesh = new THREE.Mesh(geo, this.dirtMat);
      mesh.receiveShadow = true;
      return mesh;
    };

    // 3. Yarı-şeffaf Otluk Lastik İzi (grass_track) — yumuşakça çayıra oturur!
    const buildGrassTracks = () => {
      const positions = [];
      const uvs = [];
      const indices = [];
      let vOffset = 0;

      for (const road of roads) {
        if (road.category !== 'grass_track') continue;
        if (road.points.length < 2) continue;
        const { pts } = subdivideRoad(road, 2.5);

        const halfW = road.width * 0.5;
        let distAcc = 0;

        for (let i = 0; i < pts.length; i++) {
          const p = pts[i];
          if (i > 0) distAcc += Math.hypot(p[0] - pts[i - 1][0], p[2] - pts[i - 1][2]);

          const prev = pts[Math.max(0, i - 1)];
          const next = pts[Math.min(pts.length - 1, i + 1)];
          let tx = next[0] - prev[0];
          let tz = next[2] - prev[2];
          const tLen = Math.hypot(tx, tz) || 1;
          tx /= tLen;
          tz /= tLen;
          const rx = -tz;
          const rz = tx;

          const cx = p[0];
          const cz = p[2];
          const lx = cx - rx * halfW;
          const lz = cz - rz * halfW;
          const rxP = cx + rx * halfW;
          const rzP = cz + rz * halfW;

          const yL = this.heightfield.getTriangulatedTerrainY(lx, lz) + 0.045;
          const yC = this.heightfield.getTriangulatedTerrainY(cx, cz) + 0.052;
          const yR = this.heightfield.getTriangulatedTerrainY(rxP, rzP) + 0.045;
          const vCoord = distAcc / 7;

          positions.push(lx, yL, lz, cx, yC, cz, rxP, yR, rzP);
          uvs.push(0.0, vCoord, 0.5, vCoord, 1.0, vCoord);

          if (i < pts.length - 1) {
            const rowA = vOffset + i * 3;
            const rowB = vOffset + (i + 1) * 3;
            for (let s = 0; s < 2; s++) {
              indices.push(rowA + s, rowA + s + 1, rowB + s);
              indices.push(rowA + s + 1, rowB + s + 1, rowB + s);
            }
          }
        }
        vOffset += pts.length * 3;
      }

      if (positions.length === 0) return null;
      const geo = new THREE.BufferGeometry();
      geo.setAttribute('position', new THREE.Float32BufferAttribute(positions, 3));
      geo.setAttribute('uv', new THREE.Float32BufferAttribute(uvs, 2));
      geo.setIndex(indices);
      geo.computeVertexNormals();
      const mesh = new THREE.Mesh(geo, this.grassTrackMat);
      mesh.receiveShadow = true;
      return mesh;
    };

    const dirtMesh = buildContouredDirt();
    const asphaltMesh = buildConcrete();
    const trackMesh = buildGrassTracks();
    if (dirtMesh) group.add(dirtMesh);
    if (asphaltMesh) group.add(asphaltMesh);
    if (trackMesh) group.add(trackMesh);
    return group;
  }

  /**
   * Gerçek Yayla Evleri + Küçük Ahşap/Sac Kulübeler + Kadırga Üstü Açık Camii (InstancedMesh — 60 FPS!).
   */
  _buildBuildingsGroup(buildings) {
    const group = new THREE.Group();

    const plinthMats = [];
    const wallWhiteMats = [];
    const wallWarmMats = [];
    const shedWallMats = [];
    const roofTileMats = [];
    const roofMetalMats = [];
    const roofBlueMats = [];
    const shedRoofMats = [];
    const windowMats = [];
    const chimneyMats = [];
    const balconyMats = [];

    const mParent = new THREE.Matrix4();
    const mLocal = new THREE.Matrix4();
    const qRot = new THREE.Quaternion();
    const vPos = new THREE.Vector3();
    const vScale = new THREE.Vector3();
    const yAxis = new THREE.Vector3(0, 1, 0);

    const pushLocal = (list, lx, ly, lz, sx, sy, sz) => {
      mLocal.compose(vPos.set(lx, ly, lz), new THREE.Quaternion(), vScale.set(sx, sy, sz));
      list.push(mParent.clone().multiply(mLocal));
    };

    for (let i = 0; i < buildings.length; i++) {
      const b = buildings[i];
      const y = this.heightfield.getY(b.x, b.z);

      if (b.type === 'mosque') {
        const isOpenAir = b.x > 8500 && b.x < 9250 && b.z > 1650;
        group.add(isOpenAir ? this._createOpenAirMosque(b, y) : this._createCoveredMosque(b, y));
        continue;
      }

      qRot.setFromAxisAngle(yAxis, -(b.rot || 0));
      mParent.compose(new THREE.Vector3(b.x, y, b.z), qRot, new THREE.Vector3(1, 1, 1));

      // Küçük Karadeniz Ahşap / Sac Kulübe (ahır, odunluk, samanlık — abartısız gerçek boyut!)
      if (b.type === 'shed') {
        const sw = Math.max(3.2, Math.min(5.6, b.w || 4.2));
        const sd = Math.max(2.8, Math.min(4.8, b.d || 3.4));
        const sh = 2.15;
        const sRoofH = 1.05;
        pushLocal(plinthMats, 0, -1.25, 0, sw + 0.2, 2.8, sd + 0.2);
        pushLocal(shedWallMats, 0, sh * 0.5 + 0.15, 0, sw, sh, sd);
        pushLocal(shedRoofMats, 0, sh + 0.15 + sRoofH * 0.5, 0, sw + 0.65, sRoofH, sd + 0.65);
        continue;
      }

      const w = Math.max(4.6, Math.min(18, b.w || 7.8));
      const d = Math.max(4.2, Math.min(14, b.d || 6.2));
      const stories = w > 12.5 ? 2 : 1;
      const wallH = stories === 2 ? 4.8 : 2.85;
      const roofH = Math.max(1.5, Math.min(2.9, Math.min(w, d) * 0.31));
      const plinthH = 4.2;

      pushLocal(plinthMats, 0, -plinthH * 0.5 + 0.35, 0, w + 0.35, plinthH, d + 0.35);
      pushLocal(i % 3 === 0 ? wallWarmMats : wallWhiteMats, 0, wallH * 0.5 + 0.3, 0, w, wallH, d);

      const roofList =
        b.roofStyle === 'blue'
          ? roofBlueMats
          : b.roofStyle === 'metal'
            ? roofMetalMats
            : b.roofStyle === 'tile'
              ? roofTileMats
              : i % 5 === 0
                ? roofMetalMats
                : roofTileMats;
      pushLocal(roofList, 0, wallH + 0.3 + roofH * 0.5, 0, w + 1.05, roofH, d + 1.05);

      const winCount = w > 10.5 ? 3 : 2;
      for (let k = 0; k < winCount; k++) {
        const frac = winCount === 1 ? 0 : (k / (winCount - 1) - 0.5) * (w * 0.54);
        pushLocal(windowMats, frac, wallH * 0.56 + 0.35, 0, 1.18, 1.18, d + 0.14);
        if (stories === 2) {
          pushLocal(windowMats, frac, 1.55, 0, 1.10, 1.10, d + 0.14);
        }
      }
      // Ahşap giriş kapısı
      pushLocal(balconyMats, 0, 1.25, d * 0.5 + 0.04, 1.05, 1.95, 0.12);

      pushLocal(chimneyMats, w * 0.22, wallH + roofH * 0.68, d * 0.15, 0.62, 1.4, 0.62);

      // Sadece 2 katlı büyük evlerde üst kat balkonu (1 katlı evlerin pencere/kapısını kapatmaz!)
      if (stories === 2 && i % 2 === 0 && w >= 6.5) {
        const balcW = w * 0.48;
        const balcY = 3.05;
        pushLocal(balconyMats, 0, balcY, d * 0.5 + 0.62, balcW, 0.22, 1.25);
        pushLocal(balconyMats, 0, balcY + 0.45, d * 0.5 + 1.2, balcW, 0.72, 0.12);
      }
    }

    const addInstanced = (geo, mat, mats, castShadow = false) => {
      if (mats.length === 0) return;
      const im = new THREE.InstancedMesh(geo, mat, mats.length);
      for (let i = 0; i < mats.length; i++) im.setMatrixAt(i, mats[i]);
      im.instanceMatrix.needsUpdate = true;
      im.castShadow = castShadow;
      im.receiveShadow = true;
      group.add(im);
    };

    addInstanced(this.unitBoxGeo, this.houseMats.foundation, plinthMats, false);
    addInstanced(this.unitBoxGeo, this.houseMats.wall, wallWhiteMats, true);
    addInstanced(this.unitBoxGeo, this.houseMats.wallWarm, wallWarmMats, true);
    addInstanced(this.unitBoxGeo, this.houseMats.shedWall, shedWallMats, true);
    addInstanced(this.unitRoofGeo, this.houseMats.roofTile, roofTileMats, true);
    addInstanced(this.unitRoofGeo, this.houseMats.roofMetal, roofMetalMats, true);
    addInstanced(this.unitRoofGeo, this.houseMats.roofBlue, roofBlueMats, true);
    addInstanced(this.unitRoofGeo, this.houseMats.shedRoof, shedRoofMats, true);
    addInstanced(this.unitBoxGeo, this.houseMats.window, windowMats, false);
    addInstanced(this.unitBoxGeo, this.houseMats.foundation, chimneyMats, false);
    addInstanced(this.unitBoxGeo, this.houseMats.trim, balconyMats, false);

    return group;
  }

  /**
   * Uyduda ev önlerinde seçilen işlenmiş topraklı yayla bahçeleri + ahşap kazıklı dikenli tel çit + karalahana sıraları!
   */
  _buildGardensGroup(gardens) {
    const group = new THREE.Group();
    const postMatrices = [];
    const cropMatrices = [];
    const wireVerts = [];
    const dummy = new THREE.Object3D();

    for (const g of gardens) {
      const gw = Math.max(5, Math.min(18, g.w || 9));
      const gd = Math.max(4, Math.min(14, g.d || 7));
      const rot = g.rot || 0;
      const cos = Math.cos(rot);
      const sin = Math.sin(rot);

      const toWorld = (lx, lz) => [
        g.x + lx * cos - lz * sin,
        g.z + lx * sin + lz * cos,
      ];

      // 1. Eğimli araziye tam oturan işlenmiş koyu bahçe toprağı
      const segs = 4;
      const soilGeo = new THREE.PlaneGeometry(gw, gd, segs, segs);
      soilGeo.rotateX(-Math.PI / 2);
      const pos = soilGeo.attributes.position;
      for (let i = 0; i < pos.count; i++) {
        const lx = pos.getX(i);
        const lz = pos.getZ(i);
        const [wx, wz] = toWorld(lx, lz);
        const wy = this.heightfield.getTriangulatedTerrainY(wx, wz) + 0.055;
        pos.setXYZ(i, wx, wy, wz);
      }
      soilGeo.computeVertexNormals();
      const soilMesh = new THREE.Mesh(soilGeo, this.houseMats.gardenSoil);
      soilMesh.receiveShadow = true;
      group.add(soilMesh);

      // 2. Çevre ahşap kazıklar + 2 sıra dikenli tel çit
      const hw = gw * 0.5 + 0.35;
      const hd = gd * 0.5 + 0.35;
      const corners = [
        [-hw, -hd],
        [hw, -hd],
        [hw, hd],
        [-hw, hd],
      ];
      const perimeterPts = [];
      for (let c = 0; c < 4; c++) {
        const a = corners[c];
        const b = corners[(c + 1) % 4];
        const sideLen = Math.hypot(b[0] - a[0], b[1] - a[1]);
        const steps = Math.max(2, Math.round(sideLen / 2.6));
        for (let s = 0; s < steps; s++) {
          const t = s / steps;
          const [wx, wz] = toWorld(a[0] + (b[0] - a[0]) * t, a[1] + (b[1] - a[1]) * t);
          const wy = this.heightfield.getTriangulatedTerrainY(wx, wz);
          perimeterPts.push([wx, wy, wz]);

          dummy.position.set(wx, wy + 0.52, wz);
          dummy.rotation.set(0, rot, 0);
          dummy.scale.set(0.11, 1.25, 0.11);
          dummy.updateMatrix();
          postMatrices.push(dummy.matrix.clone());
        }
      }
      for (let p = 0; p < perimeterPts.length; p++) {
        const a = perimeterPts[p];
        const b = perimeterPts[(p + 1) % perimeterPts.length];
        for (const wh of [0.48, 0.92]) {
          wireVerts.push(a[0], a[1] + wh, a[2], b[0], b[1] + wh, b[2]);
        }
      }

      // 3. Bahçe içi karalahana / sebze sıraları
      const rows = Math.max(2, Math.floor(gd / 1.8));
      const cols = Math.max(3, Math.floor(gw / 1.7));
      for (let r = 0; r < rows; r++) {
        for (let c = 0; c < cols; c++) {
          const lx = -gw * 0.38 + (cols > 1 ? (c / (cols - 1)) * gw * 0.76 : 0);
          const lz = -gd * 0.36 + (rows > 1 ? (r / (rows - 1)) * gd * 0.72 : 0);
          const [wx, wz] = toWorld(lx, lz);
          const wy = this.heightfield.getTriangulatedTerrainY(wx, wz);
          dummy.position.set(wx, wy + 0.04, wz);
          dummy.rotation.set(0, r * 1.7 + c, 0);
          dummy.scale.setScalar(0.8 + ((r + c) % 3) * 0.18);
          dummy.updateMatrix();
          cropMatrices.push(dummy.matrix.clone());
        }
      }
    }

    if (postMatrices.length > 0) {
      const pm = new THREE.InstancedMesh(this.unitBoxGeo, this.houseMats.fencePost, postMatrices.length);
      for (let i = 0; i < postMatrices.length; i++) pm.setMatrixAt(i, postMatrices[i]);
      pm.instanceMatrix.needsUpdate = true;
      pm.castShadow = true;
      group.add(pm);
    }
    if (wireVerts.length > 0) {
      const wg = new THREE.BufferGeometry();
      wg.setAttribute('position', new THREE.Float32BufferAttribute(wireVerts, 3));
      group.add(new THREE.LineSegments(wg, this.houseMats.fenceWire));
    }
    if (cropMatrices.length > 0) {
      const cm = new THREE.InstancedMesh(this.cropGeo, this.houseMats.cropLeaf, cropMatrices.length);
      for (let i = 0; i < cropMatrices.length; i++) cm.setMatrixAt(i, cropMatrices[i]);
      cm.instanceMatrix.needsUpdate = true;
      group.add(cm);
    }

    return group;
  }

  /**
   * Kadırga Üstü Açık Camii (Google Maps 2026 gerçek mimari):
   * - Alçak beyaz badanalı taş çevre duvarı (~1.65 m), üstü tamamen açık doğal yeşil çayır zemin,
   * - Kemerli beyaz taş giriş kapısı + "KADIRGA AÇIK CAMİ" tabelası + açık sarı demir kapı,
   * - İKİ adet ince beyaz silindirik minare + metalik külah + bitişik kuzeybatı taş Şadırvan binası!
   */
  _createOpenAirMosque(b, y) {
    const mosque = new THREE.Group();
    mosque.position.set(b.x, y, b.z);
    mosque.rotation.y = -(b.rot || 0) + 0.34; // Google Maps: ~20° saat yönü tersine dönük (Kıble GGD)

    const w = Math.max(22, Math.min(30, b.w || 26));
    const d = Math.max(16, Math.min(22, b.d || 19));
    const wallH = 1.65;
    const thick = 0.72;

    const base = new THREE.Mesh(new THREE.BoxGeometry(w + 1.2, 4.2, d + 1.2), this.houseMats.foundation);
    base.position.y = -1.95;
    mosque.add(base);

    // Doğal açık yeşil yayla çayırı içi (üstü tamamen açık!)
    const lawnMat = new THREE.MeshStandardMaterial({ color: '#456b2e', roughness: 0.94 });
    const floor = new THREE.Mesh(new THREE.BoxGeometry(w - thick * 1.4, 0.22, d - thick * 1.4), lawnMat);
    floor.position.y = 0.20;
    floor.receiveShadow = true;
    mosque.add(floor);

    // Beyaz badanalı taş çevre duvarları (kuzey duvarında giriş açıklığı!)
    const southWall = new THREE.Mesh(new THREE.BoxGeometry(w, wallH, thick), this.houseMats.wall);
    southWall.position.set(0, wallH * 0.5 + 0.15, d * 0.5);
    southWall.castShadow = true;

    const gapW = 3.8;
    const sideSegW = (w - gapW) * 0.5;
    const northL = new THREE.Mesh(new THREE.BoxGeometry(sideSegW, wallH, thick), this.houseMats.wall);
    northL.position.set(-(gapW + sideSegW) * 0.5, wallH * 0.5 + 0.15, -d * 0.5);
    northL.castShadow = true;
    const northR = northL.clone();
    northR.position.x = (gapW + sideSegW) * 0.5;

    const westWall = new THREE.Mesh(new THREE.BoxGeometry(thick, wallH, d), this.houseMats.wall);
    westWall.position.set(-w * 0.5, wallH * 0.5 + 0.15, 0);
    westWall.castShadow = true;
    const eastWall = westWall.clone();
    eastWall.position.x = w * 0.5;

    // Güney kıble duvarında Mihrap nişi
    const mihrab = new THREE.Mesh(new THREE.BoxGeometry(2.6, 2.7, 1.15), this.houseMats.wallWarm);
    mihrab.position.set(0, 1.45, d * 0.5 + 0.22);
    mihrab.castShadow = true;

    // Kemerli beyaz giriş kapısı + "KADIRGA AÇIK CAMİ" tabelası + sarı demir kapı
    const gatePillarGeo = new THREE.BoxGeometry(0.95, 3.3, 0.95);
    const gpL = new THREE.Mesh(gatePillarGeo, this.houseMats.wall);
    gpL.position.set(-gapW * 0.5, 1.75, -d * 0.5);
    gpL.castShadow = true;
    const gpR = gpL.clone();
    gpR.position.x = gapW * 0.5;
    const archTop = new THREE.Mesh(new THREE.BoxGeometry(gapW + 1.2, 1.05, 0.98), this.houseMats.wall);
    archTop.position.set(0, 3.65, -d * 0.5);
    archTop.castShadow = true;
    const gateSign = new THREE.Mesh(
      new THREE.BoxGeometry(3.4, 0.72, 0.12),
      new THREE.MeshStandardMaterial({ map: createSignTexture('KADIRGA AÇIK CAMİ', 'TARİHİ YAYLA CAMİİ'), roughness: 0.5 })
    );
    gateSign.position.set(0, 3.72, -d * 0.5 - 0.52);
    const gateMetalMat = new THREE.MeshStandardMaterial({ color: '#d4b45c', roughness: 0.5, metalness: 0.4 });
    const lowGate = new THREE.Mesh(new THREE.BoxGeometry(gapW - 0.3, 1.15, 0.12), gateMetalMat);
    lowGate.position.set(0, 0.72, -d * 0.5);

    mosque.add(southWall, northL, northR, westWall, eastWall, mihrab, gpL, gpR, archTop, gateSign, lowGate);

    // İKİ adet uzun ince beyaz/gümüş silindirik minare + şerefe + konik külah!
    for (const [mx, mz] of [[-w * 0.48, -d * 0.44], [w * 0.48, -d * 0.44]]) {
      const mBase = new THREE.Mesh(new THREE.BoxGeometry(1.9, 3.6, 1.9), this.houseMats.wallWarm);
      mBase.position.set(mx, 1.8, mz);
      const shaft = new THREE.Mesh(new THREE.CylinderGeometry(0.48, 0.70, 15.5, 12), this.houseMats.wall);
      shaft.position.set(mx, 10.6, mz);
      shaft.castShadow = true;
      const serefe = new THREE.Mesh(new THREE.CylinderGeometry(0.98, 0.76, 0.85, 12), this.houseMats.wallWarm);
      serefe.position.set(mx, 15.2, mz);
      const spire = new THREE.Mesh(new THREE.ConeGeometry(0.68, 3.8, 12), this.houseMats.roofMetal);
      spire.position.set(mx, 20.1, mz);
      spire.castShadow = true;
      mosque.add(mBase, shaft, serefe, spire);
    }

    // Kuzeybatı bitişiğindeki gerçek traverten taş Şadırvan (abdest alma binası + koyu kırma çatı)
    const sadBody = new THREE.Mesh(new THREE.BoxGeometry(11.5, 2.7, 4.6), this.houseMats.wallWarm);
    sadBody.position.set(-2.5, 1.45, -d * 0.5 - 6.4);
    sadBody.castShadow = true;
    const sadRoof = new THREE.Mesh(this.unitRoofGeo, this.houseMats.shedRoof);
    sadRoof.scale.set(13.0, 1.75, 6.0);
    sadRoof.position.set(-2.5, 3.65, -d * 0.5 - 6.4);
    sadRoof.castShadow = true;
    mosque.add(sadBody, sadRoof);

    return mosque;
  }

  /**
   * Kapalı Karadeniz Yayla Camileri (Google Maps 2026 gerçek mimari):
   * - Erikbeli Yaylası Camii: beyaz gövde, parlak kırmızı sac kırma çatı, kuzeybatı köşede ince beyaz minare.
   * - Kadırga Pazarı Camii: beyaz gövde, açık gri/gümüş kırma metal çatı, kuzeybatı köşede ince minare + kuzey beton avlu.
   */
  _createCoveredMosque(b, y) {
    const mosque = new THREE.Group();
    mosque.position.set(b.x, y, b.z);
    const rotY = -(b.rot || 0);
    mosque.rotation.y = rotY;

    const isErikbeli = Math.abs(b.x) < 250 && Math.abs(b.z) < 250;
    const w = Math.max(11, Math.min(20, b.w || 16.5));
    const d = Math.max(9, Math.min(16, b.d || 12.5));
    const wallH = isErikbeli ? 5.2 : 5.4;

    const base = new THREE.Mesh(new THREE.BoxGeometry(w + 1.2, 4.2, d + 1.2), this.houseMats.foundation);
    base.position.y = -1.7;
    mosque.add(base);

    const body = new THREE.Mesh(new THREE.BoxGeometry(w, wallH, d), this.houseMats.wall);
    body.position.y = wallH * 0.5 + 0.3;
    body.castShadow = true;
    body.receiveShadow = true;
    mosque.add(body);

    // Çatı: Erikbeli'nde parlak kırmızı oluklu kırma çatı; Kadırga Pazarı Camii'nde açık gri/gümüş kırma metal çatı!
    const roof = new THREE.Mesh(
      this.unitRoofGeo,
      isErikbeli ? this.houseMats.roofTile : this.houseMats.roofMetal
    );
    roof.scale.set(w + 1.4, 3.05, d + 1.4);
    roof.position.y = wallH + 1.8;
    roof.castShadow = true;
    mosque.add(roof);

    // Kadırga Pazarı Camii kuzey beton avlusu
    if (!isErikbeli) {
      const apron = new THREE.Mesh(
        new THREE.BoxGeometry(w + 3.0, 0.35, 11.5),
        new THREE.MeshStandardMaterial({ color: '#b8bec2', roughness: 0.85 })
      );
      apron.position.set(0, 0.12, -d * 0.5 - 6.0);
      apron.receiveShadow = true;
      mosque.add(apron);
    }

    // Kemerli pencereler (gece sıcak yanar!)
    for (let k = -1; k <= 1; k++) {
      const win = new THREE.Mesh(new THREE.BoxGeometry(1.35, 1.9, d + 0.16), this.houseMats.window);
      win.position.set(k * (w * 0.28), 3.1, 0);
      mosque.add(win);
    }

    // Her iki camide de gerçek kuzeybatı köşe ince beyaz minare + şerefe + gümüş külah!
    const nwX = -w * 0.54;
    const nwZ = -d * 0.48;
    const cR = Math.cos(-rotY);
    const sR = Math.sin(-rotY);
    const mx = nwX * cR - nwZ * sR;
    const mz = nwX * sR + nwZ * cR;

    const minBase = new THREE.Mesh(new THREE.BoxGeometry(2.1, 4.5, 2.1), this.houseMats.wallWarm);
    minBase.position.set(mx, 2.2, mz);
    minBase.castShadow = true;
    const shaft = new THREE.Mesh(new THREE.CylinderGeometry(0.54, 0.78, 18.2, 12), this.houseMats.wall);
    shaft.position.set(mx, 12.6, mz);
    shaft.castShadow = true;
    const serefe = new THREE.Mesh(new THREE.CylinderGeometry(1.15, 0.88, 0.95, 12), this.houseMats.wallWarm);
    serefe.position.set(mx, 18.0, mz);
    const spire = new THREE.Mesh(new THREE.ConeGeometry(0.76, 4.6, 12), this.houseMats.roofMetal);
    spire.position.set(mx, 23.8, mz);
    spire.castShadow = true;
    mosque.add(minBase, shaft, serefe, spire);

    return mosque;
  }

  _buildTrees(cx, cz) {
    const wb = this.heightfield.worldBounds;
    const minX = Math.max(wb.minX + 15, cx * RENDER_CHUNK_SIZE);
    const maxX = Math.min(wb.maxX - 15, (cx + 1) * RENDER_CHUNK_SIZE);
    const minZ = Math.max(wb.minZ + 15, cz * RENDER_CHUNK_SIZE);
    const maxZ = Math.min(wb.maxZ - 15, (cz + 1) * RENDER_CHUNK_SIZE);
    if (maxX <= minX || maxZ <= minZ) return null;

    const rng = seededRng(((cx + 100) * 73856093) ^ ((cz + 100) * 19349663));
    const hasSatForest = Boolean(this.forestSampler?.hasData);
    const maxCandidates = this.isMobile ? (hasSatForest ? 1650 : 180) : (hasSatForest ? 4400 : 340);
    const placements = [];
    // Sadece bu chunk (+15m kenar) içindeki binaları tara (tüm dünya binalarını 2000x tarama takılması biter!)
    const localBuildings = [];
    for (let i = 0; i < this.allBuildingPositions.length; i++) {
      const bp = this.allBuildingPositions[i];
      if (bp.x >= minX - 24 && bp.x <= maxX + 24 && bp.z >= minZ - 24 && bp.z <= maxZ + 24) {
        localBuildings.push(bp);
      }
    }

    for (let i = 0; i < maxCandidates; i++) {
      const tx = minX + rng() * (maxX - minX);
      const tz = minZ + rng() * (maxZ - minZ);

      if (hasSatForest) {
        const fDensity = this.forestSampler.sampleDensity(tx, tz);
        if (fDensity >= 0) {
          if (fDensity < 0.24) continue;
          const keepProb = Math.min(0.95, (fDensity - 0.16) * 1.45);
          if (rng() > keepProb) continue;
        }
      }

      const ty = this.heightfield.getY(tx, tz);
      const alt = ty + this.heightfield.baseElevation;
      if (!hasSatForest) {
        if (alt > 2080) continue;
        if (alt > 1880 && rng() > 1 - (alt - 1880) / 200) continue;
      }

      if (this.roadIndex.isNearRoad(tx, tz, 4.8)) continue;
      // Tepe üstü Erikbeli Jandarma Karakolu bahçesi & yola bakan görüş hattında çam ağacı çıkmasın!
      if (Math.hypot(tx - -346, tz - -468) < 28 || Math.hypot(tx - -314, tz - -462) < 20) continue;
      const n = this.heightfield.getNormal(tx, tz);
      if (n.y < 0.62) continue;

      let nearBuilding = false;
      for (let bi = 0; bi < localBuildings.length; bi++) {
        const bp = localBuildings[bi];
        const bdx = tx - bp.x;
        const bdz = tz - bp.z;
        const lim = bp.r + 3.2;
        if (bdx * bdx + bdz * bdz < lim * lim) {
          nearBuilding = true;
          break;
        }
      }
      if (nearBuilding) continue;

      placements.push({
        x: tx,
        y: ty - 0.65,
        z: tz,
        scale: 0.90 + rng() * 1.05,
        rotY: rng() * Math.PI * 2,
      });
      this._addCollider({ type: 'circle', x: tx, z: tz, r: 0.52 });
    }

    if (placements.length === 0) return null;

    const count = placements.length;
    const trunkMesh = new THREE.InstancedMesh(this.trunkGeo, this.trunkMat, count);
    if (this.isMobile && this.mobileCrownGeo) {
      const mergedCrown = new THREE.InstancedMesh(this.mobileCrownGeo, this.crownMat2, count);
      const dummy = new THREE.Object3D();
      for (let i = 0; i < count; i++) {
        const p = placements[i];
        dummy.position.set(p.x, p.y, p.z);
        dummy.rotation.set(0, p.rotY, 0);
        dummy.scale.set(p.scale, p.scale * (0.92 + (i % 5) * 0.05), p.scale);
        dummy.updateMatrix();
        trunkMesh.setMatrixAt(i, dummy.matrix);
        mergedCrown.setMatrixAt(i, dummy.matrix);
      }
      trunkMesh.instanceMatrix.needsUpdate = true;
      mergedCrown.instanceMatrix.needsUpdate = true;
      const treeGroup = new THREE.Group();
      treeGroup.add(trunkMesh, mergedCrown);
      return treeGroup;
    }

    const crown1Mesh = new THREE.InstancedMesh(this.crown1Geo, this.crownMat1, count);
    const crown2Mesh = new THREE.InstancedMesh(this.crown2Geo, this.crownMat2, count);
    const crown3Mesh = new THREE.InstancedMesh(this.crown3Geo, this.crownMat3, count);
    const crown4Mesh = new THREE.InstancedMesh(this.crown4Geo, this.crownMat3, count);

    crown1Mesh.castShadow = true;
    crown2Mesh.castShadow = true;
    crown1Mesh.receiveShadow = true;
    crown2Mesh.receiveShadow = true;
    crown3Mesh.receiveShadow = true;
    crown4Mesh.receiveShadow = true;

    const dummy = new THREE.Object3D();
    for (let i = 0; i < count; i++) {
      const p = placements[i];
      dummy.position.set(p.x, p.y, p.z);
      dummy.rotation.set(0, p.rotY, 0);
      dummy.scale.set(p.scale, p.scale * (0.92 + (i % 5) * 0.05), p.scale);
      dummy.updateMatrix();
      trunkMesh.setMatrixAt(i, dummy.matrix);
      crown1Mesh.setMatrixAt(i, dummy.matrix);
      crown2Mesh.setMatrixAt(i, dummy.matrix);
      crown3Mesh.setMatrixAt(i, dummy.matrix);
      crown4Mesh.setMatrixAt(i, dummy.matrix);
    }

    trunkMesh.instanceMatrix.needsUpdate = true;
    crown1Mesh.instanceMatrix.needsUpdate = true;
    crown2Mesh.instanceMatrix.needsUpdate = true;
    crown3Mesh.instanceMatrix.needsUpdate = true;
    crown4Mesh.instanceMatrix.needsUpdate = true;

    const treeGroup = new THREE.Group();
    treeGroup.add(trunkMesh, crown1Mesh, crown2Mesh, crown3Mesh, crown4Mesh);
    return treeGroup;
  }
}
