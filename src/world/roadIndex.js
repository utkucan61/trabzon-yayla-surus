/**
 * PRO PAKET 1 — Profesyonel Karadeniz Yol Mühendisliği & Mekansal İndeks
 *
 * - Kopuk oba yolu uçlarını (1.2m - 55m) çift geçişle eksiksiz en yakın yola bağlar.
 * - Ham OSM verisindeki 75 adet sert 90° kırık virajı 2 geçişli Chaikin eğri yumuşatmasıyla
 *   akıcı gerçek dağ virajlarına dönüştürür (uç noktalar sabit kalır -> kavşak kopmaz).
 * - Rahat sürüş genişlikleri: Beton Yayla Yolu 8.2m–8.8m, Toprak Oba Yolu 5.0m–5.4m.
 * - Dik yamaçlarda arazi üçgenlerinin toprak/beton yolu kesmesini önler, aynı zamanda
 *   yol kenarından çıkınca aracın doğrudan görsel çayıra inmesini sağlar.
 */

import { smoothstep } from './heightfield.js';

const CELL_SIZE = 54; // metre

/**
 * Gerçek 1:1 Ölçekli Merkezkaç (Centripetal) Catmull-Rom Eğri Motoru:
 * - Eski Chaikin yönteminin aksine virajları İÇERİ KISALTMAZ!
 * - Gerçek OSM/GPS noktalarının TAM ÜSTÜNDEN geçerek her keskin virajı
 *   gerçek dünya uzunluğunda ve pürüzsüz dağ kıvrımına dönüştürür.
 */
function cleanAndSmoothCurve(points, minSpacing = 4.0) {
  if (points.length < 3) return points.map((p) => [p[0], p[1]]);

  // 1. Yalnızca mikro 3.5m altı üst üste binmiş gürültü düğümlerini temizle (uçları koru)
  const pts = [[points[0][0], points[0][1]]];
  for (let i = 1; i < points.length - 1; i++) {
    const prev = pts[pts.length - 1];
    if (Math.hypot(points[i][0] - prev[0], points[i][1] - prev[1]) >= minSpacing) {
      pts.push([points[i][0], points[i][1]]);
    }
  }
  pts.push([points[points.length - 1][0], points[points.length - 1][1]]);
  if (pts.length < 3) return pts;

  // 2. Centripetal Catmull-Rom (alpha=0.5): tüm gerçek GPS noktalarından BİREBİR geçer,
  //    hiçbir virajı kesmez/kısaltmaz ve salınım (overshoot) yapmaz!
  const out = [pts[0]];
  const alpha = 0.5;
  const distPow = (a, b) => Math.pow(Math.max(0.01, Math.hypot(b[0] - a[0], b[1] - a[1])), alpha);

  for (let i = 0; i < pts.length - 1; i++) {
    const p0 = pts[Math.max(0, i - 1)];
    const p1 = pts[i];
    const p2 = pts[i + 1];
    const p3 = pts[Math.min(pts.length - 1, i + 2)];

    const segDist = Math.hypot(p2[0] - p1[0], p2[1] - p1[1]);
    if (segDist < 1.0) continue;

    // 6.5m adımda pürüzsüz eğri örneklemesi
    const steps = Math.max(1, Math.min(12, Math.ceil(segDist / 6.5)));
    if (steps === 1 || i === 0 && i === pts.length - 2) {
      out.push(p2);
      continue;
    }

    const t0 = 0;
    const t1 = t0 + (p0 === p1 ? 1.0 : distPow(p0, p1));
    const t2 = t1 + distPow(p1, p2);
    const t3 = t2 + (p2 === p3 ? 1.0 : distPow(p2, p3));

    const lerpPt = (a, b, ta, tb, t) => {
      const denom = tb - ta;
      const w = denom > 1e-5 ? (t - ta) / denom : 0;
      return [a[0] + (b[0] - a[0]) * w, a[1] + (b[1] - a[1]) * w];
    };

    for (let s = 1; s <= steps; s++) {
      if (s === steps) {
        out.push(p2);
        continue;
      }
      const t = t1 + ((t2 - t1) * s) / steps;
      const a1 = lerpPt(p0, p1, t0, t1, t);
      const a2 = lerpPt(p1, p2, t1, t2, t);
      const a3 = lerpPt(p2, p3, t2, t3, t);
      const b1 = lerpPt(a1, a2, t0, t2, t);
      const b2 = lerpPt(a2, a3, t1, t3, t);
      out.push(lerpPt(b1, b2, t1, t2, t));
    }
  }
  return out;
}

