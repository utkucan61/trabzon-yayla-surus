/**
 * PRO PAKET 2 — AAA Tarzı Gerçekçi 4x4 Karadeniz Yayla Sürüş Fiziği
 *
 * - Pacejka esinli pürüzsüz lastik tutuş eğrisi (betonda ray gibi ama doğal, toprakta keyifli kontrollü drift)
 * - Hıza duyarlı, sarsıntısız direksiyon + doğal ters direksiyon (counter-steer) dengesi
 * - 5 ileri otomatik vites + hissedilir gerçek Karadeniz bayır yerçekimi + yokuş kalkış desteği
 * - Gerçek görsel zemine (getDriveY) kilitli süspansiyon + olay bazlı titreşim/toz sinyalleri
 */

import * as THREE from '../../vendor/three.module.min.js';

const GRAVITY = 9.81;
const MASS = 1750; // kg
const WHEELBASE = 2.85; // metre

const GEARS = [
  { name: '1', ratio: 4.25, maxKmh: 28 },
  { name: '2', ratio: 2.38, maxKmh: 50 },
  { name: '3', ratio: 1.56, maxKmh: 76 },
  { name: '4', ratio: 1.12, maxKmh: 104 },
  { name: '5', ratio: 0.86, maxKmh: 128 },
];

const SURFACE_TUNING = {
  asphalt: {
    label: 'Beton Yayla Yolu',
    gripMu: 1.16,
    rollingDrag: 0.017,
    maxSpeedMs: 35.0, // ~126 km/s
    driftAllowance: 0.25,
    bumpiness: 0.0,
  },
  dirt: {
    label: 'Toprak Oba Yolu',
    gripMu: 0.78,
    rollingDrag: 0.038,
    maxSpeedMs: 25.0, // ~90 km/s
    driftAllowance: 0.72,
    bumpiness: 0.016,
  },
  offroad: {
    label: 'Yayla Çayırı',
    gripMu: 0.60,
    rollingDrag: 0.085,
    maxSpeedMs: 16.5, // ~60 km/s
    driftAllowance: 0.82,
    bumpiness: 0.028,
  },
};

export class ArcadeCarController {
  constructor(carModel, heightfield, roadIndex) {
    this.car = carModel;
    this.heightfield = heightfield;
    this.roadIndex = roadIndex;

    this.x = 0;
    this.y = 0;
    this.z = 0;
    this.vy = 0;
    this.yaw = 0;

    this.speed = 0;
    this.lateralSpeed = 0;
    this.steerAngle = 0;
    this.pitch = 0;
    this.roll = 0;

    this.bodyPitch = 0;
    this.bodyRoll = 0;
    this.suspOffset = 0;

    this.surface = 'asphalt';
    this.prevSurface = 'asphalt';
    this.surfaceLabel = SURFACE_TUNING.asphalt.label;
    this.isBraking = false;
    this.gearIdx = 0;
    this.gear = 'N';
    this.manualGear = 1; // -1 = R, 0 = N, 1..5
    this.transmissionMode = 'auto'; // 'auto' | 'manual' | 'manual_clutch'
    this.justShifted = false;
    this.clutchWarning = false;
    this.clutchBitePoint = 0.52; // 0.35..0.70 (kavrama noktası pedal konumu)
    this.clutchStallEnabled = true;
    this.clutchEngage = 1.0; // 0 = tam basılı (ayrık), 1 = tam bırakılmış (kavramış)
    this.clutchBiteIntensity = 0; // 0..1 kavrama bölgesinde pik yapar
    this.clutchLugIntensity = 0; // 0..1 devir boğulma titreşimi
    this.stalled = false;
    this.justStalled = false;
    this.justRestarted = false;
    this._stallTimer = 0;
    this._restartHoldTimer = 0;
    this._postStartGrace = 0;
    this.rpm = 900;
    this.gradePercent = 0;
    this._distanceTravelled = 0;
    this._savedOdoMeters = 0;
    try {
      this._savedOdoMeters = Math.max(0, Number(localStorage.getItem('trabzon_yayla_odometer_m') || 0) || 0);
    } catch {}
    this._odoSaveAcc = 0;
    this._reverseHoldTimer = 0;
    this._collidersProvider = null;

    // Toz partikülleri ve akıllı Xbox titreşimi için fizik olay sinyalleri
    this.driftIntensity = 0;
    this.impactPulse = 0;

    this.car.root.rotation.order = 'YXZ';
    this._syncMesh(0.016);
  }

