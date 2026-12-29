/**
 * FAZ 4 — Çoklu Bölge (Beşikdüzü -> Tonya -> Erikbeli -> Kadırga) Genişletme Altyapısı
 *
 * - data/regions.json kataloğundaki tüm bölgeleri tarar; yerel önbellekte bulunanların
 *   hepsini tek bir kesintisiz 3D Trabzon dünyasında birleştirir.
 * - Yeni bir bölge (ör. tonya-erikbeli veya besikduzu-tonya) bolge-indir.bat veya
 *   fetch-region.mjs ile indirildiğinde kod değiştirmeden otomatik oyuna eklenir!
 */

import { TerrainHeightfield } from './heightfield.js';

/**
 * Birden fazla bölgenin yükseklik gridini tek bir kesintisiz arazi arayüzünde birleştirir.
 */
export class CompositeHeightfield {
  constructor(regionElevList) {
    this.fields = regionElevList.map((item) => ({
      id: item.id,
      hf: new TerrainHeightfield(item.elevData),
      bounds: item.elevData.worldBounds,
    }));

    // Birleşik dünya sınırları ve ortak taban rakımı
    let minX = Infinity;
    let maxX = -Infinity;
    let minZ = Infinity;
    let maxZ = -Infinity;
    let minElev = Infinity;
    let maxElev = -Infinity;

    for (const f of this.fields) {
      if (f.bounds.minX < minX) minX = f.bounds.minX;
      if (f.bounds.maxX > maxX) maxX = f.bounds.maxX;
      if (f.bounds.minZ < minZ) minZ = f.bounds.minZ;
      if (f.bounds.maxZ > maxZ) maxZ = f.bounds.maxZ;
      if (f.hf.minElevation < minElev) minElev = f.hf.minElevation;
      if (f.hf.maxElevation > maxElev) maxElev = f.hf.maxElevation;
    }

    this.baseElevation = Math.floor(minElev / 100) * 100;
    for (const f of this.fields) {
      f.hf.baseElevation = this.baseElevation;
    }

    this.worldBounds = {
      minX,
      maxX,
      minZ,
      maxZ,
      width: maxX - minX,
      height: maxZ - minZ,
    };
    this.minElevation = minElev;
    this.maxElevation = maxElev;
    this.roadIndex = null;
  }

  attachRoadIndex(roadIndex) {
    this.roadIndex = roadIndex;
    for (const f of this.fields) {
      f.hf.attachRoadIndex(roadIndex);
    }
  }

  setTerrainSegments(segs) {
    for (const f of this.fields) {
      f.hf.setTerrainSegments?.(segs);
    }
  }

  _pickField(x, z) {
    if (this.fields.length === 1) return this.fields[0].hf;

    // Birden fazla bölge varsa (ör. Tonya + Erikbeli), noktanın içine düştüğü bölgeyi seç;
    // kesişim bandında sınırından en uzakta olan bölgeye öncelik ver
    let best = this.fields[0].hf;
    let bestScore = -Infinity;

    for (const f of this.fields) {
      const b = f.bounds;
      const dx = Math.min(x - b.minX, b.maxX - x);
      const dz = Math.min(z - b.minZ, b.maxZ - z);
      const insideMargin = Math.min(dx, dz);
      if (insideMargin > bestScore) {
        bestScore = insideMargin;
        best = f.hf;
      }
    }
    return best;
  }

  getRawAltitude(x, z) {
    return this._pickField(x, z).getRawAltitude(x, z);
  }

  getRawY(x, z) {
    return this._pickField(x, z).getRawY(x, z);
  }

  getY(x, z) {
    return this._pickField(x, z).getY(x, z);
  }

  getDriveY(x, z) {
    return this._pickField(x, z).getDriveY(x, z);
  }

  getTerrainMeshY(x, z) {
    return this._pickField(x, z).getTerrainMeshY(x, z);
  }

  getTriangulatedTerrainY(x, z) {
    return this._pickField(x, z).getTriangulatedTerrainY(x, z);
  }

  getAltitude(x, z) {
    return this._pickField(x, z).getAltitude(x, z);
  }

