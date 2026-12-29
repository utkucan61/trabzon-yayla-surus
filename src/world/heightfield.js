/**
 * Pürüzsüz (Bicubic Catmull-Rom) yükseklik alanı + yol yatağı tesviye motoru.
 *
 * Üç net yüksekliği birbirinden ayırır:
 * 1. getY(x, z)           -> Tesviye edilmiş taban yüzey (yol + binalar + ağaçlar)
 * 2. getDriveY(x, z)      -> Araba lastiklerinin bastığı birebir yol/zemin yüzeyi (sıfır sıçrama/gömülme)
 * 3. getTerrainMeshY(x,z) -> Sadece yeşil arazi mesh'i için; yol altından hafifçe aşağı çekilir
 *                            böylece çayır üçgenleri virajlarda asla yolun üstüne taşmaz!
 */

function catmullRom(p0, p1, p2, p3, t) {
  const t2 = t * t;
  const t3 = t2 * t;
  return (
    0.5 *
    (2 * p1 +
      (-p0 + p2) * t +
      (2 * p0 - 5 * p1 + 4 * p2 - p3) * t2 +
      (-p0 + 3 * p1 - 3 * p2 + p3) * t3)
  );
}

function smoothstep(edge0, edge1, x) {
  const t = Math.max(0, Math.min(1, (x - edge0) / (edge1 - edge0)));
  return t * t * (3 - 2 * t);
}

export class TerrainHeightfield {
  constructor(elevationData) {
    this.data = elevationData;
    this.cols = elevationData.cols;
    this.rows = elevationData.rows;
    this.worldBounds = elevationData.worldBounds;
    this.minElevation = elevationData.minElevation;
    this.maxElevation = elevationData.maxElevation;

    // Tek hafif yumuşatma geçişi: SRTM basamaklarını düzeltirken Kefli Obası ve Karadeniz yamaç kabartmasını korur
    this.smoothGrid = this._buildSmoothedGrid(elevationData.grid, this.cols, this.rows);
    this.roadIndex = null;
    this.terrainSegments = 180;
    this._rowVals = new Float64Array(4);
    this._normOut = { x: 0, y: 1, z: 0 };

    this.baseElevation = Math.floor(elevationData.minElevation / 100) * 100;
  }

  setTerrainSegments(segs) {
    const n = Math.max(24, Math.min(240, Math.round(Number(segs) || 180)));
    this.terrainSegments = n;
  }

  _buildSmoothedGrid(raw, cols, rows) {
    const out = new Float32Array(raw.length);
    for (let r = 0; r < rows; r++) {
      for (let c = 0; c < cols; c++) {
        let sum = 0;
        let wSum = 0;
        for (let dr = -1; dr <= 1; dr++) {
          const rr = Math.max(0, Math.min(rows - 1, r + dr));
          for (let dc = -1; dc <= 1; dc++) {
            const cc = Math.max(0, Math.min(cols - 1, c + dc));
            // 30m gerçek SRTM kabartmasını maksimum keskinlikte koru (sadece mikro gürültü törpülenir)
            const w = dr === 0 && dc === 0 ? 24 : dr === 0 || dc === 0 ? 1 : 0;
            sum += raw[rr * cols + cc] * w;
            wSum += w;
          }
        }
        out[r * cols + c] = sum / wSum;
      }
    }
    return out;
  }

  attachRoadIndex(roadIndex) {
    this.roadIndex = roadIndex;
  }

  _gridVal(c, r) {
    const cc = Math.max(0, Math.min(this.cols - 1, c));
    const rr = Math.max(0, Math.min(this.rows - 1, r));
    return this.smoothGrid[rr * this.cols + cc];
  }

  getRawAltitude(x, z) {
    const wb = this.worldBounds;
    const u = ((x - wb.minX) / (wb.maxX - wb.minX)) * (this.cols - 1);
    const v = ((z - wb.minZ) / (wb.maxZ - wb.minZ)) * (this.rows - 1);

    const cu = Math.max(0, Math.min(this.cols - 1.0001, u));
    const cv = Math.max(0, Math.min(this.rows - 1.0001, v));

    const c1 = Math.floor(cu);
    const r1 = Math.floor(cv);
    const fu = cu - c1;
    const fv = cv - r1;

    const rowVals = this._rowVals;
    for (let j = -1; j <= 2; j++) {
      const r = r1 + j;
      rowVals[j + 1] = catmullRom(
        this._gridVal(c1 - 1, r),
        this._gridVal(c1, r),
        this._gridVal(c1 + 1, r),
        this._gridVal(c1 + 2, r),
        fu
      );
    }
    const baseAlt = catmullRom(rowVals[0], rowVals[1], rowVals[2], rowVals[3], fv);

    // Kefli Obası gerçek Copernicus DEM düzeltmesi:
    // - Üst yol 1052287953 (arabanın geldiği yol ve (3868,1521) kavşağı) %100 GERÇEK 1.933 m kotunda YÜKSEK KALIR!
    // - Sadece onun batısındaki alt çanak (1052287955 -> Kefli tabelası -> (3782,1452) alt yol ayrımı) gerçek
    //   Copernicus kotuna (-8 m pürüzsüz geçiş) iner -> (3868,1521)'den alt ayrıma kadar KESİNTİSİZ DİK BAYIR!
    if (x > 3660 && x < 3858 && z > 1400 && z < 1555) {
      const wx = smoothstep(3660, 3765, x) * (1 - smoothstep(3815, 3858, x));
      const wz = smoothstep(1400, 1448, z) * (1 - smoothstep(1500, 1555, z));
      return baseAlt - 8.5 * wx * wz;
    }
    return baseAlt;
  }

