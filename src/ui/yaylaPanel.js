/**
 * PRO YAYLA PANELİ:
 * - 24 Saatlik Gerçek Zaman Döngüsü (Saat kaydırıcısı + Sabit/Yavaş/Hızlı akış + hızlı butonlar)
 * - Karadeniz Sisi & Yağmur (Yağmursuz / Çisenti / Karadeniz Yağmuru)
 * - Farlar (L), Korna (H), Dörtlü Flaşör (X)
 * - GPS Navigasyon Rota Çizme (Erikbeli, Kefli Obası, Kadırga Yaylası, Kadırga Camii)
 * - Hızlı Işınlanma ve Trabzon Bölge Durumu
 */

export class YaylaPanel {
  constructor({
    env,
    teleportPoints,
    regionStatuses,
    onTimeChange,
    onHourSlide,
    onClockSpeedChange,
    onFogChange,
    onWeatherChange,
    onSnowSlide,
    onQualityChange,
    onTrafficToggle,
    onCockpitQuick,
    onLightsToggle,
    onHazardToggle,
    onHornBeep,
    onGpsSelect,
    onGpsClear,
    onTeleport,
  }) {
    this.env = env;
    this.onTimeChange = onTimeChange;
    this.onHourSlide = onHourSlide;
    this.onClockSpeedChange = onClockSpeedChange;
    this.onFogChange = onFogChange;
    this.onWeatherChange = onWeatherChange;
    this.onSnowSlide = onSnowSlide;
    this.onQualityChange = onQualityChange;
    this.onTrafficToggle = onTrafficToggle;
    this.onCockpitQuick = onCockpitQuick;
    this.onLightsToggle = onLightsToggle;
    this.onHazardToggle = onHazardToggle;
    this.onHornBeep = onHornBeep;
    this.onGpsSelect = onGpsSelect;
    this.onGpsClear = onGpsClear;
    this.onTeleport = onTeleport;

    this.btnToggle = document.getElementById('btnYaylaToggle');
    this.panel = document.getElementById('yaylaPanel');
    this.btnClose = document.getElementById('btnYaylaClose');

    this.timeBtns = [...document.querySelectorAll('[data-time-mode]')];
    this.clockSpeedBtns = [...document.querySelectorAll('[data-clock-speed]')];
    this.rngHour = document.getElementById('rngClockHour');
    this.lblHour = document.getElementById('lblClockHour');

    this.fogBtns = [...document.querySelectorAll('[data-fog-mode]')];
    this.weatherBtns = [...document.querySelectorAll('[data-weather-mode]')];
    this.rngSnow = document.getElementById('rngSnowAmount');
    this.lblSnow = document.getElementById('lblSnowAmount');
    this.qualityBtns = [...document.querySelectorAll('[data-quality-mode]')];
    this.btnLights = document.getElementById('btnLightsToggle');
    this.btnHazard = document.getElementById('btnHazardToggle');
    this.btnHorn = document.getElementById('btnHornBeep');
    this.btnTraffic = document.getElementById('btnTrafficToggle');
    this.btnCockpitQuick = document.getElementById('btnCockpitQuick');

    this.gpsGrid = document.getElementById('gpsRouteGrid');
    this.btnGpsClear = document.getElementById('btnGpsClear');
    this.teleportList = document.getElementById('teleportGrid');
    this.regionList = document.getElementById('regionStatusList');

    this._bindEvents();
    this._renderGpsButtons(teleportPoints);
    this._renderTeleports(teleportPoints);
    this._renderRegions(regionStatuses);
    this.syncUI();
  }

  _bindEvents() {
    this.btnToggle?.addEventListener('click', () => {
      document.getElementById('convoyPanel')?.classList.remove('open');
      document.getElementById('controlsPanel')?.classList.remove('open');
      this.panel?.classList.toggle('open');
    });
    this.btnClose?.addEventListener('click', () => {
      this.panel?.classList.remove('open');
    });

    for (const btn of this.timeBtns) {
      btn.addEventListener('click', () => this.onTimeChange?.(btn.dataset.timeMode));
    }
    for (const btn of this.clockSpeedBtns) {
      btn.addEventListener('click', () => {
        this.onClockSpeedChange?.(Number(btn.dataset.clockSpeed));
      });
    }
    this.rngHour?.addEventListener('input', () => {
      const h = Number(this.rngHour.value) / 10;
      this.onHourSlide?.(h);
    });

    for (const btn of this.fogBtns) {
      btn.addEventListener('click', () => this.onFogChange?.(btn.dataset.fogMode));
    }
    for (const btn of this.weatherBtns) {
      btn.addEventListener('click', () => this.onWeatherChange?.(btn.dataset.weatherMode));
    }
    this.rngSnow?.addEventListener('input', () => {
      this.onSnowSlide?.(Number(this.rngSnow.value) / 100);
    });
    for (const btn of this.qualityBtns) {
      btn.addEventListener('click', () => this.onQualityChange?.(btn.dataset.qualityMode));
    }

    this.btnLights?.addEventListener('click', () => this.onLightsToggle?.());
    this.btnHazard?.addEventListener('click', () => this.onHazardToggle?.());
    this.btnHorn?.addEventListener('click', () => this.onHornBeep?.());
    this.btnTraffic?.addEventListener('click', () => this.onTrafficToggle?.());
    this.btnCockpitQuick?.addEventListener('click', () => {
      this.onCockpitQuick?.();
      this.panel?.classList.remove('open');
    });
    this.btnGpsClear?.addEventListener('click', () => this.onGpsClear?.());
  }

