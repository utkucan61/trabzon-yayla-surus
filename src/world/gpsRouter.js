/**
 * Gerçek Yol Ağı Üstünde GPS Navigasyon Rota Motoru (Dijkstra + 3D Parlayan Rota Şeridi).
 * - roadIndex.roads üstünden bağlantı grafı kurar (beton yola öncelik verir).
 * - Seçilen hedefe (ör. Kefli Obası, Kadırga Yaylası, Erikbeli) en kısa sürüş rotasını hesaplar.
 * - Hem 3D yolda mavi parlayan rehber çizgi hem de mini haritada mavi GPS çizgisi ve kalan km gösterir.
 */

import * as THREE from '../../vendor/three.module.min.js';

function nodeKey(x, z) {
  return `${Math.round(x / 5)}_${Math.round(z / 5)}`;
}

export class GpsRouter {
  constructor(scene, roadIndex, heightfield) {
    this.scene = scene;
    this.roadIndex = roadIndex;
    this.heightfield = heightfield;

    this.nodes = []; // { x, z, edges: [{ to, cost }] }
    this.keyToIdx = new Map();

    this.activeTarget = null; // { name, x, z }
    this.routePoints = []; // [[x, z], ...]
    this.routeMesh = null;
    this.remainingMeters = 0;

    this._buildGraph();
  }

  _getOrCreateNode(x, z) {
    const k = nodeKey(x, z);
    let idx = this.keyToIdx.get(k);
    if (idx === undefined) {
      idx = this.nodes.length;
      this.nodes.push({ x, z, edges: [] });
      this.keyToIdx.set(k, idx);
    }
    return idx;
  }

  _buildGraph() {
    const addEdge = (a, b, cost) => {
      if (a === b) return;
      this.nodes[a].edges.push({ to: b, cost });
      this.nodes[b].edges.push({ to: a, cost });
    };

    for (const r of this.roadIndex.roads) {
      const pts = r.points;
      if (!pts || pts.length < 2) continue;
      // Beton ana yayla yoluna güçlü öncelik (1.0x vs toprak 2.6x -> GPS gereksiz kestirme toprağa sapmaz!)
      const weightFactor = r.category === 'asphalt' ? 1.0 : 2.6;
      let prevIdx = this._getOrCreateNode(pts[0][0], pts[0][2]);
      let accDist = 0;

      for (let i = 1; i < pts.length; i++) {
        accDist += Math.hypot(pts[i][0] - pts[i - 1][0], pts[i][2] - pts[i - 1][2]);
        // Her ~22m veya yol sonunda graf düğümü ekle (çok hızlı Dijkstra!)
        if (accDist >= 22 || i === pts.length - 1) {
          const curIdx = this._getOrCreateNode(pts[i][0], pts[i][2]);
          addEdge(prevIdx, curIdx, accDist * weightFactor);
          prevIdx = curIdx;
          accDist = 0;
        }
      }
    }

    // Birbirine 14m içinde geçen ayrı graf düğümlerini hafifçe bağla (kavşak geçişleri)
    const buckets = new Map();
    const B = 20;
    for (let i = 0; i < this.nodes.length; i++) {
      const n = this.nodes[i];
      const bx = Math.floor(n.x / B);
      const bz = Math.floor(n.z / B);
      const k = `${bx}_${bz}`;
      let list = buckets.get(k);
      if (!list) {
        list = [];
        buckets.set(k, list);
      }
      list.push(i);
    }

    for (let i = 0; i < this.nodes.length; i++) {
      const a = this.nodes[i];
      const bx = Math.floor(a.x / B);
      const bz = Math.floor(a.z / B);
      for (let dx = -1; dx <= 1; dx++) {
        for (let dz = -1; dz <= 1; dz++) {
          const list = buckets.get(`${bx + dx}_${bz + dz}`);
          if (!list) continue;
          for (const j of list) {
            if (j <= i) continue;
            const b = this.nodes[j];
            const d = Math.hypot(a.x - b.x, a.z - b.z);
            if (d > 0.1 && d < 14) {
              addEdge(i, j, d * 1.2);
            }
          }
        }
      }
    }
  }

  _findClosestNode(x, z) {
    let bestIdx = 0;
    let bestD = Infinity;
    for (let i = 0; i < this.nodes.length; i++) {
      const n = this.nodes[i];
      const d = (n.x - x) * (n.x - x) + (n.z - z) * (n.z - z);
      if (d < bestD) {
        bestD = d;
        bestIdx = i;
      }
    }
    return bestIdx;
  }

  setDestination(startX, startZ, target) {
    this.clear();
    if (!target || this.nodes.length === 0) return false;

    const startIdx = this._findClosestNode(startX, startZ);
    const goalIdx = this._findClosestNode(target.x, target.z);

    // Basit hızlı Dijkstra (ikili yığın)
    const nCount = this.nodes.length;
    const dist = new Float64Array(nCount).fill(Infinity);
    const prev = new Int32Array(nCount).fill(-1);
    dist[startIdx] = 0;

    const heap = [[0, startIdx]];
    const pop = () => {
      const top = heap[0];
      const last = heap.pop();
      if (heap.length > 0) {
        heap[0] = last;
        let i = 0;
        while (true) {
          let s = i;
          const l = 2 * i + 1;
          const r = 2 * i + 2;
          if (l < heap.length && heap[l][0] < heap[s][0]) s = l;
          if (r < heap.length && heap[r][0] < heap[s][0]) s = r;
          if (s === i) break;
          [heap[i], heap[s]] = [heap[s], heap[i]];
          i = s;
        }
      }
      return top;
    };
    const push = (item) => {
      heap.push(item);
      let i = heap.length - 1;
      while (i > 0) {
        const p = (i - 1) >> 1;
        if (heap[p][0] <= heap[i][0]) break;
        [heap[p], heap[i]] = [heap[i], heap[p]];
        i = p;
      }
    };

    while (heap.length > 0) {
      const [d, u] = pop();
      if (d > dist[u]) continue;
      if (u === goalIdx) break;
      const edges = this.nodes[u].edges;
      for (let i = 0; i < edges.length; i++) {
        const e = edges[i];
        const nd = d + e.cost;
        if (nd < dist[e.to]) {
          dist[e.to] = nd;
          prev[e.to] = u;
          push([nd, e.to]);
        }
      }
    }

    const path = [];
    if (prev[goalIdx] !== -1 || goalIdx === startIdx) {
      let cur = goalIdx;
      while (cur !== -1) {
        const n = this.nodes[cur];
        path.push([n.x, n.z]);
        cur = prev[cur];
      }
      path.reverse();
    } else {
      // Kopuk çok uzak uç durum: düz kuş uçuşu rehber
      path.push([startX, startZ], [target.x, target.z]);
    }

    this.activeTarget = target;
    this.routePoints = path;
    this._rebuild3DRibbon(path);
    this.remainingMeters = this._calcLength(path);
    return true;
  }

