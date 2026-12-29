/**
 * Ekran üstü göstergeler (HUD):
 * - Bulunduğumuz yerin adı, canlı rakım ve yol yüzeyi
 * - Hız göstergesi (km/h), vites ve oyun kolu durumu
 * - Canlı dönen ok göstergeli mini harita
 */

import { getChunkCoords } from '../shared/geo.js';

export class GameHud {
  constructor(osmData, region, roadIndex = null, options = {}) {
    this.osm = osmData;
    this.region = region;
    this.roadIndex = roadIndex;
    this.isMobile = Boolean(options?.isMobile);
    this._lastMinimapDrawMs = 0;
    this._lastMetaUpdateMs = 0;
    this._cache = {};

    this.elLocation = document.getElementById('hudLocation');
    this.elAltitude = document.getElementById('hudAltitude');
    this.elClock = document.getElementById('hudClock');
    this.elGpsBanner = document.getElementById('hudGpsBanner');
    this.elGrade = document.getElementById('hudGrade');
    this.elSurface = document.getElementById('hudSurface');
    this.elChunk = document.getElementById('hudChunk');
    this.elSpeed = document.getElementById('hudSpeed');
    this.elSpeedArc = document.getElementById('hudSpeedArc');
    this.elRpmFill = document.getElementById('hudRpmFill');
    this.elGear = document.getElementById('hudGear');
    this.elTrip = document.getElementById('hudTripKm');
    this.elSigL = document.getElementById('hudSigL');
    this.elSigR = document.getElementById('hudSigR');
    this.elCompass = document.getElementById('convoyCompass');
    this.elCamera = document.getElementById('hudCamera');
    this.elGamepad = document.getElementById('hudGamepad');
    this.elToast = document.getElementById('hudToast');

    this.miniCanvas = document.getElementById('minimapCanvas');
    this.miniCtx = this.miniCanvas.getContext('2d');
    this.minimapZoomMode = 0; // 0: Yakın (1.4 km), 1: Bölge geneli (3.6 km)

    this._toastTimer = null;
    this.namedPlaces = osmData.places.filter((p) => p.name);
  }

  showToast(text) {
    if (!this.elToast) return;
    this.elToast.textContent = text;
    this.elToast.classList.add('visible');
    clearTimeout(this._toastTimer);
    this._toastTimer = setTimeout(() => {
      this.elToast.classList.remove('visible');
    }, 2200);
  }

  setCameraLabel(name) {
    if (this.elCamera) this.elCamera.textContent = name;
  }

  setGamepadStatus(connected) {
    if (!this.elGamepad) return;
    this.elGamepad.textContent = connected ? 'Kol Bağlı' : 'Klavye / Kol';
    this.elGamepad.classList.toggle('connected', connected);
  }

  toggleMinimapZoom() {
    this.minimapZoomMode = this.minimapZoomMode === 0 ? 1 : 0;
    this.showToast(this.minimapZoomMode === 0 ? 'Mini Harita: Yakın' : 'Mini Harita: Geniş');
  }

  _resolveLocationName(x, z) {
    let best = null;
    let bestDist = Infinity;
    for (const p of this.namedPlaces) {
      const d = Math.hypot(x - p.x, z - p.z);
      if (d < bestDist) {
        bestDist = d;
        best = p;
      }
    }
    if (best && bestDist < 550) {
      return best.name;
    }
    if (best && bestDist < 1350) {
      return `${best.name} Yakını`;
    }
    return 'Erikbeli – Kadırga Hattı';
  }