  teleportTo(x, z, yaw) {
    this.x = x;
    this.z = z;
    this.yaw = yaw;
    this.speed = 0;
    this.lateralSpeed = 0;
    this.vy = 0;
    this.steerAngle = 0;
    this.gearIdx = 0;
    this.rpm = 900;
    this.stalled = false;
    this._stallTimer = 0;
    this._restartHoldTimer = 0;
    this.clutchBiteIntensity = 0;
    this.clutchLugIntensity = 0;
    this.bodyPitch = 0;
    this.bodyRoll = 0;
    this.suspOffset = 0;
    this.driftIntensity = 0;
    this.impactPulse = 0;

    this.y = this.heightfield.getDriveY(x, z);
    this._sampleTerrainOrientation(1.0);
    this._syncMesh(0.016);
  }

  resetToNearestRoad() {
    const fwdX = Math.sin(this.yaw);
    const fwdZ = Math.cos(this.yaw);
    const pose = this.roadIndex.findNearestRoadPose(this.x, this.z, false, fwdX, fwdZ);
    if (pose) {
      this.teleportTo(pose.x, pose.z, pose.yaw);
    }
  }

  setCollidersProvider(fn) {
    this._collidersProvider = fn;
  }

  getTotalOdometerKm() {
    return (this._savedOdoMeters + this._distanceTravelled) / 1000;
  }

  getTripKm() {
    return this._distanceTravelled / 1000;
  }

  setTransmissionMode(mode) {
    if (mode !== 'auto' && mode !== 'manual' && mode !== 'manual_clutch') return;
    this.transmissionMode = mode;
    if (mode !== 'manual_clutch') {
      this.stalled = false;
      this._stallTimer = 0;
      this._restartHoldTimer = 0;
      this.clutchLugIntensity = 0;
      this.clutchBiteIntensity = 0;
      this.clutchEngage = 1.0;
    }
    if (mode !== 'auto') {
      if (this.speed < -0.5) this.manualGear = -1;
      else if (Math.abs(this.speed) < 0.4) this.manualGear = 1;
      else this.manualGear = Math.max(1, Math.min(5, this.gearIdx + 1));
    }
  }

  setClutchTuning({ bitePoint, stallEnabled } = {}) {
    if (typeof bitePoint === 'number' && Number.isFinite(bitePoint)) {
      this.clutchBitePoint = THREE.MathUtils.clamp(bitePoint, 0.30, 0.72);
    }
    if (typeof stallEnabled === 'boolean') {
      this.clutchStallEnabled = stallEnabled;
      if (!stallEnabled && this.stalled) {
        this.restartEngine();
      }
    }
  }

  restartEngine() {
    if (!this.stalled) return false;
    this.stalled = false;
    this._stallTimer = 0;
    this._restartHoldTimer = 0;
    this._postStartGrace = 1.4;
    this.clutchLugIntensity = 0;
    this.rpm = 1220;
    this.justRestarted = true;
    return true;
  }

  getTransmissionMode() {
    return this.transmissionMode;
  }

  shiftUp(clutchAmount = 1) {
    if (this.transmissionMode === 'auto') return false;
    const nextGear = this.manualGear + 1;
    if (nextGear > 5) return false;
    const needClutch = this.transmissionMode === 'manual_clutch' && nextGear !== 0;
    const reqThreshold = Math.abs(this.speed) > 1.0 ? 0.45 : 0.30;
    if (needClutch && clutchAmount < reqThreshold) {
      this.clutchWarning = true;
      return false;
    }
    this.manualGear = nextGear;
    this.justShifted = true;
    return true;
  }

  shiftDown(clutchAmount = 1) {
    if (this.transmissionMode === 'auto') return false;
    const nextGear = this.manualGear - 1;
    if (nextGear < -1) return false;
    const needClutch = this.transmissionMode === 'manual_clutch' && nextGear !== 0;
    const reqThreshold = Math.abs(this.speed) > 1.0 ? 0.45 : 0.30;
    if (needClutch && clutchAmount < reqThreshold) {
      this.clutchWarning = true;
      return false;
    }
    this.manualGear = nextGear;
    this.justShifted = true;
    return true;
  }

