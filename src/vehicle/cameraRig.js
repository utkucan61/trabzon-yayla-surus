/**
 * PRO PAKET 2 — Dinamik Takip + 360° Serbest Bakış Kamerası
 *
 * - Sağ Fare Tuşu Basılı Tut + Sürükle: arabanın etrafında 360° serbest bakış (kaputta sağ/sol pencere bakışı)
 * - Fare Tekerleği: kamera mesafesini yumuşak yakınlaştır/uzaklaştır
 * - Xbox Sağ Analog Çubuk: aynı 360° serbest bakış
 * - Sürerken bırakıldıktan ~1.6 sn sonra yumuşakça arabanın arkasına geri döner
 * - Forza tarzı dinamik viraj içi bakışı ve drift takibi
 */

import * as THREE from '../../vendor/three.module.min.js';

const CAM_SETTINGS_KEY = 'trabzon_yayla_camera_v1';

export const DEFAULT_CAMERA_SETTINGS = {
  seatX: 0,         // -0.22 .. +0.22 m (Sağ/Sol)
  seatY: 0,         // -0.18 .. +0.24 m (Yukarı/Aşağı)
  seatZ: 0,         // -0.28 .. +0.28 m (İleri/Geri)
  seatPitch: 0,     // -0.35 .. +0.35 (Bakış Eğimi)
  fov: 72,          // 52 .. 94 derece
  chaseDist: 0,     // -3.0 .. +6.0 m
  chaseHeight: 0,   // -1.2 .. +3.5 m
  chasePitch: 0,    // -0.18 .. +0.42 rad
};

const MODES = [
  { name: 'Yakın Takip', back: 8.8, height: 3.65, lookAhead: 9.5, lookHeight: 1.75, followStiff: 7.2 },
  { name: 'Geniş Manzara', back: 15.2, height: 6.5, lookAhead: 14.0, lookHeight: 2.0, followStiff: 5.4 },
  { name: 'Kokpit (İç)', back: -0.2, height: 1.5, lookAhead: 26.0, lookHeight: 1.38, followStiff: 34.0, isCockpit: true },
  { name: 'Kaput', back: -0.62, height: 1.62, lookAhead: 24.0, lookHeight: 1.45, followStiff: 24.0 },
];

export class CameraRig {
  constructor(camera, heightfield, domElement = null) {
    this.camera = camera;
    this.heightfield = heightfield;
    this.modeIdx = 0;

    this.currentPos = new THREE.Vector3();
    this.currentLook = new THREE.Vector3();
    this._tmpTargetPos = new THREE.Vector3();
    this._tmpTargetLook = new THREE.Vector3();
    this.initialized = false;

    // 360° Serbest Bakış (Sağ tık + sürükle veya Xbox sağ çubuk)
    this.orbitYaw = 0; // radyan (0 = tam arabanın arkası)
    this.orbitPitch = 0.18; // radyan (yukarı/aşağı bakış açısı)
    this.zoomOffset = 0; // -2.5 .. +7.5 m
    this.isMouseOrbiting = false;
    this._lastManualOrbitTime = 0;
    this._lastMouseX = 0;
    this._lastMouseY = 0;
    this._touchOrbitId = null;
    this._touchPinchDist = 0;

    // Dinamik viraj bakışı, R vites otomatik arka kamera, kalıcı kamera/koltuk ayarları ve Drone Modu
    this._smoothCornerPeek = 0;
    this._reverseYawBlend = 0;
    this.droneMode = false;
    this.dronePos = new THREE.Vector3();
    this.droneYaw = 0;
    this.dronePitch = -0.15;
    this.settings = this._loadSettings();

    if (domElement) {
      this._bindMouseOrbit(domElement);
    }
  }

  _loadSettings() {
    try {
      const saved = JSON.parse(localStorage.getItem(CAM_SETTINGS_KEY) || 'null');
      if (saved && typeof saved === 'object') {
        return { ...DEFAULT_CAMERA_SETTINGS, ...saved };
      }
    } catch {}
    return { ...DEFAULT_CAMERA_SETTINGS };
  }

  getSettings() {
    return { ...this.settings };
  }

