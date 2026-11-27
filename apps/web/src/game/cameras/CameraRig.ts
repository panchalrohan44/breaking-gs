import * as THREE from 'three';
import type { CameraMode, VehiclePose } from '../core/types';
import type { CameraAnchors } from '../vehicles/FormulaCar';

export class CameraRig {
  readonly camera: THREE.PerspectiveCamera;
  private mode: CameraMode = 'chase';
  private anchors: CameraAnchors;
  private modeBlend = 0; // 0 = chase, 1 = cockpit (interpolated in car-local space)
  private localPos = new THREE.Vector3();
  private localLook = new THREE.Vector3();
  private worldPos = new THREE.Vector3();
  private worldLook = new THREE.Vector3();

  constructor(aspect: number, anchors: CameraAnchors) {
    this.anchors = anchors;
    this.camera = new THREE.PerspectiveCamera(62, aspect, 0.1, 2800);
  }

  getMode(): CameraMode {
    return this.mode;
  }

  toggleMode(): CameraMode {
    this.mode = this.mode === 'chase' ? 'cockpit' : 'chase';
    return this.mode;
  }

  setAspect(aspect: number): void {
    this.camera.aspect = aspect;
    this.camera.updateProjectionMatrix();
  }

  snapTo(pose: VehiclePose): void {
    this.modeBlend = this.mode === 'cockpit' ? 1 : 0;
    this.applyRig(pose);
    this.camera.fov = this.mode === 'cockpit' ? 68 : 62;
    this.camera.updateProjectionMatrix();
  }

  update(pose: VehiclePose, dt: number): void {
    // Only blend between chase and cockpit in car-local space; camera stays locked to car under acceleration
    const targetBlend = this.mode === 'cockpit' ? 1 : 0;
    if (Math.abs(this.modeBlend - targetBlend) > 0.001) {
      const step = 1 - Math.exp(-12 * Math.min(dt, 0.1));
      this.modeBlend += (targetBlend - this.modeBlend) * step;
    } else {
      this.modeBlend = targetBlend;
    }

    const targetFov = 62 + (68 - 62) * this.modeBlend;
    if (Math.abs(this.camera.fov - targetFov) > 0.05) {
      this.camera.fov = targetFov;
      this.camera.updateProjectionMatrix();
    }

    this.applyRig(pose);
  }

  private applyRig(pose: VehiclePose): void {
    this.localPos.lerpVectors(
      this.anchors.chaseOffset,
      this.anchors.cockpitOffset,
      this.modeBlend,
    );
    this.localLook.lerpVectors(
      this.anchors.chaseLookOffset,
      this.anchors.cockpitLookOffset,
      this.modeBlend,
    );

    this.worldPos.copy(this.localPos).applyQuaternion(pose.quaternion).add(pose.position);
    this.worldLook.copy(this.localLook).applyQuaternion(pose.quaternion).add(pose.position);

    this.camera.position.copy(this.worldPos);
    this.camera.lookAt(this.worldLook);
  }
}
