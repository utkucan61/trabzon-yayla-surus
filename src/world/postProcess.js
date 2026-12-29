/**
 * Sıfır Bağımlılıklı Sinematik WebGL2 Post-Processing Motoru (HDR Bloom + Filmic Renk + Vinyet).
 *
 * - Sahneyi HalfFloat RenderTarget'a çizer
 * - Parlak ışık kaynaklarını (Güneş halesi, gece farları, sinyal/stoplar, sıcak ev pencereleri,
 *   karlı zirve parlamaları) ayırıp 2 geçişli yumuşak Gaussian bulanıklaştırma ile HDR Bloom üretir
 * - ACES Filmic ton eşleme + hafif sinematik kontrast + yumuşak vinyet uygular
 * - Düşük (Low) grafik modunda otomatik devre dışı kalarak 60 FPS'i korur!
 */

import * as THREE from '../../vendor/three.module.min.js';

const FULLSCREEN_VERT = `
  varying vec2 vUv;
  void main() {
    vUv = uv;
    gl_Position = vec4(position.xy, 0.0, 1.0);
  }
`;

const BRIGHT_FRAG = `
  uniform sampler2D tDiffuse;
  uniform float uThreshold;
  varying vec2 vUv;
  void main() {
    vec3 c = texture2D(tDiffuse, vUv).rgb;
    float lum = dot(c, vec3(0.2126, 0.7152, 0.0722));
    float soft = smoothstep(uThreshold - 0.12, uThreshold + 0.35, lum);
    gl_FragColor = vec4(c * soft, 1.0);
  }
`;

const BLUR_FRAG = `
  uniform sampler2D tDiffuse;
  uniform vec2 uTexel;
  uniform vec2 uDir;
  varying vec2 vUv;
  void main() {
    vec2 stepUv = uTexel * uDir * 1.6;
    vec3 sum = texture2D(tDiffuse, vUv).rgb * 0.227027;
    sum += texture2D(tDiffuse, vUv + stepUv * 1.0).rgb * 0.1945946;
    sum += texture2D(tDiffuse, vUv - stepUv * 1.0).rgb * 0.1945946;
    sum += texture2D(tDiffuse, vUv + stepUv * 2.0).rgb * 0.1216216;
    sum += texture2D(tDiffuse, vUv - stepUv * 2.0).rgb * 0.1216216;
    sum += texture2D(tDiffuse, vUv + stepUv * 3.0).rgb * 0.054054;
    sum += texture2D(tDiffuse, vUv - stepUv * 3.0).rgb * 0.054054;
    sum += texture2D(tDiffuse, vUv + stepUv * 4.0).rgb * 0.016216;
    sum += texture2D(tDiffuse, vUv - stepUv * 4.0).rgb * 0.016216;
    gl_FragColor = vec4(sum, 1.0);
  }
`;

const COMPOSITE_FRAG = `
  uniform sampler2D tScene;
  uniform sampler2D tBloom;
  uniform float uBloomStrength;
  uniform float uExposure;
  uniform float uVignette;
  uniform float uWarmth;
  varying vec2 vUv;

  vec3 acesFilm(vec3 x) {
    float a = 2.51;
    float b = 0.03;
    float c = 2.43;
    float d = 0.59;
    float e = 0.14;
    return clamp((x * (a * x + b)) / (x * (c * x + d) + e), 0.0, 1.0);
  }

  void main() {
    vec3 col = texture2D(tScene, vUv).rgb;
    vec3 bloom = texture2D(tBloom, vUv).rgb;
    col += bloom * uBloomStrength;

    // Hafif gün batımı sıcaklığı & sinematik kontrast
    col *= vec3(1.0 + uWarmth * 0.06, 1.0 + uWarmth * 0.01, 1.0 - uWarmth * 0.05);
    col = acesFilm(col * uExposure);

    // Hafif doğal canlılık & derin sinematik kontrast (Forza / SnowRunner filmic ton)
    float luma = dot(col, vec3(0.2126, 0.7152, 0.0722));
    col = mix(vec3(luma), col, 1.12);
    col = smoothstep(vec3(-0.02), vec3(1.02), col);

    // Çok yumuşak lens vinyeti
    vec2 centered = vUv - 0.5;
    float vig = 1.0 - dot(centered, centered) * uVignette;
    col *= clamp(vig, 0.78, 1.0);

    // sRGB gama çıkışı
    col = pow(max(col, 0.0), vec3(1.0 / 2.2));
    gl_FragColor = vec4(col, 1.0);
  }
`;

export class CinematicPostProcess {
  constructor(renderer, options = {}) {
    this.renderer = renderer;
    this.isMobile = Boolean(options?.isMobile);
    this.enabled = !this.isMobile;
    this.bloomStrength = 0.34;
    this._targetsReady = false;
    this.sceneRT = null;
    this.bloomRT1 = null;
    this.bloomRT2 = null;

    this.orthoCam = new THREE.OrthographicCamera(-1, 1, 1, -1, 0, 1);
    const quadGeo = new THREE.PlaneGeometry(2, 2);

    this.brightMat = new THREE.ShaderMaterial({
      vertexShader: FULLSCREEN_VERT,
      fragmentShader: BRIGHT_FRAG,
      uniforms: {
        tDiffuse: { value: null },
        uThreshold: { value: 0.88 },
      },
      depthTest: false,
      depthWrite: false,
    });
    this.brightScene = new THREE.Scene();
    this.brightScene.add(new THREE.Mesh(quadGeo, this.brightMat));

    this.blurMat = new THREE.ShaderMaterial({
      vertexShader: FULLSCREEN_VERT,
      fragmentShader: BLUR_FRAG,
      uniforms: {
        tDiffuse: { value: null },
        uTexel: { value: new THREE.Vector2(1 / 256, 1 / 256) },
        uDir: { value: new THREE.Vector2(1, 0) },
      },
      depthTest: false,
      depthWrite: false,
    });
    this.blurScene = new THREE.Scene();
    this.blurScene.add(new THREE.Mesh(quadGeo, this.blurMat));

    this.compMat = new THREE.ShaderMaterial({
      vertexShader: FULLSCREEN_VERT,
      fragmentShader: COMPOSITE_FRAG,
      uniforms: {
        tScene: { value: null },
        tBloom: { value: null },
        uBloomStrength: { value: 0.34 },
        uExposure: { value: 1.08 },
        uVignette: { value: 0.34 },
        uWarmth: { value: 0.0 },
      },
      depthTest: false,
      depthWrite: false,
    });
    this.compScene = new THREE.Scene();
    this.compScene.add(new THREE.Mesh(quadGeo, this.compMat));

    if (this.enabled) {
      this._ensureTargets();
    }
  }