  update(car, remoteEntries = [], extras = {}) {
    const nowMs = performance.now();
    const c = this._cache;
    const kmh = car.getSpeedKmh();

    // Hız, Vites & RPM: sadece değer gerçekten değiştiğinde DOM'a yaz (60 FPS gereksiz layout sıfır!)
    if (c.kmh !== kmh) {
      c.kmh = kmh;
      this.elSpeed.textContent = String(kmh);
      if (this.elSpeedArc && !this.isMobile) {
        const ratio = Math.min(1, kmh / 130);
        this.elSpeedArc.style.strokeDashoffset = String(Math.round(251 * (1 - ratio)));
      }
    }
    if (c.gear !== car.gear) {
      c.gear = car.gear;
      this.elGear.textContent = car.gear;
    }
    if (this.elRpmFill) {
      const rpmPct = car.stalled ? 0 : Math.max(5, Math.min(100, Math.round(((car.rpm - 800) / 4800) * 100)));
      if (c.rpmPct !== rpmPct || c.stalled !== car.stalled) {
        c.rpmPct = rpmPct;
        c.stalled = car.stalled;
        this.elRpmFill.style.width = `${rpmPct}%`;
        this.elRpmFill.style.background = car.stalled ? '#ef4444' : rpmPct > 84 ? '#f97316' : '#facc15';
      }
    }

    // İkincil HUD bilgileri (Konum, Rakım, Eğim, KM, Pusula): ~6 Hz temiz güncelleme -> sıfır DOM yükü!
    const metaInterval = this.isMobile ? 160 : 85;
    if (nowMs - this._lastMetaUpdateMs >= metaInterval) {
      this._lastMetaUpdateMs = nowMs;
      const alt = car.getAltitude();
      const locName = this._resolveLocationName(car.x, car.z);
      if (c.loc !== locName) {
        c.loc = locName;
        this.elLocation.textContent = locName;
      }
      if (c.alt !== alt) {
        c.alt = alt;
        this.elAltitude.textContent = `${alt.toLocaleString('tr-TR')} m`;
      }
      if (this.elClock && extras.clockText && c.clock !== extras.clockText) {
        c.clock = extras.clockText;
        this.elClock.textContent = extras.clockText;
      }
      if (this.elGpsBanner) {
        if (extras.gpsInfo) {
          const d = extras.gpsInfo.distMeters;
          const dText = d >= 1000 ? `${(d / 1000).toFixed(1)} km` : `${Math.round(d)} m`;
          const gTxt = `GPS → ${extras.gpsInfo.name} (${dText})`;
          if (c.gps !== gTxt) {
            c.gps = gTxt;
            this.elGpsBanner.textContent = gTxt;
            this.elGpsBanner.style.display = 'block';
          }
        } else if (c.gps !== '') {
          c.gps = '';
          this.elGpsBanner.style.display = 'none';
        }
      }
      if (this.elSigL && this.elSigR) {
        const sig = extras.signalMode || 0;
        const blink = Math.floor(nowMs / 420) % 2 === 0;
        const litL = (sig === 1 || sig === 3) && blink;
        const litR = (sig === 2 || sig === 3) && blink;
        if (c.litL !== litL) {
          c.litL = litL;
          this.elSigL.classList.toggle('lit', litL);
        }
        if (c.litR !== litR) {
          c.litR = litR;
          this.elSigR.classList.toggle('lit', litR);
        }
      }
      if (this.elGrade) {
        const g = car.gradePercent || 0;
        if (c.grade !== g) {
          c.grade = g;
          const prefix = g > 0 ? '↗ +' : g < 0 ? '↘ ' : '→ ';
          this.elGrade.textContent = `${prefix}%${Math.abs(g)}`;
          this.elGrade.dataset.slope = g >= 5 ? 'up' : g <= -5 ? 'down' : 'flat';
        }
      }
      if (c.surfLbl !== car.surfaceLabel) {
        c.surfLbl = car.surfaceLabel;
        this.elSurface.textContent = car.surfaceLabel;
        this.elSurface.dataset.surface = car.surface;
      }
      if (!this.isMobile) {
        const ck = getChunkCoords(car.x, car.z, this.osm.chunkSizeMeters || 2000);
        if (c.chunk !== ck.key) {
          c.chunk = ck.key;
          this.elChunk.textContent = `Chunk ${ck.key}`;
        }
      }
      if (this.elTrip) {
        const totalKm = typeof car.getTotalOdometerKm === 'function' ? car.getTotalOdometerKm() : (car._distanceTravelled || 0) / 1000;
        const tripStr = `${totalKm.toFixed(1)} km`;
        if (c.trip !== tripStr) {
          c.trip = tripStr;
          this.elTrip.textContent = tripStr;
        }
      }
      if (this.elCompass) {
        let html = '';
        if (remoteEntries.length > 0) {
          const fwdX = Math.sin(car.yaw);
          const fwdZ = Math.cos(car.yaw);
          const rightX = -fwdZ;
          const rightZ = fwdX;
          html = remoteEntries
            .filter((rp) => rp.dist >= 35)
            .slice(0, 4)
            .map((rp) => {
              const dx = rp.x - car.x;
              const dz = rp.z - car.z;
              const dotFwd = dx * fwdX + dz * fwdZ;
              const dotRight = dx * rightX + dz * rightZ;
              let arrow = '▲';
              if (dotFwd < 0 && Math.abs(dotFwd) > Math.abs(dotRight)) arrow = '▼';
              else if (dotRight > Math.abs(dotFwd) * 0.45) arrow = '▶';
              else if (dotRight < -Math.abs(dotFwd) * 0.45) arrow = '◀';
              const dText = rp.dist >= 1000 ? `${(rp.dist / 1000).toFixed(1)} km` : `${Math.round(rp.dist)} m`;
              return `<span class="compass-pill"><span class="compass-dot" style="background:${rp.color}"></span>${arrow} ${rp.name} • ${dText}</span>`;
            })
            .join('');
        }
        if (c.compass !== html) {
          c.compass = html;
          this.elCompass.innerHTML = html;
        }
      }
    }

    const mapInterval = this.isMobile ? 160 : 45;
    if (nowMs - this._lastMinimapDrawMs >= mapInterval) {
      this._lastMinimapDrawMs = nowMs;
      this._drawMinimap(car, remoteEntries, extras.gpsInfo?.points || null);
    }
  }