  update(dt, input, weather = null) {
    const clampedDt = Math.min(dt, 0.04);
    this._wiperActive = Boolean(weather?.wiperActive);
    this._rainIntensity = Number(weather?.rainIntensity || 0);
    this._snowIntensity = Number(weather?.snowIntensity || 0);
    this._inCockpit = Boolean(weather?.inCockpit);
    this.impactPulse = 0;
    this.justShifted = false;
    this.clutchWarning = false;
    this.justStalled = false;
    this.justRestarted = false;
    this.clutchBiteIntensity = 0;
    this.clutchLugIntensity = 0;

    // 1. Yüzey sorgusu ve yol kenarından çayıra geçiş darbesi algılama
    const surfInfo = this.roadIndex.querySurface(this.x, this.z);
    this.prevSurface = this.surface;
    this.surface = surfInfo.surface;
    const baseTune = SURFACE_TUNING[this.surface] || SURFACE_TUNING.offroad;
    const snowFactor = weather?.snowAmount || 0;
    const wetFactor = weather?.wetness || 0;
    const gripScale = Math.max(0.58, 1 - snowFactor * 0.28 - wetFactor * 0.08);
    const tune = {
      ...baseTune,
      gripMu: baseTune.gripMu * gripScale,
      driftAllowance: Math.min(0.94, baseTune.driftAllowance + snowFactor * 0.26),
    };
    this.surfaceLabel =
      snowFactor > 0.45
        ? `${baseTune.label} (Karlı)`
        : wetFactor > 0.45 && this.surface === 'asphalt'
          ? 'Islak Beton Yol'
          : baseTune.label;

    const speedAbs = Math.abs(this.speed);
    const kmh = speedAbs * 3.6;

    // Betondan çayıra veya toprağa yüksek hızda düşüşte tek seferlik doğal darbe hissi
    if (this.prevSurface === 'asphalt' && this.surface !== 'asphalt' && speedAbs > 6) {
      this.impactPulse = Math.min(0.65, speedAbs / 28);
    }

    // 2. Pürüzsüz, hıza duyarlı direksiyon (Xbox kolunda ve klavyede ipek gibi!)
    const steerInRate = 3.4 + (1 - Math.min(1, kmh / 95)) * 1.4;
    const steerReturnRate = 5.8;
    const rate = Math.abs(input.steer) > 0.04 ? steerInRate : steerReturnRate;
    const maxStep = rate * clampedDt;
    const diff = input.steer - this.steerAngle;
    this.steerAngle += Math.abs(diff) <= maxStep ? diff : Math.sign(diff) * maxStep;

    // 3. 5 İleri Vites + RPM + Debriyaj / H-Vites Desteği
    const clutchIn = Math.max(0, Math.min(1, Number(input.clutch) || 0));
    const prevGearName = this.gear;

    if (this.transmissionMode !== 'auto' && input.hShifterGear !== null && input.hShifterGear !== undefined) {
      if (input.hShifterGear !== this.manualGear) {
        if (this.transmissionMode === 'manual_clutch' && input.hShifterGear !== 0 && clutchIn < 0.3 && speedAbs > 1.5) {
          this.clutchWarning = true;
        } else {
          this.manualGear = input.hShifterGear;
          this.justShifted = true;
        }
      }
    }

    const isManual = this.transmissionMode !== 'auto';
    const isClutchMode = this.transmissionMode === 'manual_clutch';
    let clutchEngage = 1.0;
    if (isClutchMode) {
      const bp = THREE.MathUtils.clamp(this.clutchBitePoint, 0.30, 0.72);
      const halfSpan = 0.22;
      const u = THREE.MathUtils.clamp((bp + halfSpan - clutchIn) / (2 * halfSpan), 0, 1);
      clutchEngage = u * u * (3 - 2 * u);
    }
    this.clutchEngage = clutchEngage;

    // Stop etmiş motoru Debriyaj + Gaz (veya boştayken gaz) ile kolayca yeniden çalıştır
    if (isClutchMode && this.stalled) {
      const canCrank = (clutchIn > 0.72 || this.manualGear === 0) && input.throttle > 0.14;
      if (canCrank) {
        this._restartHoldTimer += clampedDt;
        if (this._restartHoldTimer >= 0.24) {
          this.restartEngine();
        }
      } else {
        this._restartHoldTimer = Math.max(0, this._restartHoldTimer - clampedDt * 2);
      }
    }

    if (!isManual) {
      this.stalled = false;
      this._stallTimer = 0;
      if (this.speed < -0.25) {
        this.gear = 'R';
        this.rpm = 1000 + Math.min(3500, kmh * 110);
      } else if (speedAbs < 0.25 && input.throttle < 0.05) {
        this.gearIdx = 0;
        this.gear = 'N';
        this.rpm += (900 - this.rpm) * Math.min(1, clampedDt * 8);
      } else {
        const curGear = GEARS[this.gearIdx];
        const targetRpm = 950 + (kmh / curGear.maxKmh) * 4400;
        const slopeUpBonus = Math.max(0, this.gradePercent) * 26;

        if (this.gearIdx < GEARS.length - 1 && targetRpm > 4480 + slopeUpBonus) {
          this.gearIdx++;
        } else if (this.gearIdx > 0 && targetRpm < 1980 + slopeUpBonus * 1.35) {
          this.gearIdx--;
        }

        const activeGear = GEARS[this.gearIdx];
        this.gear = activeGear.name;
        const liveRpm = 950 + (kmh / activeGear.maxKmh) * 4400 + input.throttle * 260;
        this.rpm += (Math.min(5600, liveRpm) - this.rpm) * Math.min(1, clampedDt * 10);
      }
      if (this.gear !== prevGearName && this.gear !== 'N' && prevGearName !== 'N') {
        this.justShifted = true;
      }
    } else {
      this.gear = this.manualGear === -1 ? 'R' : this.manualGear === 0 ? 'N' : String(this.manualGear);
      this.gearIdx = Math.max(0, Math.min(GEARS.length - 1, this.manualGear - 1));

      if (isClutchMode && this.stalled) {
        this.rpm += (0 - this.rpm) * Math.min(1, clampedDt * 9);
      } else {
        const freeRevRpm = 900 + input.throttle * 4700;
        if (this.manualGear === 0 || clutchEngage < 0.06) {
          this.rpm += (freeRevRpm - this.rpm) * Math.min(1, clampedDt * 12);
          this._stallTimer = Math.max(0, this._stallTimer - clampedDt * 3);
        } else {
          // Kavrama bölgesi geri bildirimi (0.5 civarında pik yapar!)
          if (isClutchMode) {
            const biteBell = 4 * clutchEngage * (1 - clutchEngage);
            this.clutchBiteIntensity = speedAbs < 7.0 ? biteBell : biteBell * 0.3;
          }

          let wheelRpm = 900;
          if (this.manualGear === -1) {
            const revKmh = Math.max(0, -this.speed * 3.6);
            wheelRpm = revKmh * 135 + input.throttle * 340;
          } else {
            const activeGear = GEARS[this.gearIdx];
            const fwdKmh = Math.max(0, this.speed * 3.6);
            wheelRpm = (fwdKmh / activeGear.maxKmh) * 4850 + input.throttle * 320;
          }

          // Gerçekçi rölanti / kavrama devir düşüşü: kavrama bölgesinde devir hafifçe yük altına iner
          const gearDragScale = this.manualGear > 1 ? 1 + (this.manualGear - 1) * 0.42 : 1.0;
          const hillLoad = Math.max(0, this.gradePercent) * 0.032;
          const idleGovernorFloor = isClutchMode
            ? Math.max(320, 900 - clutchEngage * (1 - Math.min(1, input.throttle * 2.6)) * (360 * gearDragScale + hillLoad * 240))
            : 920;
          const coupledRpm = Math.max(idleGovernorFloor, wheelRpm + 260);
          const targetRpm = THREE.MathUtils.lerp(freeRevRpm, coupledRpm, clutchEngage);
          this.rpm += (Math.min(5900, targetRpm) - this.rpm) * Math.min(1, clampedDt * 11);

          // Motor boğulma (lugging) ve gerçekçi stop etme kontrolü
          if (this._postStartGrace > 0) {
            this._postStartGrace = Math.max(0, this._postStartGrace - clampedDt);
          }
          if (isClutchMode && this._postStartGrace <= 0) {
            const wrongDir = (this.manualGear > 0 && this.speed < -0.7) || (this.manualGear === -1 && this.speed > 0.7);
            const lowSpeedLug = speedAbs < (this.manualGear > 1 ? 3.4 : 1.7) && clutchEngage > 0.68 && input.throttle < 0.09;
            const brakeFight = input.brake > 0.35 && speedAbs < 1.2 && clutchEngage > 0.65;
            if ((this.rpm < 720 && clutchEngage > 0.62) || lowSpeedLug || brakeFight || (wrongDir && clutchEngage > 0.7)) {
              const lugFactor = THREE.MathUtils.clamp((780 - this.rpm) / 360 + (brakeFight ? 0.45 : 0), 0.15, 1);
              this.clutchLugIntensity = lugFactor;
              if (this.clutchStallEnabled) {
                const stallRate = (brakeFight || wrongDir ? 1.85 : 1.0) * (this.manualGear > 1 ? 1.45 : 1.0);
                this._stallTimer += clampedDt * stallRate;
                if (this._stallTimer >= 0.52) {
                  this.stalled = true;
                  this.justStalled = true;
                  this._stallTimer = 0;
                  this.clutchBiteIntensity = 0;
                  this.clutchLugIntensity = 0;
                }
              }
            } else {
              this._stallTimer = Math.max(0, this._stallTimer - clampedDt * 2.6);
            }
          }
        }
      }
    }

    // 4. Boyuna Kuvvetler (Motor, Fren, El Freni, Gerçek Bayır Yerçekimi + 0 km/s Sabit Fren Tutuşu!)
    let longForce = 0;
    let brakingVisual = false;
    let brakeHoldLock = false;

    const slopeSin = Math.sin(-this.pitch);
    this.gradePercent = Math.round(Math.tan(-this.pitch) * 100);

    const hillForce = -MASS * GRAVITY * slopeSin * 0.96;
    const aeroDrag = 0.58 * this.speed * speedAbs;
    const rollForce = speedAbs > 0.05 ? Math.sign(this.speed) * MASS * GRAVITY * tune.rollingDrag : 0;

    if (input.handbrake) {
      brakingVisual = true;
      if (speedAbs < 0.75) {
        brakeHoldLock = true;
      } else {
        longForce = -Math.sign(this.speed) * MASS * 10.5;
      }
    } else if (isManual) {
      if (input.brake > 0.02) {
        brakingVisual = true;
        if (speedAbs < 0.75 && input.throttle < 0.08) {
          // Manuel modda frene basılı tutarken araba 0 km/s'te KİLİTLİ durur (1 km/s titreme sıfır!)
          brakeHoldLock = true;
        } else if (speedAbs >= 0.75) {
          longForce = -Math.sign(this.speed) * input.brake * MASS * (12.5 * Math.min(1.06, tune.gripMu));
        }
      }
      if (!brakeHoldLock && !this.stalled && this.manualGear !== 0 && clutchEngage > 0.05) {
        if (this.manualGear === -1) {
          const maxRevMs = 8.2;
          // Kavrama noktası rölanti yürümesi (gazsız bile yarım debriyajla ağır geri kalkış!)
          if (isClutchMode && this.speed > -2.3) {
            const revCreepSlip = THREE.MathUtils.clamp((this.speed + 2.3) / 2.3, 0, 1);
            longForce -= 2450 * clutchEngage * revCreepSlip;
          }
          if (input.throttle > 0.02 && this.speed > -maxRevMs) {
            longForce -= input.throttle * 7600 * clutchEngage;
          }
        } else {
          const activeGear = GEARS[this.gearIdx];
          const gearTopMs = activeGear.maxKmh / 3.6;
          // Gerçekçi Kavrama Noktası (Bite-Point) Rölanti Torku: 1. viteste gaz vermeden bile tatlıca yürütür, yokuşta tutar!
          if (isClutchMode) {
            const creepMaxMs = this.manualGear === 1 ? 2.75 : this.manualGear === 2 ? 3.8 : 2.0;
            if (this.speed < creepMaxMs) {
              const creepSlip = THREE.MathUtils.clamp((creepMaxMs - this.speed) / creepMaxMs, 0, 1);
              const gearCreepMult = this.manualGear === 1 ? 1.0 : this.manualGear === 2 ? 0.52 : 0.25;
              // Yarım debriyajda yokuş kalkışında gerçekçi kavrama tutuşu
              longForce += 2850 * gearCreepMult * clutchEngage * (0.45 + 0.55 * creepSlip);
            }
          }
          if (input.throttle > 0.02) {
            const rpmNorm = Math.max(0, Math.min(1, (this.rpm - 900) / 4800));
            const torqueBand = 0.80 + 0.34 * Math.sin(rpmNorm * Math.PI);
            const gearCap =
              this.speed > gearTopMs * 0.94
                ? Math.max(0, 1 - (this.speed - gearTopMs * 0.94) / (gearTopMs * 0.14))
                : 1;
            const surfCap =
              this.speed > tune.maxSpeedMs * 0.92
                ? Math.max(0, 1 - (this.speed - tune.maxSpeedMs * 0.92) / (tune.maxSpeedMs * 0.14))
                : 1;
            longForce += 2680 * activeGear.ratio * torqueBand * input.throttle * clutchEngage * Math.min(gearCap, surfCap);
          } else if (input.brake <= 0.02 && speedAbs > 0.25 && (!isClutchMode || this.speed > 2.8)) {
            longForce += -Math.sign(this.speed) * (240 + 380 * clutchEngage + speedAbs * 24);
          }
        }
      } else if (!brakeHoldLock && input.brake <= 0.02 && speedAbs > 0.2) {
        const stalledDrag = this.stalled && this.manualGear !== 0 ? 1150 * clutchEngage : 0;
        longForce += -Math.sign(this.speed) * (240 + 380 * clutchEngage + stalledDrag + speedAbs * 24);
      }
    } else if (input.throttle > 0.02) {
      this._reverseHoldTimer = 0;
      if (this.speed < -0.4) {
        brakingVisual = true;
        longForce = MASS * 12.5;
      } else {
        const activeGear = GEARS[this.gearIdx];
        const rpmNorm = Math.max(0, Math.min(1, (this.rpm - 900) / 4600));
        const torqueBand = 0.80 + 0.30 * Math.sin(rpmNorm * Math.PI);
        const baseDriveForce = 2640 * activeGear.ratio * torqueBand * input.throttle;
        const speedCap =
          this.speed > tune.maxSpeedMs * 0.92
            ? Math.max(0, 1 - (this.speed - tune.maxSpeedMs * 0.92) / (tune.maxSpeedMs * 0.14))
            : 1;
        longForce = baseDriveForce * speedCap;
      }
    } else if (input.brake > 0.02) {
      if (this.speed > 0.55) {
        this._reverseHoldTimer = 0;
        brakingVisual = true;
        longForce = -input.brake * MASS * (12.2 * Math.min(1.06, tune.gripMu));
      } else if (this.speed >= -0.25 && this._reverseHoldTimer < 0.35) {
        // Otomatik modda durduktan sonra 0.35 sn temiz 0 km/s tutuş -> titreme yok, basılı tutunca geri vitese geçer!
        this._reverseHoldTimer += clampedDt;
        brakingVisual = true;
        brakeHoldLock = true;
      } else {
        const maxRevMs = 7.2;
        if (this.speed > -maxRevMs) {
          longForce = -input.brake * 6600;
        }
      }
    } else {
      this._reverseHoldTimer = 0;
      if (speedAbs < 0.18 && Math.abs(this.gradePercent) < 4) {
        brakeHoldLock = true;
      } else {
        longForce = speedAbs > 0.2 ? -Math.sign(this.speed) * (600 + speedAbs * 26) : 0;
      }
    }

    const totalLongForce = brakeHoldLock ? 0 : longForce + hillForce - aeroDrag - rollForce;
    const prevSpeed = this.speed;
    let nextSpeed = brakeHoldLock ? 0 : this.speed + (totalLongForce / MASS) * clampedDt;

    if (!brakeHoldLock && (brakingVisual || input.handbrake) && Math.sign(prevSpeed) !== Math.sign(nextSpeed) && Math.sign(prevSpeed) !== 0) {
      nextSpeed = 0;
    }
    if (Math.abs(nextSpeed) < 0.35 && speedAbs < 0.35 && input.throttle < 0.02 && (input.brake < 0.02 || brakeHoldLock) && !(isClutchMode && !this.stalled && this.manualGear !== 0 && clutchEngage > 0.12)) {
      nextSpeed = 0;
    }
    if (brakeHoldLock) this.lateralSpeed = 0;

    this.speed = nextSpeed;
    const accelMs2 = (this.speed - prevSpeed) / clampedDt;

    // 5. Pacejka Esinli Akıcı Dönüş & Kontrollü Drift (El Frenli Viraj + Toprak Kayma Dengesi)
    const speedNorm = Math.min(1, speedAbs / 33);
    // Düşük hızda 33° dar yayla virajı açısı, yüksek hızda 10.5° stabil viraj açısı
    const maxWheelRad = THREE.MathUtils.lerp(0.57, 0.185, Math.pow(speedNorm, 0.68));
    const frontWheelAngle = -this.steerAngle * maxWheelRad;

    let yawRate = 0;
    if (speedAbs > 0.15) {
      const idealYawRate = (this.speed / WHEELBASE) * Math.tan(frontWheelAngle);
      const maxLatAccel = tune.gripMu * GRAVITY * (input.handbrake ? 0.68 : 0.96);
      const maxYawRate = maxLatAccel / Math.max(2.6, speedAbs);
      // Yumuşak doygunluk (sert kesilme yerine akıcı Pacejka eğrisi)
      yawRate = maxYawRate * Math.tanh(idealYawRate / Math.max(0.01, maxYawRate));

      // El freni + direksiyon: dar Karadeniz virajında arka tatlıca açılır
      if (input.handbrake && speedAbs > 4.0 && Math.abs(this.steerAngle) > 0.15) {
        yawRate *= 1.38;
      }
    }

    // Doğal ters direksiyon (counter-steer) stabilizasyonu: araba asla kontrolsüz fırıldak gibi dönmez
    this.yaw += yawRate * clampedDt;

    const latDemand = yawRate * this.speed;
    const latGripThreshold = tune.gripMu * GRAVITY * 0.55;
    let slipFeed = 0;
    if (Math.abs(latDemand) > latGripThreshold || (input.handbrake && speedAbs > 4.5)) {
      const excess = Math.max(0, Math.abs(latDemand) - latGripThreshold);
      slipFeed = -Math.sign(latDemand) * excess * (0.28 + tune.driftAllowance * 0.32);
      if (input.handbrake) slipFeed *= 1.75;
    }

    const latDamp = input.handbrake ? 2.2 : 6.8 * tune.gripMu;
    this.lateralSpeed += slipFeed * clampedDt;
    this.lateralSpeed *= Math.exp(-latDamp * clampedDt);
    this.lateralSpeed = THREE.MathUtils.clamp(this.lateralSpeed, -7.5, 7.5);

    this.driftIntensity = THREE.MathUtils.clamp(
      (Math.abs(this.lateralSpeed) / 4.2) + (input.handbrake && speedAbs > 5 ? 0.45 : 0),
      0,
      1
    );

    // 6. Yatay Konum Güncelleme
    const fwdX = Math.sin(this.yaw);
    const fwdZ = Math.cos(this.yaw);
    const rightX = -fwdZ;
    const rightZ = fwdX;

    let nextX = this.x + (fwdX * this.speed + rightX * this.lateralSpeed) * clampedDt;
    let nextZ = this.z + (fwdZ * this.speed + rightZ * this.lateralSpeed) * clampedDt;

    const wb = this.heightfield.worldBounds;
    const margin = 35;
    if (nextX < wb.minX + margin || nextX > wb.maxX - margin) {
      nextX = Math.max(wb.minX + margin, Math.min(wb.maxX - margin, nextX));
      this.speed *= 0.35;
    }
    if (nextZ < wb.minZ + margin || nextZ > wb.maxZ - margin) {
      nextZ = Math.max(wb.minZ + margin, Math.min(wb.maxZ - margin, nextZ));
      this.speed *= 0.35;
    }

    // 6b. Gerçekçi 3D Çarpışma Motoru (Evler, Camiler, Ağaçlar, Direkler, Çeşmeler, Trafik & Kuzen Araçları!)
    if (this._collidersProvider) {
      const carR = 1.12;
      const nearby = this._collidersProvider(nextX, nextZ, 12);
      for (let i = 0; i < nearby.length; i++) {
        const col = nearby[i];
        let nx = 0;
        let nz = 0;
        let pen = 0;

        if (col.type === 'circle') {
          const dx = nextX - col.x;
          const dz = nextZ - col.z;
          const minR = carR + col.r;
          const dSq = dx * dx + dz * dz;
          if (dSq < minR * minR && dSq > 1e-6) {
            const d = Math.sqrt(dSq);
            nx = dx / d;
            nz = dz / d;
            pen = minR - d;
          }
        } else if (col.type === 'box') {
          const cos = Math.cos(col.rot || 0);
          const sin = Math.sin(col.rot || 0);
          const relX = nextX - col.x;
          const relZ = nextZ - col.z;
          // OBB yerel koordinatına çevir
          const lx = relX * cos + relZ * sin;
          const lz = -relX * sin + relZ * cos;
          const clx = Math.max(-col.hw, Math.min(col.hw, lx));
          const clz = Math.max(-col.hd, Math.min(col.hd, lz));
          const dx = lx - clx;
          const dz = lz - clz;
          const dSq = dx * dx + dz * dz;
          if (dSq < carR * carR) {
            let lnx = 0;
            let lnz = 0;
            if (dSq > 1e-6) {
              const d = Math.sqrt(dSq);
              lnx = dx / d;
              lnz = dz / d;
              pen = carR - d;
            } else {
              // Merkez kutu içindeyse en yakın yüzeye it
              const px = col.hw - Math.abs(lx);
              const pz = col.hd - Math.abs(lz);
              if (px < pz) {
                lnx = lx >= 0 ? 1 : -1;
                pen = px + carR;
              } else {
                lnz = lz >= 0 ? 1 : -1;
                pen = pz + carR;
              }
            }
            nx = lnx * cos - lnz * sin;
            nz = lnx * sin + lnz * cos;
          }
        }

        if (pen > 0.001) {
          nextX += nx * (pen + 0.02);
          nextZ += nz * (pen + 0.02);
          const vx = fwdX * this.speed + rightX * this.lateralSpeed;
          const vz = fwdZ * this.speed + rightZ * this.lateralSpeed;
          const vn = vx * nx + vz * nz;
          if (vn < 0) {
            const impactSpd = -vn;
            // Çarpan bileşeni söndür + hafif gerçekçi geri sekme (duvara yapışmaz, sıyrılıp kayar!)
            const bounce = Math.min(1.4, impactSpd * 0.22);
            const nvx = vx - nx * (vn - bounce);
            const nvz = vz - nz * (vn - bounce);
            this.speed = (nvx * fwdX + nvz * fwdZ) * 0.82;
            this.lateralSpeed = (nvx * rightX + nvz * rightZ) * 0.72;
            if (impactSpd > 2.2) {
              this.impactPulse = Math.max(this.impactPulse, Math.min(0.85, impactSpd / 16));
            }
          }
        }
      }
    }

    const stepDist = Math.hypot(nextX - this.x, nextZ - this.z);
    this._distanceTravelled += stepDist;
    this._odoSaveAcc += clampedDt;
    // Senkron disk yazım takılmasını (3sn'lik micro-stutter) önle: sadece dururken veya 25sn'de bir kaydet!
    if (this._odoSaveAcc >= (speedAbs < 0.25 ? 6.0 : 25.0)) {
      this._odoSaveAcc = 0;
      try {
        localStorage.setItem('trabzon_yayla_odometer_m', String(Math.round(this._savedOdoMeters + this._distanceTravelled)));
      } catch {}
    }
    this.x = nextX;
    this.z = nextZ;

    // 7. Süspansiyon ve 4 Tekerlek Zemin Teması
    const { groundY } = this._sampleTerrainOrientation(1 - Math.exp(-15 * clampedDt));

    const prevVy = this.vy;
    const springErr = groundY - this.y;
    const springForce = springErr * 96.0 - this.vy * 18.5;
    this.vy += springForce * clampedDt;
    this.y += this.vy * clampedDt;

    // Ani zemin darbesi algılama (akıllı Xbox titreşimi için)
    const verticalJerk = Math.abs(this.vy - prevVy);
    if (verticalJerk > 1.8 && speedAbs > 5) {
      this.impactPulse = Math.max(this.impactPulse, Math.min(0.6, (verticalJerk - 1.8) * 0.25));
    }

    if (this.y < groundY - 0.02) {
      this.y = groundY - 0.02;
      if (this.vy < 0) this.vy = 0;
    } else if (this.y > groundY + 0.24) {
      this.y = groundY + 0.24;
      if (this.vy > 0) this.vy = 0;
    }

    const roadRumble =
      tune.bumpiness > 0 && speedAbs > 1.5
        ? Math.sin(this._distanceTravelled * 2.1) * tune.bumpiness * Math.min(1, speedAbs / 12)
        : 0;
    this.suspOffset = roadRumble;

    // 8. Ağırlık Transferi
    const latG = THREE.MathUtils.clamp((yawRate * this.speed) / GRAVITY, -1.0, 1.0);
    const targetBodyRoll = THREE.MathUtils.clamp(-latG * 0.09, -0.10, 0.10);
    const lugShake =
      this.clutchLugIntensity > 0.05
        ? Math.sin(performance.now() * 0.055) * 0.014 * this.clutchLugIntensity
        : 0;
    const targetBodyPitch = THREE.MathUtils.clamp(-accelMs2 * 0.0068 + lugShake, -0.06, 0.072);
    const suspSmooth = 1 - Math.exp(-8.5 * clampedDt);
    this.bodyRoll += (targetBodyRoll - this.bodyRoll) * suspSmooth;
    this.bodyPitch += (targetBodyPitch - this.bodyPitch) * suspSmooth;

    this.isBraking = brakingVisual;
    this._lastThrottle = Number(input.throttle || 0);
    this._lastBrake = Number(input.brake || 0);
    this._lastClutch = Number(input.clutch || 0);
    this._lastHandbrake = Boolean(input.handbrake);
    this._syncMesh(clampedDt);
  }