function resamplePolyline(points, maxStep = 7) {
  if (!points || points.length === 0) return [];
  const out = [[points[0][0], points[0][1]]];
  for (let i = 0; i < points.length - 1; i++) {
    const [x0, z0] = points[i];
    const [x1, z1] = points[i + 1];
    const dist = Math.hypot(x1 - x0, z1 - z0);
    if (dist < 0.05) continue;
    const steps = Math.max(1, Math.ceil(dist / maxStep));
    for (let s = 1; s <= steps; s++) {
      const t = s / steps;
      out.push([x0 + (x1 - x0) * t, z0 + (z1 - z0) * t]);
    }
  }
  return out;
}

function pointToSegment(px, pz, x0, z0, x1, z1) {
  const dx = x1 - x0;
  const dz = z1 - z0;
  const lenSq = dx * dx + dz * dz;
  let t = 0;
  if (lenSq > 1e-6) {
    t = Math.max(0, Math.min(1, ((px - x0) * dx + (pz - z0) * dz) / lenSq));
  }
  const cx = x0 + t * dx;
  const cz = z0 + t * dz;
  const distSq = (px - cx) * (px - cx) + (pz - cz) * (pz - cz);
  return { t, cx, cz, distSq };
}

function junctionKey(x, z) {
  return `${Math.round(x * 0.5)}_${Math.round(z * 0.5)}`;
}

/**
 * Yalnızca gerçekten kopuk OSM kavşak uçlarını (1.2m - 14m) en yakın yola bağlar.
 * 14m'den uzak gerçek çıkmaz oba yollarına DOKUNMAZ (olmayan yol uydurmaz!).
 */
function stitchDisconnectedRoadEndpoints(rawRoads) {
  const cloned = rawRoads
    .filter((r) => r.points && r.points.length >= 2)
    .map((r) => ({
      ...r,
      points: r.points.map((p) => [p[0], p[1]]),
    }));

  // Yalnızca gerçek kopuk OSM düğümlerini (1.2m - 6.0m) birleştirir;
  // 6m'den uzak hiçbir yere hayalet bağlantı yolu uydurmaz!
  const MAX_GAP = 6.0;
  const MAX_GAP_SQ = MAX_GAP * MAX_GAP;
  let stitchedCount = 0;

  for (let pass = 0; pass < 1; pass++) {
    const allSegs = [];
    for (let rIdx = 0; rIdx < cloned.length; rIdx++) {
      // Çimen içi lastik izi (grass_track) kendi doğal sonlandığı yerde durur, zorla birleştirilmez!
      if (cloned[rIdx].category === 'grass_track') continue;
      const pts = cloned[rIdx].points;
      const isMain = cloned[rIdx].category === 'asphalt';
      for (let i = 0; i < pts.length - 1; i++) {
        allSegs.push({
          rIdx,
          isMain,
          x0: pts[i][0],
          z0: pts[i][1],
          x1: pts[i + 1][0],
          z1: pts[i + 1][1],
        });
      }
    }

    for (let rIdx = 0; rIdx < cloned.length; rIdx++) {
      // Çimen içi lastik izi (grass_track) kendi doğal sonlandığı yerde durur, zorla birleştirilmez!
      if (cloned[rIdx].category === 'grass_track') continue;
      const pts = cloned[rIdx].points;
      for (const isStart of [true, false]) {
        const endPt = isStart ? pts[0] : pts[pts.length - 1];
        const [ex, ez] = endPt;

        let bestWeighted = MAX_GAP_SQ;
        let bestPt = null;
        let alreadyConnected = false;

        for (let s = 0; s < allSegs.length; s++) {
          const seg = allSegs[s];
          if (seg.rIdx === rIdx) continue;
          const minX = Math.min(seg.x0, seg.x1) - MAX_GAP;
          const maxX = Math.max(seg.x0, seg.x1) + MAX_GAP;
          if (ex < minX || ex > maxX) continue;
          const minZ = Math.min(seg.z0, seg.z1) - MAX_GAP;
          const maxZ = Math.max(seg.z0, seg.z1) + MAX_GAP;
          if (ez < minZ || ez > maxZ) continue;

          const res = pointToSegment(ex, ez, seg.x0, seg.z0, seg.x1, seg.z1);
          if (res.distSq < 1.44) {
            alreadyConnected = true;
            break;
          }
          const wDist = seg.isMain ? res.distSq * 0.82 : res.distSq;
          if (res.distSq < MAX_GAP_SQ && wDist < bestWeighted) {
            bestWeighted = wDist;
            bestPt = [res.cx, res.cz];
          }
        }

        if (!alreadyConnected && bestPt) {
          if (isStart) pts.unshift(bestPt);
          else pts.push(bestPt);
          stitchedCount++;
        }
      }
    }
  }

  return { roads: cloned, stitchedCount };
}