  getNormal(x, z, eps = 1.8) {
    return this._pickField(x, z).getNormal(x, z, eps);
  }

  isInsideBounds(x, z, margin = 0) {
    for (const f of this.fields) {
      if (f.hf.isInsideBounds(x, z, margin)) return true;
    }
    return false;
  }
}

/**
 * Katalogdaki tüm yerel önbellekli bölgeleri yükler ve tek dünyada birleştirir.
 * İndirilmemiş (planned) bölgeleri de durum listesinde raporlar.
 */
export async function loadCachedWorldRegions(catalog) {
  const regionStatuses = [];
  const loadedRegions = [];

  for (const reg of catalog.regions) {
    const osmUrl = `./data/regions/${reg.id}/osm.json`;
    const elevUrl = `./data/regions/${reg.id}/elevation.json`;
    const customUrl = `./data/regions/${reg.id}/custom.json`;
    const satTruthUrl = `./data/regions/${reg.id}/satellite_truth.json`;
    const forestUrl = `./data/regions/${reg.id}/forest.json`;
    const waterwaysUrl = `./data/regions/${reg.id}/waterways.json`;

    try {
      const [osmRes, elevRes] = await Promise.all([
        fetch(osmUrl),
        fetch(elevUrl),
      ]);

      if (!osmRes.ok || !elevRes.ok) {
        regionStatuses.push({
          ...reg,
          cached: false,
        });
        continue;
      }

      const [osmData, elevData] = await Promise.all([osmRes.json(), elevRes.json()]);

      // 1. Uydu görüntüsünden doğrulanmış gerçek evler ve eksik oba yolları (satellite_truth.json)
      let satTruth = null;
      try {
        const satRes = await fetch(satTruthUrl);
        if (satRes.ok) satTruth = await satRes.json();
      } catch {}

      if (satTruth) {
        if (Array.isArray(satTruth.roads)) {
          osmData.roads.push(...satTruth.roads);
        }
        if (Array.isArray(satTruth.buildings)) {
          osmData.buildings.push(...satTruth.buildings);
        }
        if (Array.isArray(satTruth.gardens)) {
          osmData.gardens = (osmData.gardens || []).concat(satTruth.gardens);
        }
      }

    // 2. Uydu görüntüsünden çıkarılan gerçek orman yoğunluk haritası (forest.json)
      let forestData = null;
      try {
        const fRes = await fetch(forestUrl);
        if (fRes.ok) forestData = await fRes.json();
      } catch {}

      const waterwaysData = null;

      // 3. Kullanıcının 2D düzenleyicide eklediği özel ev/yol/oba (ör. Kefli Obası) verileri
      let customData = null;
      try {
        const customRes = await fetch(customUrl, { cache: 'no-store' });
        if (customRes.ok) customData = await customRes.json();
      } catch {}

      // 3b. Doğrulanmış tüm aktif yayla ve obalar kataloğu (Google Maps + Overture 2026 + Copernicus)
      let yaylaCatalog = null;
      try {
        const yRes = await fetch(`./data/regions/${reg.id}/yaylas_and_obas.json`, { cache: 'no-store' });
        if (yRes.ok) yaylaCatalog = await yRes.json();
      } catch {}

      if (yaylaCatalog && Array.isArray(yaylaCatalog.places)) {
        osmData.places = osmData.places || [];
        for (const yp of yaylaCatalog.places) {
          if (!yp.drivable || (yp.category !== 'yayla' && yp.category !== 'oba')) continue;
          const dup = osmData.places.some(
            (ex) =>
              ex.name &&
              (ex.name.toLowerCase() === yp.name.toLowerCase() ||
                Math.hypot((ex.x || 0) - yp.x, (ex.z || 0) - yp.z) < 160)
          );
          if (dup) continue;
          osmData.places.push({
            id: `yayla_${yp.id}`,
            name: yp.name,
            kind: yp.category === 'oba' ? 'oba' : 'yayla',
            priority: yp.priority || 2,
            elevMeters: yp.elevMeters,
            roadSpawn: yp.roadSpawn || null,
            lat: yp.lat,
            lon: yp.lon,
            x: yp.x,
            z: yp.z,
          });
        }
      }

      if (customData) {
        if (customData.roadOverrides) {
          osmData.roads = (osmData.roads || []).filter((r) => customData.roadOverrides[String(r.id)] !== 'delete');
          for (const r of osmData.roads) {
            const ov = customData.roadOverrides[String(r.id)];
            if (ov === 'asphalt' || ov === 'dirt') {
              r.category = ov;
              r.width = ov === 'asphalt' ? 8.4 : 4.8;
            }
          }
        }
        // Kadırga Yaylası'na içeri dönülen geçitte (9301, 1412) beton biter, toprak/çakıl devam eder (1052288699 split)
        const splitOut = [];
        for (const r of osmData.roads || []) {
          if (String(r.id) === '1052288699' && r.category === 'asphalt' && r.points.length > 10) {
            let splitIdx = -1;
            let bestD = Infinity;
            for (let i = 1; i < r.points.length - 1; i++) {
              const d = Math.hypot(r.points[i][0] - 9301.4, r.points[i][1] - 1411.8);
              if (d < bestD) { bestD = d; splitIdx = i; }
            }
            if (splitIdx > 1 && splitIdx < r.points.length - 2) {
              splitOut.push({
                ...r,
                id: '1052288699_dirt_se',
                category: 'dirt',
                width: 4.6,
                points: r.points.slice(0, splitIdx + 1),
              });
              splitOut.push({
                ...r,
                id: '1052288699_concrete_nw',
                category: 'asphalt',
                width: 8.4,
                points: r.points.slice(splitIdx),
              });
              continue;
            }
          }
          splitOut.push(r);
        }
        osmData.roads = splitOut;

        if (Array.isArray(customData.roads)) {
          osmData.roads.push(...customData.roads);
        }
        if (Array.isArray(customData.buildings)) {
          osmData.buildings.push(...customData.buildings);
        }
        if (Array.isArray(customData.places)) {
          osmData.places.push(...customData.places);
        }
      }

      loadedRegions.push({ reg, osmData, elevData, customData, forestData, waterwaysData });
      regionStatuses.push({
        ...reg,
        cached: true,
        stats: osmData.stats,
        minElevation: elevData.minElevation,
        maxElevation: elevData.maxElevation,
      });
    } catch {
      regionStatuses.push({
        ...reg,
        cached: false,
      });
    }
  }

  if (loadedRegions.length === 0) {
    throw new Error('Yerel önbellekte yüklü hiçbir bölge verisi bulunamadı.');
  }

  // Tüm yüklü bölgelerin yollarını, binalarını, obalarını ve yer adlarını tekilleştirerek birleştir
  const seenRoads = new Set();
  const seenBuildings = new Set();
  const seenZones = new Set();
  const seenPlaces = new Set();

  const mergedOsm = {
    regionId: loadedRegions.map((r) => r.reg.id).join('+'),
    regionName: loadedRegions.map((r) => r.reg.name).join(' + '),
    worldOrigin: catalog.worldOrigin,
    chunkSizeMeters: catalog.chunkSizeMeters || 2000,
    roads: [],
    buildings: [],
    gardens: [],
    obaZones: [],
    places: [],
    waterways: [],
  };

  for (const { osmData, waterwaysData } of loadedRegions) {
    if (waterwaysData && Array.isArray(waterwaysData.streams)) {
      mergedOsm.waterways.push(...waterwaysData.streams);
    }
    for (const r of osmData.roads || []) {
      const k = String(r.id);
      if (seenRoads.has(k)) continue;
      seenRoads.add(k);
      mergedOsm.roads.push(r);
    }
    for (const b of osmData.buildings || []) {
      const k = String(b.id);
      if (seenBuildings.has(k)) continue;
      seenBuildings.add(k);
      mergedOsm.buildings.push(b);
    }
    for (const z of osmData.obaZones || []) {
      const k = String(z.id);
      if (seenZones.has(k)) continue;
      seenZones.add(k);
      mergedOsm.obaZones.push(z);
    }
    for (const p of osmData.places || []) {
      const k = String(p.id);
      if (seenPlaces.has(k)) continue;
      seenPlaces.add(k);
      mergedOsm.places.push(p);
    }
    for (const g of osmData.gardens || []) {
      mergedOsm.gardens.push(g);
    }
  }

  const compositeHeightfield = new CompositeHeightfield(
    loadedRegions.map((r) => ({ id: r.reg.id, elevData: r.elevData }))
  );

  // Hızlı ışınlanma noktaları (yüklü bölgelerdeki önemli yaylalar, camiler, oteller ve ilçeler)
  const teleportPoints = [];
  const addedTpNames = new Set();

  for (const { reg } of loadedRegions) {
    for (const kp of reg.keyPoints || []) {
      if (addedTpNames.has(kp.name)) continue;
      addedTpNames.add(kp.name);
      teleportPoints.push({
        name: kp.name,
        lat: kp.lat,
        lon: kp.lon,
        spawnPose: kp.spawnPose || null,
        regionId: reg.id,
        primary: true,
      });
    }
    if (reg.spawnPoint && !addedTpNames.has(reg.spawnPoint.name)) {
      addedTpNames.add(reg.spawnPoint.name);
      teleportPoints.push({
        name: reg.spawnPoint.name,
        lat: reg.spawnPoint.lat,
        lon: reg.spawnPoint.lon,
        regionId: reg.id,
        primary: true,
      });
    }
  }

  for (const p of mergedOsm.places) {
    if (!p.name || addedTpNames.has(p.name)) continue;
    // Aynı koordinat yakınında (160m) zaten bir ana nokta varsa tekrar ekleme
    const nearPrimary = teleportPoints.some(
      (tp) => tp.spawnPose && Math.hypot(tp.spawnPose.x - p.x, tp.spawnPose.z - p.z) < 160
    );
    if (nearPrimary && (p.priority || 2) > 1) continue;
    addedTpNames.add(p.name);
    teleportPoints.push({
      name: p.name,
      lat: p.lat,
      lon: p.lon,
      x: p.x,
      z: p.z,
      elevMeters: p.elevMeters || null,
      spawnPose: p.roadSpawn
        ? { x: p.roadSpawn.x, z: p.roadSpawn.z, yaw: p.roadSpawn.yaw }
        : null,
      primary: p.priority === 1 || p.kind === 'town',
    });
  }

  // Uydu orman yoğunluğu sorgulayıcısı (0..1 arası gerçek orman yoğunluğu)
  const forestMaps = loadedRegions.filter((r) => r.forestData).map((r) => r.forestData);
  const forestSampler = {
    hasData: forestMaps.length > 0,
    sampleDensity(x, z) {
      for (const fm of forestMaps) {
        const wb = fm.worldBounds;
        if (x < wb.minX || x > wb.maxX || z < wb.minZ || z > wb.maxZ) continue;
        const u = ((x - wb.minX) / (wb.maxX - wb.minX)) * (fm.cols - 1);
        const v = ((z - wb.minZ) / (wb.maxZ - wb.minZ)) * (fm.rows - 1);
        const c0 = Math.max(0, Math.min(fm.cols - 1, Math.floor(u)));
        const r0 = Math.max(0, Math.min(fm.rows - 1, Math.floor(v)));
        const c1 = Math.min(fm.cols - 1, c0 + 1);
        const r1 = Math.min(fm.rows - 1, r0 + 1);
        const fu = u - c0;
        const fv = v - r0;
        const g = fm.grid;
        const h00 = g[r0 * fm.cols + c0];
        const h10 = g[r0 * fm.cols + c1];
        const h01 = g[r1 * fm.cols + c0];
        const h11 = g[r1 * fm.cols + c1];
        const top = h00 + (h10 - h00) * fu;
        const bot = h01 + (h11 - h01) * fu;
        return (top + (bot - top) * fv) / 100;
      }
      return -1; // Bu bölge için uydu orman haritası yok
    },
  };

  return {
    mergedOsm,
    heightfield: compositeHeightfield,
    forestSampler,
    regionStatuses,
    loadedRegions,
    teleportPoints,
  };
}
