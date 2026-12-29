/**
 * Ortak coğrafi koordinat dönüşüm ve chunk (bölge parçası) hesaplama modülü.
 * Hem veri çekme scripti (Node.js) hem de tarayıcıdaki 3D oyun aynı matematiği kullanır.
 *
 * Koordinat kuralı (Three.js sağ el kuralı, Y-yukarı):
 *   +X = Doğu (metre)
 *   +Y = Yükseklik / Rakım (metre)
 *   -Z = Kuzey (metre), +Z = Güney (metre)
 */

export const METERS_PER_DEG_LAT = 111320;

export function metersPerDegLon(originLat) {
  return METERS_PER_DEG_LAT * Math.cos((originLat * Math.PI) / 180);
}

/**
 * Enlem/boylamı sabit dünya başlangıç noktasına göre 3D (x, z) metresine çevirir.
 */
export function latLonToWorld(lat, lon, origin) {
  const x = (lon - origin.lon) * metersPerDegLon(origin.lat);
  const z = -(lat - origin.lat) * METERS_PER_DEG_LAT;
  return { x, z };
}

/**
 * 3D (x, z) metresini tekrar enlem/boylama çevirir.
 */
export function worldToLatLon(x, z, origin) {
  const lat = origin.lat - z / METERS_PER_DEG_LAT;
  const lon = origin.lon + x / metersPerDegLon(origin.lat);
  return { lat, lon };
}

/**
 * Bir dikdörtgen enlem/boylam alanını (bounds) dünya metre sınırlarına çevirir.
 */
export function boundsToWorldRect(bounds, origin) {
  const nw = latLonToWorld(bounds.north, bounds.west, origin);
  const se = latLonToWorld(bounds.south, bounds.east, origin);
  return {
    minX: nw.x,
    maxX: se.x,
    minZ: nw.z, // Kuzey (-Z)
    maxZ: se.z, // Güney (+Z)
    width: se.x - nw.x,
    height: se.z - nw.z,
  };
}

/**
 * Verilen (x, z) noktasının hangi chunk (kare bölge) içinde olduğunu döndürür.
 */
export function getChunkCoords(x, z, chunkSize = 2000) {
  const cx = Math.floor(x / chunkSize);
  const cz = Math.floor(z / chunkSize);
  return { cx, cz, key: `${cx}_${cz}` };
}

/**
 * Yükseklik gridinden herhangi bir (x, z) noktası için yumuşatılmış (bilinear) rakım hesaplar.
 * Grid satır sırası: row 0 = Kuzey (minZ), row rows-1 = Güney (maxZ), col 0 = Batı (minX).
 */
export function sampleElevation(elevationData, x, z) {
  const { worldBounds, cols, rows, grid } = elevationData;
  const u = ((x - worldBounds.minX) / (worldBounds.maxX - worldBounds.minX)) * (cols - 1);
  const v = ((z - worldBounds.minZ) / (worldBounds.maxZ - worldBounds.minZ)) * (rows - 1);

  const clampedU = Math.max(0, Math.min(cols - 1, u));
  const clampedV = Math.max(0, Math.min(rows - 1, v));

  const c0 = Math.floor(clampedU);
  const r0 = Math.floor(clampedV);
  const c1 = Math.min(cols - 1, c0 + 1);
  const r1 = Math.min(rows - 1, r0 + 1);

  const fu = clampedU - c0;
  const fv = clampedV - r0;

  const h00 = grid[r0 * cols + c0];
  const h10 = grid[r0 * cols + c1];
  const h01 = grid[r1 * cols + c0];
  const h11 = grid[r1 * cols + c1];

  const top = h00 + (h10 - h00) * fu;
  const bottom = h01 + (h11 - h01) * fu;
  return top + (bottom - top) * fv;
}