  _drawMinimap(car, remoteEntries = [], gpsPoints = null) {
    const canvas = this.miniCanvas;
    const ctx = this.miniCtx;
    const w = canvas.width;
    const h = canvas.height;
    const cx = w * 0.5;
    const cy = h * 0.5;

    ctx.clearRect(0, 0, w, h);

    // Koyu yayla yeşili zemin
    ctx.fillStyle = '#14231b';
    ctx.fillRect(0, 0, w, h);

    const viewMeters = this.minimapZoomMode === 0 ? 1500 : 4800;
    const scale = w / viewMeters;

    const toMap = (wx, wz) => [cx + (wx - car.x) * scale, cy + (wz - car.z) * scale];
    // Mini haritada birleştirilmiş + yumuşatılmış gerçek 3D yolları çiz!
    const mapRoads = this.roadIndex ? this.roadIndex.roads : this.osm.roads;

    // 0. Çimen içi lastik izleri (ince kesikli otluk izi)
    ctx.save();
    ctx.setLineDash([3, 3]);
    ctx.strokeStyle = 'rgba(168, 178, 120, 0.55)';
    ctx.lineWidth = this.minimapZoomMode === 0 ? 1.5 : 0.9;
    for (const r of mapRoads) {
      if (r.category !== 'grass_track') continue;
      ctx.beginPath();
      for (let i = 0; i < r.points.length; i++) {
        const pt = r.points[i];
        const px = pt[0];
        const pz = pt.length === 3 ? pt[2] : pt[1];
        const [mx, my] = toMap(px, pz);
        if (i === 0) ctx.moveTo(mx, my);
        else ctx.lineTo(mx, my);
      }
      ctx.stroke();
    }
    ctx.restore();

    // 1. Toprak oba yolları
    ctx.lineCap = 'round';
    ctx.lineJoin = 'round';
    ctx.strokeStyle = 'rgba(196, 124, 68, 0.78)';
    ctx.lineWidth = this.minimapZoomMode === 0 ? 2.2 : 1.2;
    for (const r of mapRoads) {
      if (r.category !== 'dirt') continue;
      ctx.beginPath();
      for (let i = 0; i < r.points.length; i++) {
        const pt = r.points[i];
        const px = pt[0];
        const pz = pt.length === 3 ? pt[2] : pt[1];
        const [mx, my] = toMap(px, pz);
        if (i === 0) ctx.moveTo(mx, my);
        else ctx.lineTo(mx, my);
      }
      ctx.stroke();
    }

    // 2. Beton yayla ana yolları
    ctx.strokeStyle = '#f1f5f9';
    ctx.lineWidth = this.minimapZoomMode === 0 ? 4.0 : 2.4;
    for (const r of mapRoads) {
      if (r.category !== 'asphalt') continue;
      ctx.beginPath();
      for (let i = 0; i < r.points.length; i++) {
        const pt = r.points[i];
        const px = pt[0];
        const pz = pt.length === 3 ? pt[2] : pt[1];
        const [mx, my] = toMap(px, pz);
        if (i === 0) ctx.moveTo(mx, my);
        else ctx.lineTo(mx, my);
      }
      ctx.stroke();
    }

    // 2b. Aktif GPS Navigasyon Rota Çizgisi (parlak mavi)
    if (gpsPoints && gpsPoints.length >= 2) {
      ctx.save();
      ctx.strokeStyle = '#38bdf8';
      ctx.lineWidth = 3.5;
      ctx.lineCap = 'round';
      ctx.lineJoin = 'round';
      ctx.beginPath();
      for (let i = 0; i < gpsPoints.length; i++) {
        const [mx, my] = toMap(gpsPoints[i][0], gpsPoints[i][1]);
        if (i === 0) ctx.moveTo(mx, my);
        else ctx.lineTo(mx, my);
      }
      ctx.stroke();
      ctx.restore();
    }

    // 3. Tüm Aktif Yayla ve Oba işaretçileri (ekranda üst üste binmeyen akıllı etiket yerleştirme!)
    ctx.font = '600 9.5px "Segoe UI", sans-serif';
    ctx.textAlign = 'center';
    const sortedPlaces = [...this.namedPlaces]
      .filter((p) => p.kind === 'yayla' || p.kind === 'oba')
      .sort((a, b) => (a.priority || 1) - (b.priority || 1));
    const drawnBoxes = [];
    for (const p of sortedPlaces) {
      const [mx, my] = toMap(p.x, p.z);
      if (mx < -18 || mx > w + 18 || my < -18 || my > h + 18) continue;
      // Nokta işaretini her zaman çiz
      ctx.fillStyle = p.kind === 'oba' ? '#facc15' : '#4ade80';
      ctx.beginPath();
      ctx.arc(mx, my, (p.priority || 1) === 1 ? 3.8 : 2.8, 0, Math.PI * 2);
      ctx.fill();

      const shortName = p.name.replace(' Yaylası', '').replace(' (Merkez)', '').replace(' (Obası)', '');
      const tw = ctx.measureText(shortName).width + 6;
      const box = { x0: mx - tw * 0.5, x1: mx + tw * 0.5, y0: my - 19, y1: my - 6 };
      const collides = drawnBoxes.some(
        (b) => !(box.x1 < b.x0 || box.x0 > b.x1 || box.y1 < b.y0 || box.y0 > b.y1)
      );
      if (collides) continue;
      drawnBoxes.push(box);

      ctx.fillStyle = 'rgba(0, 0, 0, 0.82)';
      ctx.fillText(shortName, mx + 1, my - 9);
      ctx.fillStyle = p.kind === 'oba' ? '#fef08a' : '#dcfce7';
      ctx.fillText(shortName, mx, my - 10);
    }

    // 3b. Konvoydaki kuzen araçları (kendi seçtikleri renkte yön oku + isim)
    for (const rp of remoteEntries) {
      const [rx, ry] = toMap(rp.x, rp.z);
      // Mini haritanın dışındaysa kenara sabitleyerek hangi yönde olduğunu göster
      const clampedX = Math.max(10, Math.min(w - 10, rx));
      const clampedY = Math.max(16, Math.min(h - 10, ry));
      const isOffEdge = rx !== clampedX || ry !== clampedY;

      ctx.save();
      ctx.translate(clampedX, clampedY);
      if (isOffEdge) {
        ctx.fillStyle = rp.color || '#38bdf8';
        ctx.strokeStyle = '#ffffff';
        ctx.lineWidth = 1.4;
        ctx.beginPath();
        ctx.arc(0, 0, 4.5, 0, Math.PI * 2);
        ctx.fill();
        ctx.stroke();
      } else {
        const ang = Math.atan2(Math.cos(rp.yaw), Math.sin(rp.yaw));
        ctx.rotate(ang);
        ctx.fillStyle = rp.color || '#38bdf8';
        ctx.strokeStyle = '#ffffff';
        ctx.lineWidth = 1.3;
        ctx.beginPath();
        ctx.moveTo(7, 0);
        ctx.lineTo(-5, -4.2);
        ctx.lineTo(-3, 0);
        ctx.lineTo(-5, 4.2);
        ctx.closePath();
        ctx.fill();
        ctx.stroke();
      }
      ctx.restore();

      ctx.font = '600 9.5px "Segoe UI", sans-serif';
      ctx.textAlign = 'center';
      ctx.fillStyle = 'rgba(0,0,0,0.75)';
      ctx.fillText(rp.name, clampedX + 1, clampedY - 8);
      ctx.fillStyle = '#ffffff';
      ctx.fillText(rp.name, clampedX, clampedY - 9);
    }

    // 4. Oyuncunun arabası (yön gösteren parlak ok)
    ctx.save();
    ctx.translate(cx, cy);
    // Mini haritada +X sağ, +Z aşağı; aracın ileri vektörü (sin(yaw), cos(yaw))
    const headingScreenAngle = Math.atan2(Math.cos(car.yaw), Math.sin(car.yaw));
    ctx.rotate(headingScreenAngle);
    ctx.fillStyle = '#ff5733';
    ctx.strokeStyle = '#ffffff';
    ctx.lineWidth = 1.6;
    ctx.beginPath();
    ctx.moveTo(9, 0);
    ctx.lineTo(-6, -5.5);
    ctx.lineTo(-3.5, 0);
    ctx.lineTo(-6, 5.5);
    ctx.closePath();
    ctx.fill();
    ctx.stroke();
    ctx.restore();

    // Kuzey (K) göstergesi
    ctx.fillStyle = 'rgba(255,255,255,0.7)';
    ctx.font = 'bold 10px "Segoe UI", sans-serif';
    ctx.textAlign = 'center';
    ctx.fillText('K', cx, 12);
  }
}