  updateSettings(patch) {
    this.settings = { ...this.settings, ...patch };
    try {
      localStorage.setItem(CAM_SETTINGS_KEY, JSON.stringify(this.settings));
    } catch {}
  }

  resetSettings() {
    this.settings = { ...DEFAULT_CAMERA_SETTINGS };
    try {
      localStorage.setItem(CAM_SETTINGS_KEY, JSON.stringify(this.settings));
    } catch {}
  }

  setDroneMode(enabled, car) {
    this.droneMode = Boolean(enabled);
    if (this.droneMode && car) {
      this.dronePos.copy(this.currentPos);
      this.droneYaw = Math.atan2(
        this.currentLook.x - this.currentPos.x,
        this.currentLook.z - this.currentPos.z
      );
      this.dronePitch = -0.15;
    } else if (car) {
      this.orbitYaw = 0;
      this.orbitPitch = 0.18;
    }
  }

  _bindMouseOrbit(el) {
    el.addEventListener('contextmenu', (e) => e.preventDefault());

    el.addEventListener('mousedown', (e) => {
      if (e.button === 2) {
        this.isMouseOrbiting = true;
        this._lastMouseX = e.clientX;
        this._lastMouseY = e.clientY;
        this._lastManualOrbitTime = performance.now();
        el.style.cursor = 'grabbing';
      }
    });

    window.addEventListener('mousemove', (e) => {
      if (!this.isMouseOrbiting) return;
      const dx = e.clientX - this._lastMouseX;
      const dy = e.clientY - this._lastMouseY;
      this._lastMouseX = e.clientX;
      this._lastMouseY = e.clientY;

      if (this.droneMode) {
        this.droneYaw -= dx * 0.005;
        this.dronePitch = THREE.MathUtils.clamp(this.dronePitch - dy * 0.0045, -1.25, 1.15);
      } else {
        this.orbitYaw -= dx * 0.0055;
        this.orbitPitch = THREE.MathUtils.clamp(this.orbitPitch + dy * 0.0042, -0.10, 0.85);
      }
      this._lastManualOrbitTime = performance.now();
    });

    window.addEventListener('mouseup', (e) => {
      if (e.button === 2 && this.isMouseOrbiting) {
        this.isMouseOrbiting = false;
        el.style.cursor = '';
      }
    });

    el.addEventListener(
      'wheel',
      (e) => {
        if (MODES[this.modeIdx].back < 0) return;
        e.preventDefault();
        this.zoomOffset = THREE.MathUtils.clamp(this.zoomOffset + Math.sign(e.deltaY) * 0.9, -2.5, 8.5);
      },
      { passive: false }
    );

    // Mobil Dokunmatik 360° Bakış (1 parmak sürükle) & Yakınlaştırma (2 parmak pinch)
    el.addEventListener(
      'touchstart',
      (e) => {
        if (e.target !== el) return;
        if (e.touches.length === 1) {
          const t = e.touches[0];
          this._touchOrbitId = t.identifier;
          this.isMouseOrbiting = true;
          this._lastMouseX = t.clientX;
          this._lastMouseY = t.clientY;
          this._lastManualOrbitTime = performance.now();
        } else if (e.touches.length === 2) {
          this._touchOrbitId = null;
          this.isMouseOrbiting = false;
          const dx = e.touches[0].clientX - e.touches[1].clientX;
          const dy = e.touches[0].clientY - e.touches[1].clientY;
          this._touchPinchDist = Math.hypot(dx, dy);
        }
      },
      { passive: true }
    );

    el.addEventListener(
      'touchmove',
      (e) => {
        if (e.target !== el) return;
        if (e.touches.length === 2 && this._touchPinchDist > 0) {
          e.preventDefault();
          const dx = e.touches[0].clientX - e.touches[1].clientX;
          const dy = e.touches[0].clientY - e.touches[1].clientY;
          const dist = Math.hypot(dx, dy);
          const delta = (this._touchPinchDist - dist) * 0.028;
          this._touchPinchDist = dist;
          if (MODES[this.modeIdx].back >= 0) {
            this.zoomOffset = THREE.MathUtils.clamp(this.zoomOffset + delta, -2.5, 8.5);
          }
          return;
        }
        if (this._touchOrbitId === null) return;
        for (let i = 0; i < e.touches.length; i++) {
          const t = e.touches[i];
          if (t.identifier === this._touchOrbitId) {
            e.preventDefault();
            const dx = t.clientX - this._lastMouseX;
            const dy = t.clientY - this._lastMouseY;
            this._lastMouseX = t.clientX;
            this._lastMouseY = t.clientY;
            if (this.droneMode) {
              this.droneYaw -= dx * 0.006;
              this.dronePitch = THREE.MathUtils.clamp(this.dronePitch - dy * 0.005, -1.25, 1.15);
            } else {
              this.orbitYaw -= dx * 0.0065;
              this.orbitPitch = THREE.MathUtils.clamp(this.orbitPitch + dy * 0.0048, -0.10, 0.85);
            }
            this._lastManualOrbitTime = performance.now();
            break;
          }
        }
      },
      { passive: false }
    );

    const endTouchOrbit = (e) => {
      if (e.touches.length < 2) this._touchPinchDist = 0;
      if (this._touchOrbitId !== null) {
        let stillThere = false;
        for (let i = 0; i < e.touches.length; i++) {
          if (e.touches[i].identifier === this._touchOrbitId) stillThere = true;
        }
        if (!stillThere) {
          this._touchOrbitId = null;
          this.isMouseOrbiting = false;
        }
      }
    };
    el.addEventListener('touchend', endTouchOrbit, { passive: true });
    el.addEventListener('touchcancel', endTouchOrbit, { passive: true });
  }

