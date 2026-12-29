/**
 * AAA Çok-Yapraklı Alpha-Test Yayla Çimeni Halısı (GPU InstancedMesh — Tek Draw Call!).
 *
 * - Düz yapay yeşil koniler yerine her tutamda 3 çapraz alpha-test çimen kartı (toplam ~54 ince yaprak!).
 * - Dünya ızgarasına (8m hücre) kilitli -> sürerken asla titremez/kaymaz.
 * - Yollara, binalara, parke meydanlara ve dik kayalıklara girmez.
 * - GPU vertex shader ile doğal Karadeniz rüzgârında dalgalanır ve kar yağdıkça beyaza bürünür!
 */

import * as THREE from '../../vendor/three.module.min.js';
import { createGrassClumpTexture } from './textures.js';

function hashCell(cx, cz, idx) {
  let n = Math.sin(cx * 127.1 + cz * 311.7 + idx * 74.7) * 43758.5453123;
  return n - Math.floor(n);
}

/**
 * 3 çapraz kavisli çimen kartı (0°, 60°, 120°) -> her açıdan hacimli, organik yayla çayırı!
 */
function createGrassClumpGeometry() {
  const positions = [];
  const normals = [];
  const uvs = [];
  const indices = [];

  // 4 çapraz katmanlı çimen kartı (kısa dolgun dip + uzun rüzgârda eğilen yayla otları!)
  const cards = [
    { angle: 0.0, w: 1.06, h: 0.56 },
    { angle: Math.PI / 4, w: 0.96, h: 0.44 },
    { angle: Math.PI / 2, w: 1.02, h: 0.52 },
    { angle: (Math.PI * 3) / 4, w: 0.92, h: 0.38 },
  ];

  let vOffset = 0;
  for (const c of cards) {
    const ca = Math.cos(c.angle);
    const sa = Math.sin(c.angle);
    const hw = c.w * 0.5;
    const x0 = -ca * hw;
    const z0 = -sa * hw;
    const x1 = ca * hw;
    const z1 = sa * hw;

    // 4 köşe (alt-sol, alt-sağ, üst-sağ, üst-sol)
    positions.push(
      x0, 0, z0,
      x1, 0, z1,
      x1, c.h, z1,
      x0, c.h, z0
    );
    // Yukarı bakan yumuşak normal -> araziyle aynı güneş aydınlatmasını alır!
    normals.push(0, 1, 0, 0, 1, 0, 0, 1, 0, 0, 1, 0);
    uvs.push(0, 0, 1, 0, 1, 1, 0, 1);

    indices.push(vOffset, vOffset + 1, vOffset + 2, vOffset, vOffset + 2, vOffset + 3);
    vOffset += 4;
  }

  const geo = new THREE.BufferGeometry();
  geo.setAttribute('position', new THREE.Float32BufferAttribute(positions, 3));
  geo.setAttribute('normal', new THREE.Float32BufferAttribute(normals, 3));
  geo.setAttribute('uv', new THREE.Float32BufferAttribute(uvs, 2));
  geo.setIndex(indices);
  return geo;
}

const QUALITY_GRASS_BUDGET = {
  low: { count: 0, radius: 0, perCell: 0 },
  medium: { count: 4800, radius: 38, perCell: 15 },
  high: { count: 9600, radius: 44, perCell: 22 },
  ultra: { count: 14800, radius: 48, perCell: 28 },
};

const CELL_M = 8;