function getComfortableRoadWidth(rawRoad) {
  if (rawRoad.category === 'asphalt') {
    if (rawRoad.hw === 'primary' || rawRoad.hw === 'secondary') return 8.8;
    return 8.4; // Rahat çift şeritli Karadeniz beton yayla yolu (dönemeçlerde ekstra genişler!)
  }
  if (rawRoad.category === 'grass_track') {
    return rawRoad.width && rawRoad.width >= 2.2 && rawRoad.width <= 3.6 ? rawRoad.width : 3.0;
  }
  if (rawRoad.width && rawRoad.width >= 4.0 && rawRoad.width <= 5.4) return rawRoad.width;
  if (rawRoad.hw === 'residential') return 5.0; // Rahat Karadeniz oba yolu
  return 4.5; // Toprak yayla/orman yolu
}

function isKefliSteepSlope(x, z) {
  return x >= 3460 && x <= 4020 && z >= 1210 && z <= 1760;
}

export class RoadIndex {
  constructor(osmData, heightfield) {
    this.roads = [];
    this.segments = [];
    this.grid = new Map();

    // 0. ÖNCE tüm yolların keskin 90° virajlarını yumuşat (böylece birleşen uçlar sonra kaymaz!)
    const smoothedRaw = (osmData.roads || [])
      .filter((r) => r.points && r.points.length >= 2)
      .map((r) => ({
        ...r,
        points: cleanAndSmoothCurve(r.points, 5.5, 3),
      }));

    // 1. SONRA yumuşatılmış yollar üstünde kopuk tüm yol uçlarını (1.2m - 52m) sıfır boşlukla birleştir
    const { roads: stitchedRoads, stitchedCount } = stitchDisconnectedRoadEndpoints(smoothedRaw);
    this.stitchedEndpointCount = stitchedCount;

    // 2. 7m adımlı örnekleme + ham yükseklik
    const draftRoads = [];
    for (const rawRoad of stitchedRoads) {
      const pts2d = resamplePolyline(rawRoad.points, 7);
      if (pts2d.length < 2) continue;

      const ys = pts2d.map(([x, z]) => heightfield.getRawY(x, z));
      const segLens = [];
      for (let i = 0; i < pts2d.length - 1; i++) {
        segLens.push(Math.hypot(pts2d[i + 1][0] - pts2d[i][0], pts2d[i + 1][1] - pts2d[i][1]));
      }
      draftRoads.push({
        rawRoad,
        pts2d,
        ys,
        segLens,
        isMain: rawRoad.category === 'asphalt',
      });
    }

    // 2. Evrensel Kavşak & T-Kavşak Yükseklik Kilidi (TÜM beton + toprak yol düğümleri ve segment temasları!)
    //    Eski kodda sadece beton yolların ara düğümleri indekslendiği için iki toprak yolun T-kavşağında
    //    (ör. Kefli Obası 1052287953 <-> 1052287955) üst yol alt yolun üstünden köprü/uçurum gibi geçiyordu.
    const junctionRefs = new Map();
    for (let rIdx = 0; rIdx < draftRoads.length; rIdx++) {
      const dr = draftRoads[rIdx];
      if (dr.rawRoad.category === 'grass_track') continue;
      for (let ptIdx = 0; ptIdx < dr.pts2d.length; ptIdx++) {
        const [x, z] = dr.pts2d[ptIdx];
        const key = junctionKey(x, z);
        let list = junctionRefs.get(key);
        if (!list) {
          list = [];
          junctionRefs.set(key, list);
        }
        const isEnd = ptIdx === 0 || ptIdx === dr.pts2d.length - 1;
        list.push({ rIdx, ptIdx, isMain: dr.isMain, isEnd });
      }
    }

    // 2b. Uç-Segment T-Kavşak Kilidi: herhangi bir yolun ucu başka bir yolun ara segmentine <= 4.5 m
    //     mesafede bağlanıyorsa (düğüm 7 m aralığında tam çakışmasa bile!) tam segment kotuna kilitlenir!
    const tJunctions = [];
    const roadBBoxes = draftRoads.map((dr) => {
      let minX = Infinity, maxX = -Infinity, minZ = Infinity, maxZ = -Infinity;
      for (const [x, z] of dr.pts2d) {
        if (x < minX) minX = x;
        if (x > maxX) maxX = x;
        if (z < minZ) minZ = z;
        if (z > maxZ) maxZ = z;
      }
      return { minX, maxX, minZ, maxZ };
    });

    const T_SNAP_MAX = 5.5;
    const T_SNAP_SQ = T_SNAP_MAX * T_SNAP_MAX;
    for (let cIdx = 0; cIdx < draftRoads.length; cIdx++) {
      const cdr = draftRoads[cIdx];
      if (cdr.rawRoad.category === 'grass_track' || cdr.pts2d.length < 2) continue;
      for (const isStart of [true, false]) {
        const cPtIdx = isStart ? 0 : cdr.pts2d.length - 1;
        const [ex, ez] = cdr.pts2d[cPtIdx];
        let best = null;
        let bestScore = T_SNAP_SQ;

        for (let hIdx = 0; hIdx < draftRoads.length; hIdx++) {
          if (hIdx === cIdx) continue;
          const hdr = draftRoads[hIdx];
          if (hdr.rawRoad.category === 'grass_track' || hdr.pts2d.length < 2) continue;
          // Beton bir yol asla toprak yola boyun eğmez
          if (cdr.isMain && !hdr.isMain) continue;
          const bb = roadBBoxes[hIdx];
          if (ex < bb.minX - T_SNAP_MAX || ex > bb.maxX + T_SNAP_MAX || ez < bb.minZ - T_SNAP_MAX || ez > bb.maxZ + T_SNAP_MAX) continue;

          for (let s = 0; s < hdr.pts2d.length - 1; s++) {
            const res = pointToSegment(ex, ez, hdr.pts2d[s][0], hdr.pts2d[s][1], hdr.pts2d[s + 1][0], hdr.pts2d[s + 1][1]);
            if (res.distSq >= T_SNAP_SQ) continue;
            // Beton ana yol veya devam eden ara segment (T-kavşak gövdesi) öncelikli
            const isMidHit = (s > 0 || res.t > 0.15) && (s < hdr.pts2d.length - 2 || res.t < 0.85);
            const weight = hdr.isMain ? 0.55 : isMidHit ? 0.78 : 1.0;
            const score = res.distSq * weight;
            if (score < bestScore) {
              bestScore = score;
              best = {
                childIdx: cIdx,
                childPtIdx: cPtIdx,
                isStart,
                hostIdx: hIdx,
                hostSegI: s,
                hostT: res.t,
                hostIsMain: hdr.isMain,
                isMidHit,
              };
            }
          }
        }

        if (best) tJunctions.push(best);
      }
    }

    const syncJunctions = () => {
      for (const refs of junctionRefs.values()) {
        if (refs.length < 2) continue;
        let sum = 0;
        let wSum = 0;
        for (const ref of refs) {
          // Beton ana yol (20:1) > devam eden toprak gövde (4:1) > bağlanan toprak yol ucu (1:1)
          const w = ref.isMain ? 20.0 : !ref.isEnd ? 4.0 : 1.0;
          sum += draftRoads[ref.rIdx].ys[ref.ptIdx] * w;
          wSum += w;
        }
        const avg = sum / wSum;
        for (const ref of refs) {
          draftRoads[ref.rIdx].ys[ref.ptIdx] = avg;
        }
      }

      // Tüm T-kavşak uçlarını ana/gövde yolun birebir interpolasyon kotuna (0.000 m fark!) kilitle
      for (const tj of tJunctions) {
        const child = draftRoads[tj.childIdx];
        const host = draftRoads[tj.hostIdx];
        const hostY = host.ys[tj.hostSegI] * (1 - tj.hostT) + host.ys[tj.hostSegI + 1] * tj.hostT;
        if (tj.hostIsMain || tj.isMidHit) {
          child.ys[tj.childPtIdx] = hostY;
        } else {
          const avg = (child.ys[tj.childPtIdx] + hostY) * 0.5;
          child.ys[tj.childPtIdx] = avg;
          host.ys[tj.hostSegI] = host.ys[tj.hostSegI] * 0.7 + avg * 0.3;
          host.ys[tj.hostSegI + 1] = host.ys[tj.hostSegI + 1] * 0.7 + avg * 0.3;
        }
      }
    };

    // 3. Profesyonel Boyuna Yol Tesviyesi:
    //    - SRTM 30m radar/ağaç gürültüsünden doğan yapay pütür & absürt dik/çukur sıçramalarını temizler!
    //    - Gerçek makro dağ eğimini (dik yer gerçekçi dik, orta yer orta, düz yer düz) korur!
    //    - Kefli Obası içi ve özellikle uçurum gibi dik U-dönüş virajı (1052287955 / 1052287956 / 1052287957)
    //      düğüm bazlı korunur (gerçek %30-%42 eğim asla düzleştirilmez!).
    const PASSES = 22;
    for (let pass = 0; pass < PASSES; pass++) {
      for (const dr of draftRoads) {
        const ys = dr.ys;
        const n = ys.length;
        if (n < 3) continue;

        const pts = dr.pts2d;

        // Düğüm bazlı yumuşatma: Kefli Obası içi toprak yollarda yalnızca ilk 2 geçişte mikro pütür alınır!
        const next = ys.slice();
        for (let i = 1; i < n - 1; i++) {
          const inKefliPt = !dr.isMain && isKefliSteepSlope(pts[i][0], pts[i][1]);
          const doSmoothPt = dr.isMain ? pass < 10 : inKefliPt ? pass < 2 : pass < 5;
          if (!doSmoothPt) continue;
          const wSide = dr.isMain ? 0.22 : inKefliPt ? 0.11 : 0.16;
          const wMid = 1 - wSide * 2;
          next[i] = ys[i - 1] * wSide + ys[i] * wMid + ys[i + 1] * wSide;
        }
        for (let i = 1; i < n - 1; i++) ys[i] = next[i];

        // Gerçekçi Karadeniz yol eğimi sınırları (gerçek 30m SRTM verisiyle birebir uyumlu!):
        // Beton ana yol: max %17.5 (30% radar sıçraması biter), normal dağ toprak yolu: max %36, Kefli dik bayır: max %46!
        for (let i = 0; i < n - 1; i++) {
          const len = dr.segLens[i];
          if (len < 0.5) continue;
          const inKefliSeg =
            !dr.isMain &&
            (isKefliSteepSlope(pts[i][0], pts[i][1]) || isKefliSteepSlope(pts[i + 1][0], pts[i + 1][1]));
          const maxGrade = dr.isMain ? 0.175 : inKefliSeg ? 0.46 : 0.36;
          const dy = ys[i + 1] - ys[i];
          const maxDy = len * maxGrade;
          if (Math.abs(dy) > maxDy) {
            const excess = (Math.abs(dy) - maxDy) * 0.5 * Math.sign(dy);
            ys[i] += excess;
            ys[i + 1] -= excess;
          }
        }
        for (let i = n - 2; i >= 0; i--) {
          const len = dr.segLens[i];
          if (len < 0.5) continue;
          const inKefliSeg =
            !dr.isMain &&
            (isKefliSteepSlope(pts[i][0], pts[i][1]) || isKefliSteepSlope(pts[i + 1][0], pts[i + 1][1]));
          const maxGrade = dr.isMain ? 0.175 : inKefliSeg ? 0.46 : 0.36;
          const dy = ys[i + 1] - ys[i];
          const maxDy = len * maxGrade;
          if (Math.abs(dy) > maxDy) {
            const excess = (Math.abs(dy) - maxDy) * 0.5 * Math.sign(dy);
            ys[i] += excess;
            ys[i + 1] -= excess;
          }
        }
      }
      syncJunctions();
    }

    // 3b. Tüm T-kavşak ve ana yol bağlantılarında yay-uzunluğuna bağlı yumuşak kret geçişi (ilk ~22 m):
    //     Dar açılı kavşaklarda (ör. Kefli 1052287955 <-> 1052287953) ayrılan yol ilk 6-8 m'de üst yolun
    //     genişliğini temizce terk edip ardından pürüzsüzce dik bayıra kıvrılır (köprü/çıkıntı SIFIR!).
    const tjByEnd = new Map();
    for (const tj of tJunctions) {
      tjByEnd.set(`${tj.childIdx}_${tj.isStart ? 0 : 1}`, tj);
    }
    for (let rIdx = 0; rIdx < draftRoads.length; rIdx++) {
      const dr = draftRoads[rIdx];
      if (dr.isMain || dr.rawRoad.category === 'grass_track' || dr.ys.length < 4) continue;
      for (const isStart of [true, false]) {
        const endIdx = isStart ? 0 : dr.ys.length - 1;
        const [ex, ez] = dr.pts2d[endIdx];
        const refs = junctionRefs.get(junctionKey(ex, ez));
        const tj = tjByEnd.get(`${rIdx}_${isStart ? 0 : 1}`);
        const hasAnchor = Boolean(tj && (tj.hostIsMain || tj.isMidHit)) || Boolean(refs && refs.some((r) => r.isMain || !r.isEnd));
        if (!hasAnchor) continue;

        const anchorY = dr.ys[endIdx];
        const RAMP_LEN = 24.0;
        let acc = 0;
        const stepDists = [0];
        let farIdx = endIdx;
        const dir = isStart ? 1 : -1;
        for (let step = 1; step < dr.ys.length - 1; step++) {
          const prevI = endIdx + dir * (step - 1);
          const curI = endIdx + dir * step;
          const segI = Math.min(prevI, curI);
          acc += dr.segLens[segI] || 0;
          stepDists.push(acc);
          farIdx = curI;
          if (acc >= RAMP_LEN) break;
        }
        const totalLen = stepDists[stepDists.length - 1];
        if (totalLen < 2.0) continue;
        const farY = dr.ys[farIdx];
        for (let step = 1; step < stepDists.length - 1; step++) {
          const curI = endIdx + dir * step;
          const u = stepDists[step] / totalLen;
          // Smoothstep kret eğrisi: ilk 4-6 m'de neredeyse yatay ayrılır, sonra pürüzsüzce dik bayıra bağlanır!
          const ease = u * u * (3 - 2 * u);
          dr.ys[curI] = anchorY + (farY - anchorY) * ease;
        }
      }
    }
    // Son kilit geçişi: tüm T-kavşak uçlarının 0.000 m eşitliğini garanti et
    syncJunctions();

    // 4. Nihai yol, dinamik dönemeç genişliği ve segment yapısını kur
    for (const dr of draftRoads) {
      const { rawRoad, pts2d, ys } = dr;
      const pts3d = pts2d.map(([x, z], i) => [x, ys[i], z]);
      const width = getComfortableRoadWidth(rawRoad);

      // Her düğümdeki viraj keskinliğine göre dinamik dönemeç genişletmesi (+%36'ya kadar!)
      const rawBend = new Float32Array(pts3d.length);
      for (let i = 1; i < pts3d.length - 1; i++) {
        const ax = pts3d[i][0] - pts3d[i - 1][0];
        const az = pts3d[i][2] - pts3d[i - 1][2];
        const bx = pts3d[i + 1][0] - pts3d[i][0];
        const bz = pts3d[i + 1][2] - pts3d[i][2];
        const la = Math.hypot(ax, az) || 1;
        const lb = Math.hypot(bx, bz) || 1;
        const dot = Math.max(-1, Math.min(1, (ax * bx + az * bz) / (la * lb)));
        rawBend[i] = Math.min(1, (1 - dot) * 2.2);
      }
      const widths = new Float32Array(pts3d.length);
      for (let i = 0; i < pts3d.length; i++) {
        let bMax = rawBend[i];
        for (let k = -2; k <= 2; k++) {
          const j = Math.max(0, Math.min(pts3d.length - 1, i + k));
          const w = 1 - Math.abs(k) * 0.25;
          if (rawBend[j] * w > bMax) bMax = rawBend[j] * w;
        }
        widths[i] = rawRoad.category === 'grass_track' ? width : width * (1 + bMax * 0.36);
      }

      const roadEntry = {
        id: rawRoad.id,
        category: rawRoad.category, // 'asphalt' (beton yayla yolu) | 'dirt' (toprak oba yolu)
        hw: rawRoad.hw || 'road',
        width,
        widths,
        name: rawRoad.name || null,
        points: pts3d,
      };
      const roadIdx = this.roads.length;
      this.roads.push(roadEntry);

      // Yamaçlarda enine tam düz (terazi) yol rafı + yumuşak şev geçişi (yana yatma & çayır taşması biter!)
      const isGrassTrack = roadEntry.category === 'grass_track';
      const priority = roadEntry.category === 'asphalt' ? 12.0 : isGrassTrack ? 0 : 1.0;

      for (let i = 0; i < pts3d.length - 1; i++) {
        const a = pts3d[i];
        const b = pts3d[i + 1];
        const halfW = Math.max(widths[i], widths[i + 1]) * 0.5;
        // DÜZ, SIFIR RUFFLES + SIFIR HENDEK YOL YATAĞI:
        // - flatHalf (5.6m beton / 4.8m toprak): yol kenarındaki ilk 5.55m arazi köşelerini TAM yol kotunda (0.00 m!) tutar
        //   -> çayırla yol sıfır seviyede öpüşür, ne yol yükselir ne toprak yola kayar!
        // - depress sadece asfalt/toprak kaplamanın TAM ALTINDA (-8 cm) çalışır -> kenarda çukur/hendek SIFIR!
        const flatHalf = isGrassTrack ? 0 : halfW + (roadEntry.category === 'asphalt' ? 4.8 : 3.6);
        const blendRadius = isGrassTrack ? 0 : flatHalf + (roadEntry.category === 'asphalt' ? 8.5 : 5.2);
        const depressInner = isGrassTrack ? 0 : halfW + 0.15;
        const depressRadius = isGrassTrack ? 0 : halfW + 1.8;

        const seg = {
          x0: a[0],
          y0: a[1],
          z0: a[2],
          x1: b[0],
          y1: b[1],
          z1: b[2],
          halfW,
          flatHalf,
          blendRadius,
          blendRadiusSq: blendRadius * blendRadius,
          depressInner,
          depressRadius,
          priority,
          category: roadEntry.category,
          roadIdx,
        };
        const segIdx = this.segments.length;
        this.segments.push(seg);

        const pad = Math.max(blendRadius, depressRadius);
        const minCx = Math.floor((Math.min(seg.x0, seg.x1) - pad) / CELL_SIZE);
        const maxCx = Math.floor((Math.max(seg.x0, seg.x1) + pad) / CELL_SIZE);
        const minCz = Math.floor((Math.min(seg.z0, seg.z1) - pad) / CELL_SIZE);
        const maxCz = Math.floor((Math.max(seg.z0, seg.z1) + pad) / CELL_SIZE);

        for (let cx = minCx; cx <= maxCx; cx++) {
          for (let cz = minCz; cz <= maxCz; cz++) {
            const key = this._gridKey(cx, cz);
            let bucket = this.grid.get(key);
            if (!bucket) {
              bucket = [];
              this.grid.set(key, bucket);
            }
            bucket.push(segIdx);
          }
        }
      }
    }
  }

