import * as THREE from 'three';
import type { GraphicsSettings } from '../core/types';

export class RendererManager {
  renderer!: THREE.WebGLRenderer;
  private container: HTMLElement;
  private settings: GraphicsSettings;
  private currentAntialias: boolean;

  constructor(container: HTMLElement, initialSettings: GraphicsSettings) {
    this.container = container;
    this.settings = { ...initialSettings };
    this.currentAntialias = initialSettings.preset !== 'low';
    this.createRenderer(this.currentAntialias);
    this.applySettings(this.settings);
  }

  applySettings(settings: GraphicsSettings): void {
    const wantsAntialias = settings.preset !== 'low';
    this.settings = { ...settings };

    // WebGL antialias is immutable at context creation; recreate only when it changes
    if (wantsAntialias !== this.currentAntialias) {
      this.disposeRenderer();
      this.currentAntialias = wantsAntialias;
      this.createRenderer(wantsAntialias);
    }

    this.renderer.toneMapping =
      settings.preset === 'low' ? THREE.NoToneMapping : THREE.ACESFilmicToneMapping;
    this.renderer.toneMappingExposure = settings.preset === 'low' ? 1.0 : 1.05;
    this.renderer.shadowMap.enabled = settings.shadowQuality !== 'off';
    this.resize();
  }

  resize(): void {
    const width = Math.max(1, this.container.clientWidth);
    const height = Math.max(1, this.container.clientHeight);
    const dpr = Math.min(window.devicePixelRatio || 1, this.settings.maxDpr);
    const effectiveRatio = Math.max(0.5, dpr * this.settings.resolutionScale);

    this.renderer.setPixelRatio(effectiveRatio);
    this.renderer.setSize(width, height, false);
  }

  render(scene: THREE.Scene, camera: THREE.Camera): void {
    this.renderer.render(scene, camera);
  }

  dispose(): void {
    this.disposeRenderer();
  }

  private createRenderer(antialias: boolean): void {
    this.renderer = new THREE.WebGLRenderer({
      antialias,
      powerPreference: 'high-performance',
    });
    this.renderer.outputColorSpace = THREE.SRGBColorSpace;
    this.renderer.shadowMap.type = THREE.PCFShadowMap;
    this.renderer.domElement.style.width = '100%';
    this.renderer.domElement.style.height = '100%';
    this.renderer.domElement.style.display = 'block';
    this.container.appendChild(this.renderer.domElement);
  }

  private disposeRenderer(): void {
    if (!this.renderer) return;
    this.renderer.forceContextLoss();
    this.renderer.dispose();
    if (this.renderer.domElement.parentElement === this.container) {
      this.container.removeChild(this.renderer.domElement);
    }
  }
}