export class YaylaGrassField {
  constructor(scene, heightfield, roadIndex, forestSampler, chunkManager, weatherUniforms) {
    this.scene = scene;
    this.heightfield = heightfield;
    this.roadIndex = roadIndex;
    this.forestSampler = forestSampler;
    this.chunkManager = chunkManager;
    this.weatherUniforms = weatherUniforms;

    this.maxInstances = QUALITY_GRASS_BUDGET.ultra.count;
    this.quality = 'ultra';
    this.lastCenterCx = 999999;
    this.lastCenterCz = 999999;

    this.geo = createGrassClumpGeometry();
    this.mat = new THREE.MeshStandardMaterial({
      map: createGrassClumpTexture(),
      alphaTest: 0.42,
      roughness: 0.88,
      metalness: 0.0,
      side: THREE.DoubleSide,
    });

    // GPU Rüzgâr Dalgalanması + Canlı Kar Birikimi Shader'ı
    this.mat.onBeforeCompile = (shader) => {
      shader.uniforms.uTime = weatherUniforms.uTime;
      shader.uniforms.uSnow = weatherUniforms.uSnow;
      shader.uniforms.uWind = weatherUniforms.uWind;

      shader.vertexShader =
        `
        uniform float uTime;
        uniform float uSnow;
        uniform float uWind;
        varying float vGrassTip;
        ` + shader.vertexShader;

      shader.vertexShader = shader.vertexShader.replace(
        '#include <begin_vertex>',
        `
        #include <begin_vertex>
        vGrassTip = clamp(position.y * 2.3, 0.0, 1.0);
        vec4 instWorld = instanceMatrix * vec4(0.0, 0.0, 0.0, 1.0);
        float phase = uTime * (1.7 + uWind * 1.5) + instWorld.x * 0.15 + instWorld.z * 0.12;
        float gust = sin(phase) * 0.65 + sin(phase * 2.1 + 1.3) * 0.35;
        float sway = gust * (0.11 + uWind * 0.13) * vGrassTip * vGrassTip;
        transformed.x += sway;
        transformed.z += sway * 0.45;
        transformed.y *= (1.0 - uSnow * 0.42);
        `
      );

      shader.fragmentShader =
        `
        uniform float uSnow;
        varying float vGrassTip;
        ` + shader.fragmentShader;

      shader.fragmentShader = shader.fragmentShader.replace(
        '#include <color_fragment>',
        `
        #include <color_fragment>
        // Doğal kök gölgesi -> güneşli taze uç renk geçişi (gerçekçi derinlik!)
        float rootAO = mix(0.62, 1.12, smoothstep(0.0, 0.85, vGrassTip));
        diffuseColor.rgb *= rootAO;
        diffuseColor.rgb += vec3(0.04, 0.06, 0.01) * smoothstep(0.55, 1.0, vGrassTip);
        float snowFrost = smoothstep(0.14, 0.80, uSnow) * (0.50 + vGrassTip * 0.50);
        diffuseColor.rgb = mix(diffuseColor.rgb, vec3(0.92, 0.95, 0.99), snowFrost);
        `
      );
    };

    this.mesh = new THREE.InstancedMesh(this.geo, this.mat, this.maxInstances);
    this.mesh.name = 'YaylaGrassCarpet';
    this.mesh.frustumCulled = false;
    this.mesh.receiveShadow = true;
    this.mesh.castShadow = false;
    this.mesh.count = 0;
    this.scene.add(this.mesh);

    this._dummy = new THREE.Object3D();
    this._colorTmp = new THREE.Color();
  }

  setQuality(level) {
    if (!QUALITY_GRASS_BUDGET[level]) return;
    this.quality = level;
    this.lastCenterCx = 999999;
    this.mesh.visible = QUALITY_GRASS_BUDGET[level].count > 0;
  }