  getRawY(x, z) {
    return this.getRawAltitude(x, z) - this.baseElevation;
  }

  /**
   * Yol yatağı düzleştirilmiş taban arazi Y değeri.
   */
  getY(x, z) {
    const rawY = this.getRawY(x, z);
    if (!this.roadIndex) return rawY;

    const blend = this.roadIndex.sampleRoadBedBlend(x, z);
    if (!blend || blend.alpha <= 0.001) return rawY;

    return rawY * (1 - blend.alpha) + blend.roadY * blend.alpha;
  }

  /**
   * Three.js arazi chunk üçgeninin (1000m / 180 = 5.55m yüksek çözünürlüklü ızgara) birebir gerçek görsel yüksekliği!
   * Çayırda veya yamaçta lastiklerin asla yeşil toprağın içine gömülmemesini matematiksel olarak garantiler.
   */
  getTriangulatedTerrainY(x, z) {
    const CHUNK = 1000;
    const SEGS = this.terrainSegments || 180;
    const wb = this.worldBounds;
    const cx = Math.floor(x / CHUNK);
    const cz = Math.floor(z / CHUNK);
    const minX = Math.max(wb.minX, cx * CHUNK);
    const maxX = Math.min(wb.maxX, (cx + 1) * CHUNK);
    const minZ = Math.max(wb.minZ, cz * CHUNK);
    const maxZ = Math.min(wb.maxZ, (cz + 1) * CHUNK);

    const w = Math.max(10, maxX - minX);
    const h = Math.max(10, maxZ - minZ);
    const segX = Math.max(6, Math.round((w / CHUNK) * SEGS));
    const segZ = Math.max(6, Math.round((h / CHUNK) * SEGS));
    const stepX = w / segX;
    const stepZ = h / segZ;

    const gx = Math.max(0, Math.min(segX - 0.0001, (x - minX) / stepX));
    const gz = Math.max(0, Math.min(segZ - 0.0001, (z - minZ) / stepZ));
    const ix = Math.floor(gx);
    const iz = Math.floor(gz);
    const fx = gx - ix;
    const fz = gz - iz;

    const x0 = minX + ix * stepX;
    const x1 = x0 + stepX;
    const z0 = minZ + iz * stepZ;
    const z1 = z0 + stepZ;

    // Three.js PlaneGeometry (-PI/2 rotateX) köşegeni: (0,0)-(0,1)-(1,0) ve (1,0)-(0,1)-(1,1)
    if (fx + fz <= 1.0) {
      const h00 = this.getTerrainMeshY(x0, z0);
      const h10 = this.getTerrainMeshY(x1, z0);
      const h01 = this.getTerrainMeshY(x0, z1);
      return h00 + (h10 - h00) * fx + (h01 - h00) * fz;
    }
    const h10 = this.getTerrainMeshY(x1, z0);
    const h01 = this.getTerrainMeshY(x0, z1);
    const h11 = this.getTerrainMeshY(x1, z1);
    return h11 + (h01 - h11) * (1 - fx) + (h10 - h11) * (1 - fz);
  }

  /**
   * Araba tekerleklerinin birebir bastığı görsel zemin yüksekliği:
   * - Yol kaplamasının üzerindeyken cam gibi pürüzsüz yol kotu (roadY + deckLift -> %0 Ruffles sarsıntısı!),
   * - Yol kenarından çıkınca aynı seviyedeki görsel çayır üçgenine (getTriangulatedTerrainY) sıfır basamakla geçiş!
   */
  getDriveY(x, z) {
    const triY = this.getTriangulatedTerrainY(x, z);
    if (!this.roadIndex) return triY;

    const blend = this.roadIndex.sampleRoadBedBlend(x, z);
    if (!blend) return triY;

    const k = blend.onDeckAlpha || 0;
    if (k <= 0.001) return triY;
    const roadDeckY = blend.roadY + blend.deckLift;
    return triY + (roadDeckY - triY) * k;
  }

  /**
   * Yeşil arazi 3D mesh köşeleri için yükseklik:
   * - Çayırda ve yol kenarında getY(x, z) ile BİREBİR AYNI (sıfır hendek, sıfır uçan ot!),
   * - Yalnızca kaplamanın tam altında -8 cm temiz açıklık bırakır.
   */
  getTerrainMeshY(x, z) {
    const rawY = this.getRawY(x, z);
    if (!this.roadIndex) return rawY;

    const blend = this.roadIndex.sampleRoadBedBlend(x, z);
    if (!blend) return rawY;

    const base = blend.alpha > 0.001 ? rawY * (1 - blend.alpha) + blend.roadY * blend.alpha : rawY;
    return base - (blend.meshDepress || 0);
  }

  getAltitude(x, z) {
    return this.getDriveY(x, z) + this.baseElevation;
  }

  getNormal(x, z, eps = 1.8) {
    const hL = this.getY(x - eps, z);
    const hR = this.getY(x + eps, z);
    const hD = this.getY(x, z + eps);
    const hU = this.getY(x, z - eps);

    const dx = (hR - hL) / (2 * eps);
    const dz = (hD - hU) / (2 * eps);
    const nx = -dx;
    const ny = 1;
    const nz = -dz;
    const invLen = 1 / Math.hypot(nx, ny, nz);
    const out = this._normOut;
    out.x = nx * invLen;
    out.y = ny * invLen;
    out.z = nz * invLen;
    return out;
  }

  isInsideBounds(x, z, margin = 0) {
    const wb = this.worldBounds;
    return (
      x >= wb.minX + margin &&
      x <= wb.maxX - margin &&
      z >= wb.minZ + margin &&
      z <= wb.maxZ - margin
    );
  }
}

export { smoothstep };