  _renderGpsButtons(points) {
    if (!this.gpsGrid) return;
    this.gpsGrid.innerHTML = '';
    for (const pt of points.filter((p) => p.primary)) {
      const btn = document.createElement('button');
      btn.type = 'button';
      btn.className = 'tp-btn gps';
      btn.textContent = `Rota: ${pt.name.replace(' Yaylası', '')}`;
      btn.addEventListener('click', () => {
        this.onGpsSelect?.(pt);
        this.panel?.classList.remove('open');
      });
      this.gpsGrid.appendChild(btn);
    }
  }

  _renderTeleports(points) {
    if (!this.teleportList) return;
    this.teleportList.innerHTML = '';
    this.teleportList.style.maxHeight = '210px';
    this.teleportList.style.overflowY = 'auto';
    this.teleportList.style.paddingRight = '4px';
    for (const pt of points) {
      const btn = document.createElement('button');
      btn.type = 'button';
      btn.className = 'tp-btn' + (pt.primary ? ' primary' : '');
      const altSuffix = pt.elevMeters ? ` (${Math.round(pt.elevMeters)}m)` : '';
      btn.textContent = `${pt.name}${altSuffix}`;
      btn.addEventListener('click', () => {
        this.onTeleport?.(pt);
        this.panel?.classList.remove('open');
      });
      this.teleportList.appendChild(btn);
    }
  }

  _renderRegions(statuses) {
    if (!this.regionList) return;
    this.regionList.innerHTML = statuses
      .map((reg) => {
        const badge = reg.cached
          ? `<span class="reg-badge ready">Hazır</span>`
          : `<span class="reg-badge planned">Beklemede</span>`;
        const meta = reg.cached
          ? `${reg.stats?.asphaltKm || 0} km ana yol • ${Math.round(reg.minElevation)}–${Math.round(reg.maxElevation)} m`
          : `bolge-indir.bat ile eklenebilir`;
        return `
          <div class="region-row ${reg.cached ? 'ready' : ''}">
            <div class="region-head">
              <span class="region-name">${reg.name}</span>
              ${badge}
            </div>
            <div class="region-meta">${meta}</div>
          </div>
        `;
      })
      .join('');
  }

  syncUI(lightsOn = false, signalMode = 0) {
    const tMode = this.env.getTimeMode();
    const fMode = this.env.getFogMode();
    const wMode = this.env.getWeatherMode();
    const qMode = this.env.getQualityMode();
    const cSpeed = this.env.getClockSpeed();
    const snowPct = Math.round((this.env.getSnowAmount?.() || 0) * 100);

    for (const btn of this.timeBtns) {
      btn.classList.toggle('active', btn.dataset.timeMode === tMode);
    }
    for (const btn of this.clockSpeedBtns) {
      btn.classList.toggle('active', Number(btn.dataset.clockSpeed) === cSpeed);
    }
    if (this.rngHour) {
      this.rngHour.value = String(Math.round(this.env.getHour() * 10));
    }
    if (this.lblHour) {
      this.lblHour.textContent = this.env.getFormattedTime();
    }

    for (const btn of this.fogBtns) {
      btn.classList.toggle('active', btn.dataset.fogMode === fMode);
    }
    for (const btn of this.weatherBtns) {
      btn.classList.toggle('active', btn.dataset.weatherMode === wMode);
    }
    if (this.rngSnow) {
      this.rngSnow.value = String(snowPct);
    }
    if (this.lblSnow) {
      this.lblSnow.textContent = `%${snowPct}`;
    }
    for (const btn of this.qualityBtns) {
      btn.classList.toggle('active', btn.dataset.qualityMode === qMode);
    }
    if (this.btnLights) {
      this.btnLights.classList.toggle('active', lightsOn);
      this.btnLights.textContent = lightsOn ? 'Far: Açık (L)' : 'Far: Kapalı (L)';
    }
    if (this.btnHazard) {
      const haz = signalMode === 3;
      this.btnHazard.classList.toggle('active', haz);
      this.btnHazard.textContent = haz ? 'Dörtlü: Açık (X)' : 'Dörtlü (X)';
    }
    if (this.btnTraffic && this.trafficMode) {
      this.btnTraffic.classList.toggle('active', this.trafficMode !== 'off');
      this.btnTraffic.textContent =
        this.trafficMode === 'dense'
          ? 'Yayla Trafiği: Yoğun (38)'
          : this.trafficMode === 'normal'
            ? 'Yayla Trafiği: Normal (18)'
            : 'Yayla Trafiği: Kapalı';
    }
  }

  setTrafficState(modeOrBool) {
    this.trafficMode =
      typeof modeOrBool === 'string' ? modeOrBool : modeOrBool ? 'dense' : 'off';
    if (this.btnTraffic) {
      this.btnTraffic.classList.toggle('active', this.trafficMode !== 'off');
      this.btnTraffic.textContent =
        this.trafficMode === 'dense'
          ? 'Yayla Trafiği: Yoğun (38)'
          : this.trafficMode === 'normal'
            ? 'Yayla Trafiği: Normal (18)'
            : 'Yayla Trafiği: Kapalı';
    }
  }
}
