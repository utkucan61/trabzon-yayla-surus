/**
 * Trabzon Yayla Sürüş — Ana Giriş Noktası (Tam Pro Sürüm)
 * - Gerçek uydu orman haritası (forest.json) + 235 gerçek uydu binası + Kefli Obası yolları
 * - 24 saatlik gerçek zaman döngüsü, Karadeniz yağmuru, uçan kuşlar, çiçek öbekleri
 * - 5 vitesli akıcı 4x4 fizik, toz bulutu, 360° sağ tık/sağ çubuk kamera, drone foto modu (P)
 * - Sinyal (Q/E), Dörtlü (X), Far (L), Korna (H), GPS Navigasyon Rotası, Hızlı Konvoy Mesajları
 */

import * as THREE from '../vendor/three.module.min.js';
import { latLonToWorld } from './shared/geo.js';
import { loadCachedWorldRegions } from './world/regionManager.js';
import { RoadIndex } from './world/roadIndex.js';
import { createYaylaEnvironment } from './world/environment.js';
import { WorldChunkManager } from './world/chunkManager.js';
import { YaylaGrassField } from './world/grassField.js';
import { CinematicPostProcess } from './world/postProcess.js';
import { YaylaLandmarksManager } from './world/landmarks.js';
import { YaylaWildlifeManager } from './world/wildlife.js';
import { YaylaTrafficManager } from './world/traffic.js';
import { GpsRouter } from './world/gpsRouter.js';
import { VehicleInput } from './vehicle/input.js';
import { createCarModel } from './vehicle/carModel.js';
import { ArcadeCarController } from './vehicle/carPhysics.js';
import { CameraRig } from './vehicle/cameraRig.js';
import { DustParticleSystem } from './vehicle/dustParticles.js';
import { TireTrackSystem } from './vehicle/tireTracks.js';
import { YaylaAudioEngine } from './vehicle/sound.js';
import { GameHud } from './ui/hud.js';
import { ConvoyNetwork } from './multiplayer/convoyNet.js';
import { RemotePlayersManager } from './multiplayer/remotePlayers.js';
import { ConvoyPanel } from './ui/convoyPanel.js';
import { YaylaPanel } from './ui/yaylaPanel.js';
import { ControlsPanel } from './ui/controlsPanel.js';
import { CameraPanel } from './ui/cameraPanel.js';
import { MobileControls, detectTouchMobileDevice } from './ui/mobileControls.js';