  _calcLength(pts) {
    let total = 0;
    for (let i = 1; i < pts.length; i++) {
      total += Math.hypot(pts[i][0] - pts[i - 1][0], pts[i][1] - pts[i - 1][1]);
    }
    return total;
  }

  _rebuild3DRibbon(pts) {
    if (this.routeMesh) {
      this.scene.remove(this.routeMesh);
      this.routeMesh.geometry.dispose();
      this.routeMesh.material.dispose();
      this.routeMesh = null;
    }
    if (pts.length < 2) return;

    // 3D parlayan mavi GPS yol şeridi (1.1m genişliğinde, yolun 26cm üstünde yüzer)
    const halfW = 0.58;
    const positions = [];
    const indices = [];

    // 10m alt örnekleme ile arazi eğimine tam oturt
    const fine = [];
    for (let i = 0; i < pts.length - 1; i++) {
      const [x0, z0] = pts[i];
      const [x1, z1] = pts[i + 1];
      const d = Math.hypot(x1 - x0, z1 - z0);
      const steps = Math.max(1, Math.ceil(d / 9));
      for (let s = 0; s < steps; s++) {
        if (i > 0 && s === 0) continue;
        const t = s / steps;
        fine.push([x0 + (x1 - x0) * t, z0 + (z1 - z0) * t]);
      }
    }
    fine.push(pts[pts.length - 1]);

    for (let i = 0; i < fine.length; i++) {
      const prev = fine[Math.max(0, i - 1)];
      const next = fine[Math.min(fine.length - 1, i + 1)];
      let tx = next[0] - prev[0];
      let tz = next[1] - prev[1];
      const len = Math.hypot(tx, tz) || 1;
      tx /= len;
      tz /= len;
      const rx = -tz;
      const rz = tx;

      const [cx, cz] = fine[i];
      const cy = this.heightfield.getDriveY(cx, cz) + 0.24;

      positions.push(cx - rx * halfW, cy, cz - rz * halfW);
      positions.push(cx + rx * halfW, cy, cz + rz * halfW);

      if (i < fine.length - 1) {
        const a = i * 2;
        const b = (i + 1) * 2;
        indices.push(a, a + 1, b);
        indices.push(a + 1, b + 1, b);
      }
    }

    const geo = new THREE.BufferGeometry();
    geo.setAttribute('position', new THREE.Float32BufferAttribute(positions, 3));
    geo.setIndex(indices);
    const mat = new THREE.MeshBasicMaterial({
      color: '#38bdf8',
      transparent: true,
      opacity: 0.62,
      depthWrite: false,
      side: THREE.DoubleSide,
    });
    this.routeMesh = new THREE.Mesh(geo, mat);
    this.scene.add(this.routeMesh);
  }

  update(carX, carZ) {
    if (!this.activeTarget) return { arrived: false, info: null };
    const distGoal = Math.hypot(carX - this.activeTarget.x, carZ - this.activeTarget.z);
    if (distGoal < 48) {
      const name = this.activeTarget.name;
      this.clear();
      return { arrived: true, arrivedName: name, info: null };
    }
    // Kuş uçuşu yerine çizilen gerçek yol rotası boyunca kalan sürüş mesafesini hesapla
    let roadRemaining = distGoal;
    if (this.routePoints.length >= 2) {
      let bestIdx = 0;
      let bestSq = Infinity;
      for (let i = 0; i < this.routePoints.length; i++) {
        const dx = this.routePoints[i][0] - carX;
        const dz = this.routePoints[i][1] - carZ;
        const sq = dx * dx + dz * dz;
        if (sq < bestSq) {
          bestSq = sq;
          bestIdx = i;
        }
      }
      let rem = Math.sqrt(bestSq);
      for (let i = bestIdx + 1; i < this.routePoints.length; i++) {
        rem += Math.hypot(
          this.routePoints[i][0] - this.routePoints[i - 1][0],
          this.routePoints[i][1] - this.routePoints[i - 1][1]
        );
      }
      roadRemaining = rem;
    }
    this.remainingMeters = roadRemaining;
    return {
      arrived: false,
      info: {
        name: this.activeTarget.name,
        distMeters: roadRemaining,
        points: this.routePoints,
      },
    };
  }

  clear() {
    this.activeTarget = null;
    this.routePoints = [];
    this.remainingMeters = 0;
    if (this.routeMesh) {
      this.scene.remove(this.routeMesh);
      this.routeMesh.geometry.dispose();
      this.routeMesh.material.dispose();
      this.routeMesh = null;
    }
  }
}