  _ensureTargets() {
    if (this._targetsReady) return;
    this._targetsReady = true;
    const w = Math.max(1, this.renderer.domElement.width);
    const h = Math.max(1, this.renderer.domElement.height);
    const rtOpts = {
      type: THREE.HalfFloatType,
      minFilter: THREE.LinearFilter,
      magFilter: THREE.LinearFilter,
      format: THREE.RGBAFormat,
    };
    this.sceneRT = new THREE.WebGLRenderTarget(w, h, {
      ...rtOpts,
      depthBuffer: true,
      samples: this.isMobile || w * h > 1800000 ? 0 : 2,
    });
    const bw = Math.max(1, w >> 2);
    const bh = Math.max(1, h >> 2);
    this.bloomRT1 = new THREE.WebGLRenderTarget(bw, bh, rtOpts);
    this.bloomRT2 = new THREE.WebGLRenderTarget(bw, bh, rtOpts);
    this.blurMat.uniforms.uTexel.value.set(1 / bw, 1 / bh);
  }

  setQuality(mode) {
    // Mobilde sadece 'high'/'ultra' seçilirse post-processing açılır; 'low' ve 'medium' sıfır ek geçişle akıcı çalışır!
    this.enabled = this.isMobile ? (mode === 'high' || mode === 'ultra') : mode !== 'low';
    this.bloomStrength = mode === 'ultra' ? 0.36 : mode === 'high' ? 0.30 : 0.22;
    if (this.enabled) {
      this._ensureTargets();
      this.resize();
    }
  }

  resize() {
    if (!this._targetsReady || !this.sceneRT) return;
    const dpr = this.renderer.getPixelRatio();
    const w = Math.max(1, Math.floor(window.innerWidth * dpr));
    const h = Math.max(1, Math.floor(window.innerHeight * dpr));
    this.sceneRT.setSize(w, h);
    const bw = Math.max(1, w >> 2);
    const bh = Math.max(1, h >> 2);
    this.bloomRT1.setSize(bw, bh);
    this.bloomRT2.setSize(bw, bh);
    this.blurMat.uniforms.uTexel.value.set(1 / bw, 1 / bh);
  }

  render(scene, camera, { nightLevel = 0, isSunset = false, snowAmount = 0 } = {}) {
    if (!this.enabled || !this._targetsReady) {
      this.renderer.setRenderTarget(null);
      this.renderer.render(scene, camera);
      return;
    }

    const prevTone = this.renderer.toneMapping;
    this.renderer.toneMapping = THREE.NoToneMapping;

    // 1. Ana HDR sahne
    this.renderer.setRenderTarget(this.sceneRT);
    this.renderer.clear();
    this.renderer.render(scene, camera);

    // 2. Parlak ışık çıkarımı (gece & gün batımında daha düşük eşik -> far ve pencereler parlar!)
    this.brightMat.uniforms.tDiffuse.value = this.sceneRT.texture;
    this.brightMat.uniforms.uThreshold.value = nightLevel > 0.5 ? 0.62 : snowAmount > 0.4 ? 1.05 : 0.88;
    this.renderer.setRenderTarget(this.bloomRT1);
    this.renderer.render(this.brightScene, this.orthoCam);

    // 3. Yatay + Dikey yumuşak Gaussian Bloom
    this.blurMat.uniforms.tDiffuse.value = this.bloomRT1.texture;
    this.blurMat.uniforms.uDir.value.set(1, 0);
    this.renderer.setRenderTarget(this.bloomRT2);
    this.renderer.render(this.blurScene, this.orthoCam);

    this.blurMat.uniforms.tDiffuse.value = this.bloomRT2.texture;
    this.blurMat.uniforms.uDir.value.set(0, 1);
    this.renderer.setRenderTarget(this.bloomRT1);
    this.renderer.render(this.blurScene, this.orthoCam);

    // 4. Nihai Sinematik ACES Filmic + Bloom + Vinyet birleştirme
    this.compMat.uniforms.tScene.value = this.sceneRT.texture;
    this.compMat.uniforms.tBloom.value = this.bloomRT1.texture;
    this.compMat.uniforms.uBloomStrength.value = this.bloomStrength * (1 + nightLevel * 0.45);
    this.compMat.uniforms.uExposure.value = nightLevel > 0.6 ? 1.15 : snowAmount > 0.4 ? 0.94 : 0.99;
    this.compMat.uniforms.uWarmth.value = isSunset ? 1.0 : 0.0;
    this.renderer.setRenderTarget(null);
    this.renderer.render(this.compScene, this.orthoCam);

    this.renderer.toneMapping = prevTone;
  }
}