  _gridKey(cx, cz) {
    return (cx + 32768) * 65536 + (cz + 32768);
  }

  _getBucket(x, z) {
    const cx = Math.floor(x / CELL_SIZE);
    const cz = Math.floor(z / CELL_SIZE);
    return this.grid.get(this._gridKey(cx, cz));
  }

  sampleRoadBedBlend(x, z) {
    const bucket = this._getBucket(x, z);
    if (!bucket) return null;

    let maxInfluence = 0;
    let weightedY = 0;
    let totalW = 0;
    let maxDeckAlpha = 0;
    let bestLift = 0;
    let maxDepress = 0;

    for (let i = 0; i < bucket.length; i++) {
      const seg = this.segments[bucket[i]];
      if (seg.category === 'grass_track') continue;
      // Sıfır bellek ayırmalı satır içi pointToSegment (GC stutter sıfır!)
      const sdx = seg.x1 - seg.x0;
      const sdz = seg.z1 - seg.z0;
      const lenSq = sdx * sdx + sdz * sdz;
      let t = 0;
      if (lenSq > 1e-6) {
        t = ((x - seg.x0) * sdx + (z - seg.z0) * sdz) / lenSq;
        if (t < 0) t = 0;
        else if (t > 1) t = 1;
      }
      const dpx = x - (seg.x0 + t * sdx);
      const dpz = z - (seg.z0 + t * sdz);
      const distSq = dpx * dpx + dpz * dpz;
      if (distSq >= seg.blendRadiusSq) continue;

      const dist = Math.sqrt(distSq);
      const edgeDist = dist > seg.halfW ? dist - seg.halfW : 0;
      const segY = seg.y0 + (seg.y1 - seg.y0) * t;
      const influence = 1 - smoothstep(seg.flatHalf, seg.blendRadius, dist);
      if (influence > 0.0001) {
        // Keskin yakın-yol hakimiyeti: üst üste binen dik dağ virajları birbirinin kotunu asla çekmez!
        const prio = seg.category === 'asphalt' && edgeDist < 1.8 ? 6.0 : 1.0;
        const e = edgeDist + 0.30;
        const invDist = 1 / (e * e * e * Math.sqrt(e));
        const w = influence * influence * prio * invDist + 1e-6;
        weightedY += segY * w;
        totalW += w;
        if (influence > maxInfluence) maxInfluence = influence;
      }

      // Yol üstünde ve kenar 22 cm içinde %100 saf yol kotu (V-kavşaklarda bile sıfır sekme/tümsek!)
      const curbStart = seg.halfW + 0.22;
      const curbOuter = seg.halfW + 1.15;
      if (dist < curbOuter) {
        const deckAlpha = 1 - smoothstep(curbStart, curbOuter, dist);
        const liftVal = seg.category === 'asphalt' ? 0.065 : 0.055;
        if (deckAlpha > maxDeckAlpha) {
          maxDeckAlpha = deckAlpha;
          bestLift = liftVal;
        }
      }

      // Yalnızca kaplamanın TAM ALTINDA -12 cm temiz açıklık (çayırda 2.2 m sonra 0.00 cm -> hendek/çukur SIFIR!)
      if (dist < seg.depressRadius) {
        const depressFade = 1 - smoothstep(seg.depressInner, seg.depressRadius, dist);
        const depressVal = 0.12 * depressFade;
        if (depressVal > maxDepress) maxDepress = depressVal;
      }
    }

    if (totalW <= 0 && maxDeckAlpha <= 0 && maxDepress <= 0) return null;
    if (!this._blendOut) this._blendOut = { alpha: 0, roadY: 0, onDeckAlpha: 0, deckLift: 0, meshDepress: 0 };
    const out = this._blendOut;
    out.alpha = maxInfluence;
    out.roadY = totalW > 0 ? weightedY / totalW : 0;
    out.onDeckAlpha = maxDeckAlpha;
    out.deckLift = bestLift;
    out.meshDepress = maxDepress;
    return out;
  }

