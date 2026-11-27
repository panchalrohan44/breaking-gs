import * as THREE from 'three';
import type { ShadowQuality } from '../core/types';
import { SHADOW_MAP_SIZES } from '../rendering/GraphicsSettings';

export class EnvironmentBuilder {
  readonly group = new THREE.Group();
  private sunLight: THREE.DirectionalLight;
  private hemiLight: THREE.HemisphereLight;
  private skyMesh: THREE.Mesh;
  private groundMesh: THREE.Mesh;
  private skyTexture: THREE.CanvasTexture;
  private groundTexture: THREE.CanvasTexture;

  constructor(scene: THREE.Scene, shadowQuality: ShadowQuality) {
    this.group.name = 'Environment';

    // Atmospheric fog tuned for clear long-circuit visibility
    scene.fog = new THREE.FogExp2(0xc9d9eb, 0.00065);

    // Procedural sky gradient dome (cheap single-draw-call sky)
    this.skyTexture = createSkyGradientTexture();
    const skyGeo = new THREE.SphereGeometry(2200, 24, 16);
    const skyMat = new THREE.MeshBasicMaterial({
      map: this.skyTexture,
      side: THREE.BackSide,
      depthWrite: false,
      fog: false,
    });
    this.skyMesh = new THREE.Mesh(skyGeo, skyMat);
    this.group.add(this.skyMesh);

    // Hemisphere ambient fill (sky blue to warm tarmac/grass bounce)
    this.hemiLight = new THREE.HemisphereLight(0xdcebff, 0x3b4437, 0.9);
    this.hemiLight.position.set(0, 60, 0);
    this.group.add(this.hemiLight);

    // Primary directional sun light
    this.sunLight = new THREE.DirectionalLight(0xfff5e4, 2.2);
    this.sunLight.position.set(90, 180, 75);
    this.sunLight.shadow.camera.near = 10;
    this.sunLight.shadow.camera.far = 650;
    const frustum = 250;
    this.sunLight.shadow.camera.left = -frustum;
    this.sunLight.shadow.camera.right = frustum;
    this.sunLight.shadow.camera.top = frustum;
    this.sunLight.shadow.camera.bottom = -frustum;
    this.sunLight.shadow.bias = -0.0005;
    this.group.add(this.sunLight);
    this.group.add(this.sunLight.target);
    this.updateShadowQuality(shadowQuality);

    // Ground plane with subtle procedural turf grid
    this.groundTexture = createGroundTexture();
    const groundGeo = new THREE.PlaneGeometry(3600, 3600);
    const groundMat = new THREE.MeshLambertMaterial({
      map: this.groundTexture,
    });
    this.groundMesh = new THREE.Mesh(groundGeo, groundMat);
    this.groundMesh.rotation.x = -Math.PI / 2;
    this.groundMesh.position.y = -0.05;
    this.groundMesh.receiveShadow = true;
    this.group.add(this.groundMesh);

    scene.add(this.group);
  }

  fitShadowFrustum(bounds: THREE.Box3): void {
    const center = bounds.getCenter(new THREE.Vector3());
    const size = bounds.getSize(new THREE.Vector3());
    const halfSpan = Math.max(size.x, size.z) * 0.55 + 20;

    this.sunLight.target.position.copy(center);
    this.sunLight.target.updateMatrixWorld();
    this.sunLight.position.set(center.x + 110, center.y + 220, center.z + 90);

    const cam = this.sunLight.shadow.camera;
    cam.left = -halfSpan;
    cam.right = halfSpan;
    cam.top = halfSpan;
    cam.bottom = -halfSpan;
    cam.far = Math.max(500, halfSpan * 3);
    cam.updateProjectionMatrix();
  }

  updateShadowQuality(quality: ShadowQuality): void {
    const size = SHADOW_MAP_SIZES[quality];
    this.sunLight.castShadow = size > 0;
    if (size > 0 && this.sunLight.shadow.mapSize.width !== size) {
      this.sunLight.shadow.mapSize.set(size, size);
      if (this.sunLight.shadow.map) {
        this.sunLight.shadow.map.dispose();
        this.sunLight.shadow.map = null;
      }
    }
  }

  dispose(): void {
    this.skyMesh.geometry.dispose();
    (this.skyMesh.material as THREE.Material).dispose();
    this.groundMesh.geometry.dispose();
    (this.groundMesh.material as THREE.Material).dispose();
    this.skyTexture.dispose();
    this.groundTexture.dispose();
    if (this.sunLight.shadow.map) {
      this.sunLight.shadow.map.dispose();
    }
  }
}

function createSkyGradientTexture(): THREE.CanvasTexture {
  const canvas = document.createElement('canvas');
  canvas.width = 4;
  canvas.height = 256;
  const ctx = canvas.getContext('2d')!;
  const grad = ctx.createLinearGradient(0, 0, 0, 256);
  grad.addColorStop(0.0, '#1e4b85');
  grad.addColorStop(0.38, '#5b92cc');
  grad.addColorStop(0.52, '#c9d9eb');
  grad.addColorStop(1.0, '#8e9aa6');
  ctx.fillStyle = grad;
  ctx.fillRect(0, 0, 4, 256);
  const tex = new THREE.CanvasTexture(canvas);
  tex.colorSpace = THREE.SRGBColorSpace;
  return tex;
}

function createGroundTexture(): THREE.CanvasTexture {
  const canvas = document.createElement('canvas');
  canvas.width = 256;
  canvas.height = 256;
  const ctx = canvas.getContext('2d')!;
  ctx.fillStyle = '#3f5a36';
  ctx.fillRect(0, 0, 256, 256);
  ctx.strokeStyle = 'rgba(255, 255, 255, 0.04)';
  ctx.lineWidth = 2;
  ctx.strokeRect(0, 0, 256, 256);

  const tex = new THREE.CanvasTexture(canvas);
  tex.wrapS = THREE.RepeatWrapping;
  tex.wrapT = THREE.RepeatWrapping;
  tex.repeat.set(80, 80);
  tex.colorSpace = THREE.SRGBColorSpace;
  return tex;
}