  _sampleTerrainOrientation(alpha) {
    const fwdX = Math.sin(this.yaw);
    const fwdZ = Math.cos(this.yaw);
    const rightX = -fwdZ;
    const rightZ = fwdX;

    const halfL = 1.42;
    const halfW = 0.96;

    const hFL = this.heightfield.getDriveY(this.x + fwdX * halfL - rightX * halfW, this.z + fwdZ * halfL - rightZ * halfW);
    const hFR = this.heightfield.getDriveY(this.x + fwdX * halfL + rightX * halfW, this.z + fwdZ * halfL + rightZ * halfW);
    const hRL = this.heightfield.getDriveY(this.x - fwdX * halfL - rightX * halfW, this.z - fwdZ * halfL - rightZ * halfW);
    const hRR = this.heightfield.getDriveY(this.x - fwdX * halfL + rightX * halfW, this.z - fwdZ * halfL + rightZ * halfW);

    const hF = (hFL + hFR) * 0.5;
    const hB = (hRL + hRR) * 0.5;
    const hL = (hFL + hRL) * 0.5;
    const hR = (hFR + hRR) * 0.5;
    const groundY = (hFL + hFR + hRL + hRR) * 0.25;

    const targetPitch = THREE.MathUtils.clamp(-Math.atan2(hF - hB, halfL * 2), -0.48, 0.48);
    const targetRoll = THREE.MathUtils.clamp(Math.atan2(hL - hR, halfW * 2), -0.32, 0.32);

    this.pitch += (targetPitch - this.pitch) * alpha;
    this.roll += (targetRoll - this.roll) * alpha;

    return { groundY, targetPitch, targetRoll };
  }