async function startGame() {
  const loaderEl = document.getElementById('loadingOverlay');
  const loaderText = document.getElementById('loadingText');

  const setLoading = (msg) => {
    if (loaderText) loaderText.textContent = msg;
  };

  try {
    setLoading('Yerel harita kataloğu okunuyor...');
    const catalog = await (await fetch('./data/regions.json', { cache: 'no-store' })).json();
    const defaultRegion = catalog.regions.find((r) => r.id === catalog.defaultRegion) || catalog.regions[0];

    setLoading('Uydu orman, bina ve harita verileri yükleniyor...');
    const {
      mergedOsm,
      heightfield,
      forestSampler,
      regionStatuses,
      teleportPoints,
    } = await loadCachedWorldRegions(catalog);

    setLoading('3D dağ arazisi ve yol ağı hazırlanıyor...');
    const isMobileDevice = detectTouchMobileDevice();
    if (isMobileDevice) {
      heightfield.setTerrainSegments(88);
    }
    const roadIndex = new RoadIndex(mergedOsm, heightfield);
    heightfield.attachRoadIndex(roadIndex);

    const container = document.getElementById('gameCanvasHost');
    const renderer = new THREE.WebGLRenderer({
      antialias: true,
      powerPreference: 'high-performance',
      precision: 'highp',
    });
    renderer.setPixelRatio(Math.min(window.devicePixelRatio || 1, isMobileDevice ? 1.05 : 1.45));
    renderer.setSize(window.innerWidth, window.innerHeight);
    renderer.shadowMap.enabled = !isMobileDevice;
    renderer.shadowMap.type = THREE.PCFSoftShadowMap;
    renderer.toneMapping = THREE.ACESFilmicToneMapping;
    renderer.toneMappingExposure = isMobileDevice ? 1.12 : 1.06;
    container.appendChild(renderer.domElement);

    const scene = new THREE.Scene();
    const camera = new THREE.PerspectiveCamera(60, window.innerWidth / window.innerHeight, 0.14, isMobileDevice ? 2800 : 6000);

    const postProcess = new CinematicPostProcess(renderer, { isMobile: isMobileDevice });
    const env = createYaylaEnvironment(scene, renderer, heightfield.baseElevation, { isMobile: isMobileDevice });
    const chunkManager = new WorldChunkManager(
      scene,
      mergedOsm,
      heightfield,
      roadIndex,
      forestSampler,
      env.weatherUniforms,
      { isMobile: isMobileDevice }
    );
    const grassField = new YaylaGrassField(
      scene,
      heightfield,
      roadIndex,
      forestSampler,
      chunkManager,
      env.weatherUniforms
    );
    if (isMobileDevice) {
      grassField.setQuality('low');
    }
    const landmarks = new YaylaLandmarksManager(scene, heightfield, mergedOsm);
    const wildlife = new YaylaWildlifeManager(scene, heightfield, roadIndex, forestSampler, { isMobile: isMobileDevice });
    const traffic = new YaylaTrafficManager(scene, roadIndex, heightfield, { isMobile: isMobileDevice });
    const gpsRouter = new GpsRouter(scene, roadIndex, heightfield);

    const carModel = createCarModel({
      color: '#d94832',
      enableSpotlights: !isMobileDevice,
      isMobile: isMobileDevice,
    });
    scene.add(carModel.root);
    const car = new ArcadeCarController(carModel, heightfield, roadIndex);

    // Canlı Dikiz ve Yan Ayna Render Hedefi (masaüstü kokpitte ~20 Hz çalışır; mobilde ekstra sahne render'ı atlanır!)
    const mirrorRT = isMobileDevice
      ? null
      : new THREE.WebGLRenderTarget(256, 128, {
          minFilter: THREE.LinearFilter,
          magFilter: THREE.LinearFilter,
        });
    const mirrorCam = isMobileDevice ? null : new THREE.PerspectiveCamera(62, 2.0, 0.35, 420);
    if (mirrorRT) {
      carModel.setMirrorTexture(mirrorRT.texture);
    }

    const dustParticles = new DustParticleSystem(scene, { isMobile: isMobileDevice });
    const tireTracks = new TireTrackSystem(scene, heightfield, { isMobile: isMobileDevice });
    const audioEngine = new YaylaAudioEngine();
    const unlockOnce = () => audioEngine.unlock();
    window.addEventListener('pointerdown', unlockOnce, { once: true });
    window.addEventListener('keydown', unlockOnce, { once: true });

    const spawnWorld = latLonToWorld(
      defaultRegion.spawnPoint.lat,
      defaultRegion.spawnPoint.lon,
      catalog.worldOrigin
    );
    const spawnPose = roadIndex.findNearestRoadPose(spawnWorld.x, spawnWorld.z, true, 1, 0.15);
    if (spawnPose) {
      car.teleportTo(spawnPose.x, spawnPose.z, spawnPose.yaw);
    } else {
      car.teleportTo(spawnWorld.x, spawnWorld.z, Math.PI * 0.5);
    }

    setLoading('Erikbeli Yaylası, 3D çimenler ve gerçek çam ormanları kuruluyor...');
    chunkManager.update(car.x, car.z, true);
    grassField.update(car.x, car.z, true);

    const cameraRig = new CameraRig(camera, heightfield, renderer.domElement);
    cameraRig.snap(car);

    const hud = new GameHud(mergedOsm, defaultRegion, roadIndex, { isMobile: isMobileDevice });
    hud.setCameraLabel(cameraRig.getModeName());

    // Konvoy Ağı
    const remotePlayers = new RemotePlayersManager(scene, heightfield);

    // Hata 5 Çözümü: TÜM Nesnelerle Gerçekçi 3D Katı Çarpışma (Evler, Çamlar, Kayalar, Direkler, Çeşmeler, Trafik & Kuzenler!)
    car.setCollidersProvider((cx, cz, radius) => {
      const list = chunkManager.queryColliders(cx, cz, radius);
      const r2 = (radius + 3.0) * (radius + 3.0);
      if (landmarks.colliders) {
        for (let i = 0; i < landmarks.colliders.length; i++) {
          const c = landmarks.colliders[i];
          const dx = c.x - cx;
          const dz = c.z - cz;
          if (dx * dx + dz * dz <= r2) list.push(c);
        }
      }
      if (traffic.enabled && traffic.agents) {
        const limit = traffic._activeCount();
        for (let i = 0; i < limit; i++) {
          const a = traffic.agents[i];
          if (!a.model.root.visible) continue;
          const dx = a.x - cx;
          const dz = a.z - cz;
          const d2 = dx * dx + dz * dz;
          if (d2 <= r2) {
            list.push({ type: 'circle', x: a.x, z: a.z, r: 1.42 });
            if (d2 < 10.5) a.curSpeed = 0;
          }
        }
      }
      for (const rp of remotePlayers.players.values()) {
        const dx = rp.x - cx;
        const dz = rp.z - cz;
        if (dx * dx + dz * dz <= r2) {
          list.push({ type: 'circle', x: rp.x, z: rp.z, r: 1.42 });
        }
      }
      return list;
    });
    let convoyPanel = null;
    let yaylaPanel = null;
    let signalMode = 0; // 0: kapalı, 1: sol, 2: sağ, 3: dörtlü
    let autoLightsNightTriggered = false;

    const convoyNet = new ConvoyNetwork({
      onStatus: (state, msg, info) => {
        convoyPanel?.setStatus(state, msg, info);
        if (state === 'connected') {
          hud.showToast(
            info?.role === 'host'
              ? `Oda kuruldu! Kod: ${info.roomCode}`
              : `${info?.roomCode} konvoyuna katıldın!`
          );
        }
      },
      onRoster: (roster, myId) => {
        remotePlayers.syncRosterMeta(roster, myId);
        convoyPanel?.setRoster(roster, myId);
      },
      onPeerJoined: (name) => hud.showToast(`${name} konvoya katıldı!`),
      onPeerLeft: (peerId, name) => {
        remotePlayers.removePlayer(peerId);
        if (name) hud.showToast(`${name} konvoydan ayrıldı`);
      },
      onRemoteState: (peerId, state, meta) => {
        remotePlayers.applyState(peerId, state, meta);
      },
      onRemoteHorn: (peerId, name) => {
        const dist = remotePlayers.getDistanceTo(peerId) ?? 120;
        audioEngine.beep(dist, 0.25);
        if (name && dist < 350) hud.showToast(`${name} korna çaldı!`);
      },
      onRemoteChat: (peerId, name, text) => {
        remotePlayers.showChatOnPlayer(peerId, text);
        hud.showToast(`${name}: "${text}"`);
      },
      onSpawnAnchor: (anchor) => {
        const backDist = 8.0;
        const sx = anchor.x - Math.sin(anchor.yaw) * backDist;
        const sz = anchor.z - Math.cos(anchor.yaw) * backDist;
        car.teleportTo(sx, sz, anchor.yaw);
        chunkManager.update(car.x, car.z, true);
        cameraRig.snap(car);
        hud.showToast('Konvoyun arkasına konumlandın — iyi sürüşler!');
      },
      onClearRemotes: () => remotePlayers.clearAll(),
      onError: (errMsg) => convoyPanel?.showError(errMsg),
    });

    const sendQuickChat = (text) => {
      carModel.showChatBubble(text);
      convoyNet.sendChat(text);
      hud.showToast(`Konvoy Mesajı: "${text}"`);
    };

    convoyPanel = new ConvoyPanel({
      network: convoyNet,
      remotePlayers,
      onLocalProfileChange: (prof) => {
        carModel.setColor(prof.color);
        if (prof.plate) carModel.setPlateText(prof.plate);
        if (prof.vehicleType) carModel.setVehicleType(prof.vehicleType);
      },
      onQuickChat: sendQuickChat,
      onToast: (msg) => hud.showToast(msg),
    });

    convoyPanel.bindStateProvider(() => ({
      x: car.x,
      y: car.y,
      z: car.z,
      yaw: car.yaw,
      pitch: car.pitch,
      roll: car.roll,
      speed: car.speed,
      steer: car.steerAngle,
      braking: car.isBraking,
      lights: carModel.getHighBeam() ? 2 : carModel.getHeadlights() ? 1 : 0,
      signals: signalMode,
    }));

    // Atmosfer, Sinyal, Yağmur ve GPS Yardımcıları
    const syncNightHouseAndLights = () => {
      const nl = env.getNightLevel();
      chunkManager.setNightLighting(nl);
      if (nl > 0.72 && !autoLightsNightTriggered) {
        autoLightsNightTriggered = true;
        if (!carModel.getHeadlights()) {
          carModel.setHeadlights(true);
        }
      } else if (nl < 0.3) {
        autoLightsNightTriggered = false;
      }
    };

    const applyTimeMode = (mode) => {
      const preset = env.setTimeMode(mode);
      syncNightHouseAndLights();
      yaylaPanel?.syncUI(carModel.getHeadlights(), signalMode);
      hud.showToast(`Zaman: ${preset.label}`);
    };

    const applyHourSlide = (h) => {
      env.setHour(h);
      syncNightHouseAndLights();
      yaylaPanel?.syncUI(carModel.getHeadlights(), signalMode);
    };

    const applyClockSpeed = (speed) => {
      env.setClockSpeed(speed);
      yaylaPanel?.syncUI(carModel.getHeadlights(), signalMode);
      const lbl = speed === 0 ? 'Sabit' : speed === 1 ? 'Yavaş Akış' : 'Hızlı Akış';
      hud.showToast(`Saat Döngüsü: ${lbl}`);
    };

    const applyFogMode = (mode) => {
      const preset = env.setFogMode(mode);
      if (!preset) return;
      yaylaPanel?.syncUI(carModel.getHeadlights(), signalMode);
      hud.showToast(`Sis: ${preset.label}`);
    };

    const applyWeatherMode = (mode) => {
      const preset = env.setWeatherMode(mode);
      if (!preset) return;
      yaylaPanel?.syncUI(carModel.getHeadlights(), signalMode);
      hud.showToast(`Hava Durumu: ${preset.label}`);
    };

    const applySnowSlide = (val) => {
      env.setSnowAmount(val);
      yaylaPanel?.syncUI(carModel.getHeadlights(), signalMode);
    };

    const applyQualityMode = (mode) => {
      const q = env.setQualityMode(mode);
      if (!q) return;
      postProcess.setQuality(mode);
      grassField.setQuality(mode);
      grassField.update(car.x, car.z, true);
      yaylaPanel?.syncUI(carModel.getHeadlights(), signalMode);
      hud.showToast(`Grafik Kalitesi: ${q.label}`);
    };

    const toggleTraffic = () => {
      const mode = traffic.cycleDensityMode();
      yaylaPanel?.setTrafficState(mode);
      const msg =
        mode === 'dense'
          ? 'Yayla trafiği: Yoğun (38 yerel 61 plakalı kamyon, dolmuş, panelvan & araç)'
          : mode === 'normal'
            ? 'Yayla trafiği: Normal (18 yerel araç)'
            : 'Yayla trafiği kapatıldı';
      hud.showToast(msg);
    };

    const switchToCockpit = () => {
      if (photoModeOn) return;
      const modeName = cameraRig.setMode(2);
      hud.setCameraLabel(modeName);
      hud.showToast(`Kamera: ${modeName}`);
    };

    const toggleLights = () => {
      const next = !carModel.getHeadlights();
      carModel.setHeadlights(next);
      yaylaPanel?.syncUI(next, signalMode);
      hud.showToast(next ? 'Farlar açıldı' : 'Farlar kapatıldı');
    };

    const setSignal = (mode) => {
      signalMode = signalMode === mode ? 0 : mode;
      carModel.setSignalMode(signalMode);
      yaylaPanel?.syncUI(carModel.getHeadlights(), signalMode);
      const names = ['Sinyaller kapalı', 'Sol Sinyal', 'Sağ Sinyal', 'Dörtlü Flaşör'];
      hud.showToast(names[signalMode]);
    };

    const triggerShortHorn = () => {
      audioEngine.beep(0, 0.28);
      convoyNet.sendHorn();
    };

    const resolvePointWorld = (pt) =>
      typeof pt.x === 'number' && typeof pt.z === 'number'
        ? { x: pt.x, z: pt.z }
        : latLonToWorld(pt.lat, pt.lon, catalog.worldOrigin);

    const startGpsRoute = (pt) => {
      const w = resolvePointWorld(pt);
      const ok = gpsRouter.setDestination(car.x, car.z, { name: pt.name, x: w.x, z: w.z });
      if (ok) {
        const km = (gpsRouter.remainingMeters / 1000).toFixed(1);
        hud.showToast(`GPS Rota çizildi → ${pt.name} (${km} km)`);
      }
    };

    const teleportToPoint = (pt) => {
      if (pt.spawnPose) {
        car.teleportTo(pt.spawnPose.x, pt.spawnPose.z, pt.spawnPose.yaw);
      } else {
        const w = resolvePointWorld(pt);
        const pose = roadIndex.findNearestRoadPose(w.x, w.z, true, 1, 0);
        if (pose && pose.dist < 500) {
          car.teleportTo(pose.x, pose.z, pose.yaw);
        } else {
          const anyPose = roadIndex.findNearestRoadPose(w.x, w.z, false, 1, 0);
          if (anyPose) car.teleportTo(anyPose.x, anyPose.z, anyPose.yaw);
          else car.teleportTo(w.x, w.z, 0);
        }
      }
      chunkManager.update(car.x, car.z, true);
      grassField.update(car.x, car.z, true);
      cameraRig.snap(car);
      hud.showToast(`${pt.name} (${car.getAltitude().toLocaleString('tr-TR')} m)`);
    };

    yaylaPanel = new YaylaPanel({
      env,
      teleportPoints,
      regionStatuses,
      onTimeChange: applyTimeMode,
      onHourSlide: applyHourSlide,
      onClockSpeedChange: applyClockSpeed,
      onFogChange: applyFogMode,
      onWeatherChange: applyWeatherMode,
      onSnowSlide: applySnowSlide,
      onQualityChange: applyQualityMode,
      onTrafficToggle: toggleTraffic,
      onCockpitQuick: switchToCockpit,
      onLightsToggle: toggleLights,
      onHazardToggle: () => setSignal(3),
      onHornBeep: triggerShortHorn,
      onGpsSelect: startGpsRoute,
      onGpsClear: () => {
        gpsRouter.clear();
        hud.showToast('GPS rotası kapatıldı');
      },
      onTeleport: teleportToPoint,
    });
    yaylaPanel.setTrafficState(traffic.getDensityMode());

    document.getElementById('btnConvoyToggle')?.addEventListener('click', () => {
      document.getElementById('yaylaPanel')?.classList.remove('open');
      document.getElementById('controlsPanel')?.classList.remove('open');
      document.getElementById('cameraPanel')?.classList.remove('open');
    });

    // Drone Fotoğraf Modu (P)
    let photoModeOn = false;
    const togglePhotoMode = () => {
      photoModeOn = !photoModeOn;
      document.body.classList.toggle('photo-mode', photoModeOn);
      cameraRig.setDroneMode(photoModeOn, car);
      hud.showToast(
        photoModeOn
          ? 'Drone Foto Modu: WASD + Boşluk/Shift ile uç, Sağ Tıkla bak (Çıkmak için P)'
          : 'Sürüş moduna dönüldü'
      );
    };

    const triggerStarter = () => {
      audioEngine.unlock();
      if (car.restartEngine()) {
        audioEngine.playStarterCrank();
        hud.showToast('Motor çalıştırıldı!');
      }
    };

    const input = new VehicleInput({
      onCameraToggle: () => {
        if (photoModeOn) return;
        const modeName = cameraRig.cycleMode();
        hud.setCameraLabel(modeName);
        hud.showToast(`Kamera: ${modeName}`);
      },
      onResetToRoad: () => {
        car.resetToNearestRoad();
        cameraRig.snap(car);
        hud.showToast('En yakın yola dönüldü');
      },
      onMinimapToggle: () => hud.toggleMinimapZoom(),
      onLightsToggle: toggleLights,
      onSignalLeft: () => setSignal(1),
      onSignalRight: () => setSignal(2),
      onHazardToggle: () => setSignal(3),
      onTimeCycle: () => {
        const order = ['day', 'sunset', 'night'];
        const next = order[(order.indexOf(env.getTimeMode()) + 1) % order.length];
        applyTimeMode(next);
      },
      onFogCycle: () => {
        const order = ['clear', 'light', 'thick'];
        const next = order[(order.indexOf(env.getFogMode()) + 1) % order.length];
        applyFogMode(next);
      },
      onPhotoModeToggle: togglePhotoMode,
      onStarter: triggerStarter,
      onShiftUp: () => {
        if (photoModeOn) return;
        const ok = car.shiftUp(lastClutchValue);
        if (ok) {
          input.rumble(0.16, 50);
          hud.showToast(`Vites: ${car.gear}`);
        } else if (car.clutchWarning) {
          input.rumble(0.24, 70);
          hud.showToast('Debriyaja basarak vites büyüt!');
        }
      },
      onShiftDown: () => {
        if (photoModeOn) return;
        const ok = car.shiftDown(lastClutchValue);
        if (ok) {
          input.rumble(0.16, 50);
          hud.showToast(`Vites: ${car.gear}`);
        } else if (car.clutchWarning) {
          input.rumble(0.24, 70);
          hud.showToast('Debriyaja basarak vites küçült!');
        }
      },
      onGamepadChange: (connected) => {
        hud.setGamepadStatus(connected);
        hud.showToast(connected ? 'Oyun kolu / direksiyon bağlandı' : 'Oyun kolu çıkarıldı');
      },
    });

    const initCtrlSettings = input.getSettings();
    car.setTransmissionMode(initCtrlSettings.transmissionMode || 'auto');
    car.setClutchTuning({
      bitePoint: initCtrlSettings.clutchBitePoint ?? 0.52,
      stallEnabled: initCtrlSettings.clutchStallEnabled !== false,
    });

    // Mobilde ilk açılışta yüksek FPS için 'low' (Akıcı Mobil: gölgesiz, post-process'siz, 3D çimensiz) uygula!
    if (isMobileDevice) {
      env.setQualityMode('low');
      postProcess.setQuality('low');
      grassField.setQuality('low');
      yaylaPanel?.syncUI(carModel.getHeadlights(), signalMode);
    }

    let mobileControls = null;

    const applyTransmissionMode = (mode) => {
      input.updateSettings({ transmissionMode: mode });
      car.setTransmissionMode(mode);
      mobileControls?.syncTransmissionMode(mode);
      controlsPanel?.syncExternal();
      const lbl =
        mode === 'auto'
          ? 'Otomatik Vites (Debriyaj Gizli)'
          : mode === 'manual'
            ? 'Manuel Vites (Vites +/-)'
            : 'Manuel + Debriyaj (Kavrama Noktalı)';
      hud.showToast(`Vites Modu: ${lbl}`);
    };

    const controlsPanel = new ControlsPanel({
      input,
      onTransmissionChange: (mode) => {
        car.setTransmissionMode(mode);
        mobileControls?.syncTransmissionMode(mode);
        const lbl =
          mode === 'auto'
            ? 'Otomatik Vites (Debriyaj Gizli)'
            : mode === 'manual'
              ? 'Manuel Vites (Kulakçık / Vites +/-)'
              : 'Manuel + Debriyaj (Gerçekçi Kavrama Noktası)';
        hud.showToast(`Vites Modu: ${lbl}`);
      },
      onMobileSettingsChange: async (askTiltPerm = false) => {
        if (askTiltPerm && mobileControls) {
          const ok = await mobileControls.enableTiltIfSupported();
          if (!ok) {
            input.updateSettings({ mobileSteerMode: 'wheel' });
            controlsPanel.syncExternal();
          }
        }
        mobileControls?.applySettings();
      },
      onClutchTuningChange: (patch) => {
        car.setClutchTuning(patch);
      },
      onToast: (msg) => hud.showToast(msg),
    });

    const resizeRenderer = () => {
      camera.aspect = window.innerWidth / window.innerHeight;
      camera.updateProjectionMatrix();
      renderer.setSize(window.innerWidth, window.innerHeight);
      postProcess.resize();
    };

    mobileControls = new MobileControls({
      input,
      onTransmissionCycle: () => {
        const order = ['auto', 'manual', 'manual_clutch'];
        const cur = car.getTransmissionMode();
        const next = order[(order.indexOf(cur) + 1) % order.length];
        applyTransmissionMode(next);
      },
      onSteerModeCycle: async () => {
        const order = ['wheel', 'buttons', 'tilt'];
        const cur = input.getSettings().mobileSteerMode || 'wheel';
        let next = order[(order.indexOf(cur) + 1) % order.length];
        if (next === 'tilt') {
          const ok = await mobileControls.enableTiltIfSupported();
          if (!ok) next = 'wheel';
        }
        input.updateSettings({ mobileSteerMode: next });
        mobileControls.applySettings();
        controlsPanel.syncExternal();
        const names = { wheel: 'Direksiyon Simidi (Açısal)', buttons: 'Sol / Sağ Tuşlu Direksiyon', tilt: 'Eğim (Jiroskop)' };
        hud.showToast(`Direksiyon: ${names[next]}`);
      },
      onShiftUp: () => input.callbacks.onShiftUp?.(),
      onShiftDown: () => input.callbacks.onShiftDown?.(),
      onCameraToggle: () => input.callbacks.onCameraToggle?.(),
      onLightsToggle: toggleLights,
      onSignalLeft: () => setSignal(1),
      onSignalRight: () => setSignal(2),
      onHazardToggle: () => setSignal(3),
      onResetToRoad: () => input.callbacks.onResetToRoad?.(),
      onOpenControls: () => {
        document.getElementById('convoyPanel')?.classList.remove('open');
        document.getElementById('yaylaPanel')?.classList.remove('open');
        document.getElementById('cameraPanel')?.classList.remove('open');
        document.getElementById('controlsPanel')?.classList.toggle('open');
      },
      onStarter: triggerStarter,
      onToast: (msg) => hud.showToast(msg),
      onLandscapeEnter: () => {
        resizeRenderer();
        audioEngine.unlock();
        hud.showToast('Yatay ekran hazır — İyi sürüşler!');
      },
    });

    const cameraPanel = new CameraPanel({
      cameraRig,
      onToast: (msg) => hud.showToast(msg),
    });

    const btnAudio = document.getElementById('btnAudioToggle');
    btnAudio?.addEventListener('click', () => {
      audioEngine.unlock();
      const muted = audioEngine.toggleMute();
      btnAudio.textContent = muted ? 'Ses: Kapalı' : 'Ses: Açık';
      hud.showToast(muted ? 'Ses kapatıldı' : 'Motor, yağmur ve doğa sesi açıldı');
    });

    document.getElementById('minimapWrap')?.addEventListener('click', () => hud.toggleMinimapZoom());
    document.getElementById('btnCamera')?.addEventListener('click', () => {
      const modeName = cameraRig.cycleMode();
      hud.setCameraLabel(modeName);
      hud.showToast(`Kamera: ${modeName}`);
    });
    document.getElementById('btnResetRoad')?.addEventListener('click', () => {
      car.resetToNearestRoad();
      cameraRig.snap(car);
      hud.showToast('En yakın yola dönüldü');
    });

    window.addEventListener('resize', resizeRenderer);

    if (loaderEl) {
      loaderEl.classList.add('hidden');
      setTimeout(() => loaderEl.remove(), 400);
    }

    hud.showToast('Erikbeli Yaylası hazır — Uydu ormanı & gerçek evler yüklendi!');

    const carPosVec = new THREE.Vector3();
    const idleControls = { throttle: 0, brake: 0, steer: 0, handbrake: false, horn: false, lookX: 0, lookY: 0 };
    let lastTime = performance.now();
    let rosterRefreshAcc = 0;
    let clockUiAcc = 0;
    let wasHonking = false;
    let lastClutchValue = 0;
    let mirrorFrameCount = 0;

    // 5 Dakikalık AFK Otomatik Odadan Atma Takibi (4:30'da uyarı, 5:00'da çıkar!)
    const AFK_WARN_MS = 270000;
    const AFK_KICK_MS = 300000;
    let lastActivityMs = performance.now();
    let afkWarned = false;
    let wasConvoyConnected = false;
    const markActive = () => {
      lastActivityMs = performance.now();
      afkWarned = false;
    };
    window.addEventListener('keydown', markActive, { passive: true });
    window.addEventListener('pointerdown', markActive, { passive: true });
    window.addEventListener('wheel', markActive, { passive: true });

    function frame(now) {
      requestAnimationFrame(frame);
      const dt = Math.min(0.05, Math.max(0.001, (now - lastTime) / 1000));
      lastTime = now;

      // Mobilde telefon henüz dikeydeyse (yan döndürme ekranı açıkken) CPU/GPU'yu yorma
      if (mobileControls?.isPortraitBlocked()) {
        return;
      }

      mobileControls?.update(dt, car, {
        lightsOn: carModel.getHeadlights(),
        signalMode,
      });

      const controls = input.poll();
      lastClutchValue = controls.clutch || 0;

      // AFK hareket kontrolü (direksiyon, gaz, fren, el freni, korna veya araç hızı)
      const isDrivingActive =
        controls.throttle > 0.05 ||
        controls.brake > 0.05 ||
        Math.abs(controls.steer) > 0.06 ||
        controls.handbrake ||
        controls.horn ||
        Math.abs(car.speed) > 0.6;
      const isOnlineNow = convoyNet.isConnected();
      if (isOnlineNow && !wasConvoyConnected) {
        markActive();
      }
      wasConvoyConnected = isOnlineNow;
      if (isDrivingActive) {
        markActive();
      } else if (isOnlineNow) {
        const idleMs = now - lastActivityMs;
        if (idleMs >= AFK_KICK_MS) {
          convoyNet.leaveRoom('afk');
          convoyPanel.showError('5 dakika hareketsiz kaldığın için AFK nedeniyle odadan çıkarıldın. Tekrar girmek için "Katıl"a bas.');
          convoyPanel.panel?.classList.add('open');
          markActive();
        } else if (idleMs >= AFK_WARN_MS && !afkWarned) {
          afkWarned = true;
          hud.showToast('30 sn içinde hareket etmezsen AFK nedeniyle odadan çıkarılacaksın!');
        }
      }

      const inCockpit = !photoModeOn && cameraRig.getModeName().includes('Kokpit');
      const liveWeather = {
        snowAmount: env.getSnowAmount(),
        wetness: env.getWetness(),
        rainIntensity: env.getRainIntensity(),
        snowIntensity: env.getSnowIntensity(),
        wiperActive: env.getRainIntensity() > 0 || env.getSnowIntensity() > 0,
        inCockpit,
      };

      if (!photoModeOn) {
        if (controls.horn && !wasHonking) {
          audioEngine.start();
          convoyNet.sendHorn();
        } else if (!controls.horn && wasHonking) {
          audioEngine.stop();
        }
        wasHonking = controls.horn;
        carModel.setHighBeam(Boolean(controls.highBeam));
        car.update(dt, controls, liveWeather);
      } else {
        carModel.setHighBeam(false);
        car.update(dt, idleControls, liveWeather);
      }

      dustParticles.update(dt, car, liveWeather);
      tireTracks.update(car, liveWeather);
      if (!isMobileDevice) {
        wildlife.update(dt, car, !photoModeOn && Boolean(controls.horn));
      }
      traffic.update(dt, car, env.isNight());
      landmarks.update(dt, car, {
        time: env.weatherUniforms.uTime.value,
        wind: env.weatherUniforms.uWind.value,
        snowAmount: liveWeather.snowAmount,
        nightLevel: env.getNightLevel(),
      });
      if (car.justShifted) {
        audioEngine.playShiftClick();
      }
      if (car.justStalled) {
        audioEngine.playStallClunk();
        input.vibratePhone(45);
        input.rumble(0.42, 130);
        hud.showToast('Motor stop etti! MARŞ butonuna bas veya Debriyaj + Gaz ver');
      }
      if (car.justRestarted) {
        audioEngine.playStarterCrank();
        hud.showToast('Motor çalıştırıldı!');
      }
      if (car.impactPulse > 0.20) {
        audioEngine.playImpactThud(car.impactPulse);
      }
      audioEngine.updateDrive({
        rpm: car.rpm,
        speed: car.speed,
        throttle: photoModeOn ? 0 : controls.throttle,
        surface: car.surface,
        rainIntensity: env.getRainIntensity(),
        isNight: env.isNight(),
        inCockpit,
        signalMode,
        wiperActive: liveWeather.wiperActive,
        stalled: car.stalled,
        clutchLug: car.clutchLugIntensity || 0,
      });

      // Dengeli, Abartısız Çift-Motorlu Titreşim (Xbox Kolu & Direksiyon Seti!)
      if (!photoModeOn && input.gamepadConnected) {
        const spdAbs = Math.abs(car.speed);
        if (car.impactPulse > 0.12) {
          input.rumble(Math.min(0.75, 0.25 + car.impactPulse), 95);
        } else if (car.justShifted) {
          input.rumble(0.18, 55);
        } else if (car.clutchWarning) {
          input.rumble(0.28, 75);
        } else if (controls.handbrake && spdAbs > 6) {
          input.rumble(0.32, 75);
        } else if (spdAbs > 1.8) {
          const spdNorm = Math.min(1, spdAbs / 24);
          if (car.surface === 'offroad') {
            input.rumbleSurface(0.16 + spdNorm * 0.22, 0.10 + spdNorm * 0.16);
          } else if (car.surface === 'dirt') {
            input.rumbleSurface(0.10 + spdNorm * 0.18, 0.05 + spdNorm * 0.10);
          } else if (spdAbs > 18) {
            // Beton yolda sadece 65+ km/s üstü çok hafif yol dokusu hissi
            input.rumbleSurface(0.05 + (spdNorm - 0.7) * 0.12, 0);
          }
        }
      }

      remotePlayers.update(dt, car);
      const droneMove = photoModeOn ? input.getDroneMove() : null;
      cameraRig.update(car, dt, { lookX: controls.lookX, lookY: controls.lookY }, droneMove);
      controlsPanel.updateLiveMonitor();

      car.getPositionVector(carPosVec);
      env.updateFocus(carPosVec, dt);
      chunkManager.update(car.x, car.z, false);
      grassField.update(car.x, car.z, false);

      // Akan saat veya biriken kar örtüsünde paneli yumuşakça güncelle
      clockUiAcc += dt;
      if (clockUiAcc >= 0.4) {
        clockUiAcc = 0;
        if (env.getClockSpeed() > 0 || env.getSnowIntensity() > 0 || env.getSnowAmount() > 0) {
          syncNightHouseAndLights();
          yaylaPanel?.syncUI(carModel.getHeadlights(), signalMode);
        }
      }

      const gpsStep = gpsRouter.update(car.x, car.z);
      if (gpsStep.arrived) {
        hud.showToast(`${gpsStep.arrivedName} hedefine ulaştın!`);
      }

      // Canlı İç & Yan Aynalar: masaüstünde kokpitteyken ~20 Hz arka görüşü aynalara yansıt (mobilde kapalı -> 2x FPS!)
      if (mirrorRT && mirrorCam && inCockpit && ++mirrorFrameCount % 3 === 0) {
        const fwdX = Math.sin(car.yaw);
        const fwdZ = Math.cos(car.yaw);
        mirrorCam.position.set(car.x - fwdX * 0.25, car.y + 1.84, car.z - fwdZ * 0.25);
        mirrorCam.lookAt(
          car.x - fwdX * 48,
          car.y + 1.55 + Math.sin(car.pitch) * 16,
          car.z - fwdZ * 48
        );
        carModel.root.visible = false;
        renderer.setRenderTarget(mirrorRT);
        renderer.render(scene, mirrorCam);
        renderer.setRenderTarget(null);
        carModel.root.visible = true;
      }

      postProcess.render(scene, camera, {
        nightLevel: env.getNightLevel(),
        isSunset: env.getTimeMode() === 'sunset',
        snowAmount: liveWeather.snowAmount,
      });
      hud.update(car, remotePlayers.getMiniMapEntries(), {
        clockText: env.getFormattedTime(),
        gpsInfo: gpsStep.info,
        signalMode,
      });

      rosterRefreshAcc += dt;
      if (rosterRefreshAcc >= 0.5) {
        rosterRefreshAcc = 0;
        if (convoyNet.isConnected()) convoyPanel.renderDriverList();
      }
    }

    requestAnimationFrame(frame);

    window.__yaylaGame = {
      car,
      cameraRig,
      chunkManager,
      heightfield,
      roadIndex,
      osmData: mergedOsm,
      gpsRouter,
      convoyNet,
      remotePlayers,
      convoyPanel,
      yaylaPanel,
      env,
      applyTimeMode,
      applyFogMode,
      applyWeatherMode,
      applySnowSlide,
      applyQualityMode,
      toggleTraffic,
      switchToCockpit,
      grassField,
      postProcess,
      traffic,
      landmarks,
      wildlife,
      cameraPanel,
      controlsPanel,
      mobileControls,
      applyTransmissionMode,
      triggerStarter,
      toggleLights,
      teleportToPoint,
      startGpsRoute,
      sendQuickChat,
    };
  } catch (err) {
    console.error('Oyun başlatma hatası:', err);
    if (loaderText) {
      loaderText.textContent = 'Hata: ' + err.message;
    }
  }
}

startGame();