  querySurface(x, z) {
    if (!this._surfOut) this._surfOut = { surface: 'offroad', dist: Infinity, road: null };
    const out = this._surfOut;
    const bucket = this._getBucket(x, z);
    if (!bucket) {
      out.surface = 'offroad';
      out.dist = Infinity;
      out.road = null;
      return out;
    }

    let bestAsphaltDistSq = Infinity;
    let bestAsphaltRoad = null;
    let bestDirtDistSq = Infinity;
    let bestDirtRoad = null;

    for (let i = 0; i < bucket.length; i++) {
      const seg = this.segments[bucket[i]];
      const sdx = seg.x1 - seg.x0;
      const sdz = seg.z1 - seg.z0;
      const lenSq = sdx * sdx + sdz * sdz;
      let t = 0;
      if (lenSq > 1e-6) {
        t = ((x - seg.x0) * sdx + (z - seg.z0) * sdz) / lenSq;
        if (t < 0) t = 0;
        else if (t > 1) t = 1;
      }
      const dpx = x - (seg.x0 + t * sdx);
      const dpz = z - (seg.z0 + t * sdz);
      const distSq = dpx * dpx + dpz * dpz;
      if (seg.category === 'asphalt') {
        if (distSq < bestAsphaltDistSq) {
          bestAsphaltDistSq = distSq;
          bestAsphaltRoad = this.roads[seg.roadIdx];
        }
      } else {
        if (distSq < bestDirtDistSq) {
          bestDirtDistSq = distSq;
          bestDirtRoad = this.roads[seg.roadIdx];
        }
      }
    }

    const bestAsphaltDist = bestAsphaltRoad ? Math.sqrt(bestAsphaltDistSq) : Infinity;
    if (bestAsphaltRoad && bestAsphaltDist <= bestAsphaltRoad.width * 0.5 + 0.55) {
      out.surface = 'asphalt';
      out.dist = bestAsphaltDist;
      out.road = bestAsphaltRoad;
      return out;
    }
    const bestDirtDist = bestDirtRoad ? Math.sqrt(bestDirtDistSq) : Infinity;
    if (bestDirtRoad && bestDirtDist <= bestDirtRoad.width * 0.5 + 0.5) {
      out.surface = 'dirt';
      out.dist = bestDirtDist;
      out.road = bestDirtRoad;
      return out;
    }

    out.surface = 'offroad';
    out.dist = Math.min(bestAsphaltDist, bestDirtDist);
    out.road = bestAsphaltDist <= bestDirtDist ? bestAsphaltRoad : bestDirtRoad;
    return out;
  }