  cycleMode() {
    this.modeIdx = (this.modeIdx + 1) % MODES.length;
    this.orbitYaw = 0;
    this.orbitPitch = 0.18;
    return MODES[this.modeIdx].name;
  }

  setMode(idx) {
    this.modeIdx = ((idx % MODES.length) + MODES.length) % MODES.length;
    this.orbitYaw = 0;
    this.orbitPitch = 0.18;
    return MODES[this.modeIdx].name;
  }

  getModeName() {
    return MODES[this.modeIdx].name;
  }

  snap(car) {
    this.initialized = false;
    this.orbitYaw = 0;
    this.orbitPitch = 0.18;
    this.update(car, 0.016);
  }

  update(car, dt, lookInput = { lookX: 0, lookY: 0 }, droneMove = null) {
    const mode = MODES[this.modeIdx];
    const clampedDt = Math.min(dt, 0.05);
    const now = performance.now();

    // Drone Fotoğraf Modu (P): WASD ile yayla üstünde serbestçe uç, sağ tıkla bak!
    if (this.droneMode) {
      if (Math.abs(lookInput.lookX) > 0.04 || Math.abs(lookInput.lookY) > 0.04) {
        this.droneYaw -= lookInput.lookX * 2.2 * clampedDt;
        this.dronePitch = THREE.MathUtils.clamp(this.dronePitch - lookInput.lookY * 1.6 * clampedDt, -1.25, 1.15);
      }
      if (droneMove) {
        const flySpeed = 28;
        const fx = Math.sin(this.droneYaw) * Math.cos(this.dronePitch);
        const fy = Math.sin(this.dronePitch);
        const fz = Math.cos(this.droneYaw) * Math.cos(this.dronePitch);
        const rx = -Math.cos(this.droneYaw);
        const rz = Math.sin(this.droneYaw);

        this.dronePos.x += (fx * droneMove.fwd + rx * droneMove.right) * flySpeed * clampedDt;
        this.dronePos.y += (fy * droneMove.fwd + droneMove.up) * flySpeed * clampedDt;
        this.dronePos.z += (fz * droneMove.fwd + rz * droneMove.right) * flySpeed * clampedDt;

        // Arabadan en fazla 220m uzaklaş ve yerin altına girme
        const gY = this.heightfield.getTerrainMeshY(this.dronePos.x, this.dronePos.z);
        this.dronePos.y = Math.max(gY + 1.5, Math.min(car.y + 160, this.dronePos.y));
        const dx = this.dronePos.x - car.x;
        const dz = this.dronePos.z - car.z;
        const dH = Math.hypot(dx, dz);
        if (dH > 220) {
          this.dronePos.x = car.x + (dx / dH) * 220;
          this.dronePos.z = car.z + (dz / dH) * 220;
        }
      }

      const lookT = new THREE.Vector3(
        this.dronePos.x + Math.sin(this.droneYaw) * Math.cos(this.dronePitch) * 20,
        this.dronePos.y + Math.sin(this.dronePitch) * 20,
        this.dronePos.z + Math.cos(this.droneYaw) * Math.cos(this.dronePitch) * 20
      );
      this.camera.position.copy(this.dronePos);
      this.camera.lookAt(lookT);
      return;
    }

    // 1. Xbox Sağ Çubuk ile 360° kamera bakışı
    const stickLookActive = Math.abs(lookInput.lookX) > 0.04 || Math.abs(lookInput.lookY) > 0.04;
    if (stickLookActive) {
      this.orbitYaw -= lookInput.lookX * 2.4 * clampedDt;
      this.orbitPitch = THREE.MathUtils.clamp(this.orbitPitch + lookInput.lookY * 1.5 * clampedDt, -0.10, 0.85);
      this._lastManualOrbitTime = now;
    }

    // 2. Sürüş sırasında serbest bakış bırakıldıktan 1.7 sn sonra yumuşakça arabanın arkasına dön
    const timeSinceManual = (now - this._lastManualOrbitTime) / 1000;
    if (!this.isMouseOrbiting && !stickLookActive && timeSinceManual > 1.7 && Math.abs(car.speed) > 2.2) {
      const recenter = 1 - Math.exp(-3.2 * clampedDt);
      this.orbitYaw += (0 - this.orbitYaw) * recenter;
      this.orbitPitch += (0.18 - this.orbitPitch) * recenter;
    }

    // 3. Dinamik viraj içi bakış (Forza tarzı) + R vitesinde kamerayı otomatik arkaya çevir!
    const inReverseGear = String(car.gear) === 'R';
    const targetRevYaw = !mode.isCockpit && inReverseGear && !this.isMouseOrbiting && !stickLookActive ? Math.PI : 0;
    this._reverseYawBlend += (targetRevYaw - this._reverseYawBlend) * (1 - Math.exp(-5.2 * clampedDt));

    const targetPeek =
      !this.isMouseOrbiting && !stickLookActive && !inReverseGear && Math.abs(this.orbitYaw) < 0.08
        ? -car.steerAngle * Math.min(1, Math.abs(car.speed) / 16) * 0.22
        : 0;
    this._smoothCornerPeek += (targetPeek - this._smoothCornerPeek) * (1 - Math.exp(-4.5 * clampedDt));

    let desiredX, desiredY, desiredZ, lookX, lookY, lookZ;

    if (mode.isCockpit && car.car?.getCockpitLocalOffset) {
      // Kokpit (İç Kamera): ayarlanabilir sürücü koltuk hizası (X/Y/Z/Eğim/FOV) + 360° kafa bakışı!
      const cs = this.settings;
      const clampedHeadYaw = THREE.MathUtils.clamp(this.orbitYaw, -2.25, 2.25);
      const localOff = car.car.getCockpitLocalOffset().clone();
      localOff.x -= cs.seatX; // +seatX sağa, -seatX sola
      localOff.y += cs.seatY;
      localOff.z += cs.seatZ;
      car.car.root.updateMatrixWorld(true);
      const eyeWorld = car.car.bodyTilt.localToWorld(localOff);
      desiredX = eyeWorld.x;
      desiredY = eyeWorld.y;
      desiredZ = eyeWorld.z;

      const viewYaw = car.yaw + clampedHeadYaw;
      const viewX = Math.sin(viewYaw);
      const viewZ = Math.cos(viewYaw);
      lookX = desiredX + viewX * mode.lookAhead;
      lookZ = desiredZ + viewZ * mode.lookAhead;
      lookY = desiredY - (this.orbitPitch - 0.18 - cs.seatPitch) * 14 - Math.sin(car.pitch) * 20 - 1.15;
    } else if (mode.back < 0) {
      // Kaput kamerası: R'ye alınca arka görüşe döner, sağ tıkla ±85° etrafa bakabilirsin
      const cs = this.settings;
      const clampedHeadYaw = THREE.MathUtils.clamp(this.orbitYaw, -1.48, 1.48);
      const fwdX = Math.sin(car.yaw);
      const fwdZ = Math.cos(car.yaw);
      const viewYaw = car.yaw + clampedHeadYaw + this._reverseYawBlend;
      const viewX = Math.sin(viewYaw);
      const viewZ = Math.cos(viewYaw);

      desiredX = car.x - fwdX * mode.back;
      desiredZ = car.z - fwdZ * mode.back;
      desiredY = car.y + mode.height + cs.seatY * 0.5;

      lookX = desiredX + viewX * mode.lookAhead;
      lookZ = desiredZ + viewZ * mode.lookAhead;
      lookY = desiredY - (this.orbitPitch - 0.18 - cs.seatPitch) * 14 - Math.sin(car.pitch) * 6;
    } else {
      // 3. şahıs 360° yörüngeli takip kamerası (R vitesinde otomatik arkaya döner + özel mesafe/yükseklik/açı!)
      const cs = this.settings;
      const speedBoost = Math.min(2.6, Math.abs(car.speed) * 0.085);
      const dist = Math.max(4.5, mode.back + this.zoomOffset + cs.chaseDist + speedBoost);
      const totalYaw = car.yaw + this.orbitYaw + this._smoothCornerPeek + this._reverseYawBlend;
      const effPitch = THREE.MathUtils.clamp(this.orbitPitch + cs.chasePitch, -0.10, 0.95);

      const horizDist = dist * Math.cos(effPitch);
      const vertHeight = Math.max(1.4, mode.height + cs.chaseHeight + dist * Math.sin(effPitch) - dist * 0.18);

      desiredX = car.x - Math.sin(totalYaw) * horizDist;
      desiredZ = car.z - Math.cos(totalYaw) * horizDist;
      desiredY = car.y + vertHeight;

      // Kameranın asla dağın/arazinin içine girmemesini sağla
      const groundAtCam = this.heightfield.getTerrainMeshY(desiredX, desiredZ);
      desiredY = Math.max(desiredY, groundAtCam + 1.9);

      const lookFwd = Math.abs(this.orbitYaw) > 0.2 ? 2.2 : mode.lookAhead;
      const lookYaw = car.yaw + this._smoothCornerPeek * 1.4 + this._reverseYawBlend;
      lookX = car.x + Math.sin(lookYaw) * lookFwd;
      lookZ = car.z + Math.cos(lookYaw) * lookFwd;
      lookY = car.y + mode.lookHeight;
    }

    if (!this.initialized || mode.isCockpit) {
      this.currentPos.set(desiredX, desiredY, desiredZ);
      this.currentLook.set(lookX, lookY, lookZ);
      this.initialized = true;
    } else {
      const stiff = this.isMouseOrbiting || stickLookActive ? 18.0 : mode.followStiff;
      const alpha = 1 - Math.exp(-stiff * clampedDt);
      this._tmpTargetPos.set(desiredX, desiredY, desiredZ);
      this._tmpTargetLook.set(lookX, lookY, lookZ);
      this.currentPos.lerp(this._tmpTargetPos, alpha);
      this.currentLook.lerp(this._tmpTargetLook, Math.min(1, alpha * 1.35));
    }

    const baseFov = this.settings.fov || 72;
    const targetFov = mode.isCockpit
      ? baseFov
      : mode.back < 0
        ? Math.max(54, baseFov - 4)
        : Math.max(52, baseFov - 10) + Math.min(10, Math.abs(car.speed) * 0.28);
    this.camera.fov += (targetFov - this.camera.fov) * (1 - Math.exp(-5 * clampedDt));
    this.camera.updateProjectionMatrix();

    this.camera.position.copy(this.currentPos);
    this.camera.lookAt(this.currentLook);
  }
}