  update(carX, carZ, force = false) {
    const cfg = QUALITY_GRASS_BUDGET[this.quality];
    if (!cfg || cfg.count <= 0) {
      this.mesh.count = 0;
      return;
    }

    const cx = Math.floor(carX / CELL_M);
    const cz = Math.floor(carZ / CELL_M);
    if (!force && cx === this.lastCenterCx && cz === this.lastCenterCz) return;
    this.lastCenterCx = cx;
    this.lastCenterCz = cz;

    const cellRad = Math.ceil(cfg.radius / CELL_M);
    const maxR2 = cfg.radius * cfg.radius;
    const dummy = this._dummy;
    const colTmp = this._colorTmp;
    const bList = this.chunkManager?.allBuildingPositions || [];
    const wb = this.heightfield.worldBounds;

    let count = 0;

    for (let dz = -cellRad; dz <= cellRad; dz++) {
      for (let dx = -cellRad; dx <= cellRad; dx++) {
        if (count >= cfg.count) break;
        const gcx = cx + dx;
        const gcz = cz + dz;
        const baseX = gcx * CELL_M;
        const baseZ = gcz * CELL_M;

        const cdx = baseX + CELL_M * 0.5 - carX;
        const cdz = baseZ + CELL_M * 0.5 - carZ;
        const dist2 = cdx * cdx + cdz * cdz;
        if (dist2 > maxR2) continue;

        const distNorm = Math.sqrt(dist2) / cfg.radius;
        const cellTufts =
          distNorm > 0.72
            ? Math.max(3, Math.floor(cfg.perCell * (1 - (distNorm - 0.72) / 0.34)))
            : cfg.perCell;

        for (let i = 0; i < cellTufts && count < cfg.count; i++) {
          const rx = hashCell(gcx, gcz, i * 3 + 1);
          const rz = hashCell(gcx, gcz, i * 3 + 2);
          const wx = baseX + rx * CELL_M;
          const wz = baseZ + rz * CELL_M;

          if (wx < wb.minX + 5 || wx > wb.maxX - 5 || wz < wb.minZ + 5 || wz > wb.maxZ - 5) continue;

          // Erikbeli Parke Meydanı'nın içine çimen çıkmasın!
          if (wx > -32 && wx < -7 && wz > -30 && wz < 0) continue;
          // Kadırga Pazar Meydanı'nın içine de çimen çıkmasın!
          if (wx > 9225 && wx < 9345 && wz > 1650 && wz < 1775) continue;

          if (this.roadIndex.isNearRoad(wx, wz, 1.05)) continue;

          if (this.forestSampler?.hasData) {
            const fd = this.forestSampler.sampleDensity(wx, wz);
            if (fd > 0.65 && i % 2 === 0) continue;
          }

          let inBldg = false;
          for (let b = 0; b < bList.length; b++) {
            const bp = bList[b];
            const bdx = wx - bp.x;
            const bdz = wz - bp.z;
            if (bdx * bdx + bdz * bdz < bp.r * bp.r) {
              inBldg = true;
              break;
            }
          }
          if (inBldg) continue;

          const n = this.heightfield.getNormal(wx, wz, 1.5);
          if (n.y < 0.76) continue;

          const wy = this.heightfield.getTriangulatedTerrainY(wx, wz);
          const rScale = hashCell(gcx, gcz, i * 3 + 3);
          const scXZ = 0.72 + rScale * 0.85;
          const scY = (0.68 + rScale * 0.95) * (distNorm > 0.80 ? 1 - (distNorm - 0.80) * 3.8 : 1);
          if (scY < 0.16) continue;

          dummy.position.set(wx, wy - 0.03, wz);
          dummy.rotation.set(0, rScale * Math.PI * 2, 0);
          dummy.scale.set(scXZ, scY, scXZ);
          dummy.updateMatrix();
          this.mesh.setMatrixAt(count, dummy.matrix);

          // Doğal yayla çayır renk geçişi (sıcak güneşli zeytin <-> serin koyu zümrüt)
          const tint = 0.78 + rScale * 0.30;
          colTmp.setRGB(tint * 0.95, tint * 1.00, tint * 0.84);
          this.mesh.setColorAt(count, colTmp);

          count++;
        }
      }
    }

    this.mesh.count = count;
    this.mesh.instanceMatrix.needsUpdate = true;
    if (this.mesh.instanceColor) this.mesh.instanceColor.needsUpdate = true;
  }
}