  isNearRoad(x, z, extraClearance = 5.0) {
    const bucket = this._getBucket(x, z);
    if (!bucket) return false;
    for (let i = 0; i < bucket.length; i++) {
      const seg = this.segments[bucket[i]];
      const limit = seg.halfW + extraClearance;
      const sdx = seg.x1 - seg.x0;
      const sdz = seg.z1 - seg.z0;
      const lenSq = sdx * sdx + sdz * sdz;
      let t = 0;
      if (lenSq > 1e-6) {
        t = ((x - seg.x0) * sdx + (z - seg.z0) * sdz) / lenSq;
        if (t < 0) t = 0;
        else if (t > 1) t = 1;
      }
      const dpx = x - (seg.x0 + t * sdx);
      const dpz = z - (seg.z0 + t * sdz);
      if (dpx * dpx + dpz * dpz < limit * limit) return true;
    }
    return false;
  }

  findNearestRoadPose(x, z, preferAsphalt = true, preferredDirX = 1, preferredDirZ = 0) {
    let bestDistSq = Infinity;
    let bestPose = null;

    const scan = (onlyAsphalt) => {
      for (const seg of this.segments) {
        if (onlyAsphalt && seg.category !== 'asphalt') continue;
        const res = pointToSegment(x, z, seg.x0, seg.z0, seg.x1, seg.z1);
        if (res.distSq < bestDistSq) {
          bestDistSq = res.distSq;
          let dx = seg.x1 - seg.x0;
          let dz = seg.z1 - seg.z0;
          const len = Math.hypot(dx, dz) || 1;
          dx /= len;
          dz /= len;
          if (dx * preferredDirX + dz * preferredDirZ < 0) {
            dx = -dx;
            dz = -dz;
          }
          const yaw = Math.atan2(dx, dz);
          bestPose = {
            x: res.cx,
            z: res.cz,
            yaw,
            category: seg.category,
            dist: Math.sqrt(res.distSq),
          };
        }
      }
    };

    if (preferAsphalt) scan(true);
    if (!bestPose) scan(false);
    return bestPose;
  }
}