  _syncMesh(dt) {
    this.car.root.position.set(this.x, this.y + this.suspOffset, this.z);
    this.car.root.rotation.set(this.pitch, this.yaw, this.roll, 'YXZ');

    this.car.updateVisuals({
      steerVisual: this.steerAngle,
      speed: this.speed,
      dt,
      braking: this.isBraking,
      rollVisual: this.bodyRoll,
      pitchVisual: this.bodyPitch,
      rpm: this.rpm,
      gear: this.gear,
      odometerKm: this.getTotalOdometerKm(),
      throttleInput: this._lastThrottle || 0,
      brakeInput: this._lastBrake || 0,
      clutchInput: this._lastClutch || 0,
      handbrakeInput: Boolean(this._lastHandbrake),
      wiperActive: Boolean(this._wiperActive),
      rainIntensity: this._rainIntensity || 0,
      snowIntensity: this._snowIntensity || 0,
      inCockpit: Boolean(this._inCockpit),
    });
  }

  getSpeedKmh() {
    return Math.round(Math.abs(this.speed) * 3.6);
  }

  getAltitude() {
    return Math.round(this.y + this.heightfield.baseElevation);
  }

  getPositionVector(out = new THREE.Vector3()) {
    return out.set(this.x, this.y, this.z);
  }
}
