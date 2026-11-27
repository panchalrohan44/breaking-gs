import * as THREE from 'three';
import { mergeGeometries } from 'three/examples/jsm/utils/BufferGeometryUtils.js';
import type { VehicleState } from '../core/types';
import { FORMULA_CAR_CONFIG } from './VehicleConfig';

export interface FormulaCarWheels {
  frontLeft: THREE.Group;
  frontRight: THREE.Group;
  rearLeft: THREE.Group;
  rearRight: THREE.Group;
}

export interface CameraAnchors {
  chaseOffset: THREE.Vector3;
  chaseLookOffset: THREE.Vector3;
  cockpitOffset: THREE.Vector3;
  cockpitLookOffset: THREE.Vector3;
}

export class FormulaCar {
  readonly group = new THREE.Group();
  readonly chassisGroup = new THREE.Group();
  readonly wheels: FormulaCarWheels;
  readonly cameraAnchors: CameraAnchors = {
    chaseOffset: new THREE.Vector3(0, 2.15, 5.6),
    chaseLookOffset: new THREE.Vector3(0, 0.75, -2.5),
    cockpitOffset: new THREE.Vector3(0, 0.96, 0.12),
    cockpitLookOffset: new THREE.Vector3(0, 0.86, -15),
  };

  private wheelList: THREE.Group[];
  private afterburnerOuter: THREE.Mesh;
  private afterburnerCore: THREE.Mesh;
  private geometries: THREE.BufferGeometry[] = [];
  private materials: THREE.Material[] = [];

  constructor() {
    this.group.name = 'FormulaCar';
    this.chassisGroup.name = 'ChassisGroup';
    this.group.add(this.chassisGroup);

    const bodyMat = this.trackMat(
      new THREE.MeshStandardMaterial({ color: 0xd92626, roughness: 0.35, metalness: 0.25 }),
    );
    const carbonMat = this.trackMat(
      new THREE.MeshStandardMaterial({ color: 0x1b1e24, roughness: 0.65, metalness: 0.15 }),
    );
    const accentMat = this.trackMat(
      new THREE.MeshStandardMaterial({ color: 0xf4f6f8, roughness: 0.4, metalness: 0.1 }),
    );
    const tyreMat = this.trackMat(
      new THREE.MeshStandardMaterial({ color: 0x18191c, roughness: 0.88, metalness: 0.05 }),
    );
    const rimMat = this.trackMat(
      new THREE.MeshStandardMaterial({ color: 0xc2c8d1, roughness: 0.3, metalness: 0.7 }),
    );

    const bodyGeos: THREE.BufferGeometry[] = [];
    const carbonGeos: THREE.BufferGeometry[] = [];
    const accentGeos: THREE.BufferGeometry[] = [];

    // 1. Main chassis monocoque + nosecone (forward = -Z)
    bodyGeos.push(transformedGeo(new THREE.BoxGeometry(0.68, 0.42, 2.3), 0, 0.42, 0.1));
    bodyGeos.push(transformedGeo(new THREE.BoxGeometry(0.42, 0.26, 1.35), 0, 0.34, -1.65));
    carbonGeos.push(transformedGeo(new THREE.BoxGeometry(1.4, 0.05, 3.3), 0, 0.14, 0.15));

    // 2. Sidepods + engine cover / airbox
    bodyGeos.push(transformedGeo(new THREE.BoxGeometry(0.38, 0.36, 1.45), -0.52, 0.37, 0.45));
    bodyGeos.push(transformedGeo(new THREE.BoxGeometry(0.38, 0.36, 1.45), 0.52, 0.37, 0.45));
    bodyGeos.push(transformedGeo(new THREE.BoxGeometry(0.32, 0.32, 1.05), 0, 0.72, 0.85));
    accentGeos.push(transformedGeo(new THREE.BoxGeometry(0.05, 0.28, 0.9), 0, 0.85, 1.15));

    // 3. Cockpit tub + steering wheel
    carbonGeos.push(transformedGeo(new THREE.BoxGeometry(0.48, 0.16, 0.78), 0, 0.56, -0.05));
    carbonGeos.push(transformedGeo(new THREE.BoxGeometry(0.24, 0.16, 0.06), 0, 0.68, -0.34));

    // 4. Halo safety structure
    carbonGeos.push(
      transformedGeo(new THREE.CylinderGeometry(0.028, 0.032, 0.42, 8), 0, 0.76, -0.44, {
        rx: -0.52,
      }),
    );
    carbonGeos.push(
      transformedGeo(
        new THREE.TorusGeometry(0.29, 0.03, 8, 16, Math.PI * 1.15),
        0,
        0.89,
        -0.06,
        { rx: Math.PI / 2, rz: -Math.PI * 0.075 },
      ),
    );

    // 5. Front wing
    carbonGeos.push(transformedGeo(new THREE.BoxGeometry(1.88, 0.05, 0.48), 0, 0.16, -2.32));
    accentGeos.push(transformedGeo(new THREE.BoxGeometry(1.82, 0.04, 0.24), 0, 0.21, -2.24));
    bodyGeos.push(transformedGeo(new THREE.BoxGeometry(0.04, 0.26, 0.52), -0.94, 0.25, -2.32));
    bodyGeos.push(transformedGeo(new THREE.BoxGeometry(0.04, 0.26, 0.52), 0.94, 0.25, -2.32));

    // 6. Rear wing
    carbonGeos.push(transformedGeo(new THREE.BoxGeometry(1.12, 0.05, 0.34), 0, 0.96, 1.98));
    accentGeos.push(
      transformedGeo(new THREE.BoxGeometry(1.12, 0.04, 0.22), 0, 1.06, 2.08, { rx: 0.28 }),
    );
    bodyGeos.push(transformedGeo(new THREE.BoxGeometry(0.04, 0.52, 0.46), -0.56, 0.88, 2.0));
    bodyGeos.push(transformedGeo(new THREE.BoxGeometry(0.04, 0.52, 0.46), 0.56, 0.88, 2.0));
    carbonGeos.push(transformedGeo(new THREE.BoxGeometry(0.06, 0.42, 0.16), 0, 0.72, 1.92));

    this.addMergedMesh('BodyMesh', bodyGeos, bodyMat, true);
    this.addMergedMesh('CarbonMesh', carbonGeos, carbonMat, true);
    this.addMergedMesh('AccentMesh', accentGeos, accentMat, false);

    // 7. Four separate wheel groups driven by physics suspension & spin
    this.wheels = {
      frontLeft: this.createWheel('Wheel_FL', -0.86, 0.33, -1.52, 0.33, 0.26, tyreMat, rimMat),
      frontRight: this.createWheel('Wheel_FR', 0.86, 0.33, -1.52, 0.33, 0.26, tyreMat, rimMat),
      rearLeft: this.createWheel('Wheel_RL', -0.88, 0.35, 1.42, 0.35, 0.34, tyreMat, rimMat),
      rearRight: this.createWheel('Wheel_RR', 0.88, 0.35, 1.42, 0.35, 0.34, tyreMat, rimMat),
    };
    this.wheelList = [
      this.wheels.frontLeft,
      this.wheels.frontRight,
      this.wheels.rearLeft,
      this.wheels.rearRight,
    ];

    // 8. Rear exhaust afterburner flame cones (hidden unless active)
    const outerGeo = this.trackGeo(new THREE.ConeGeometry(0.14, 1.35, 10));
    outerGeo.rotateX(Math.PI / 2);
    outerGeo.translate(0, 0, 0.675);
    const outerMat = this.trackMat(
      new THREE.MeshBasicMaterial({
        color: 0xff6a00,
        transparent: true,
        opacity: 0.78,
        blending: THREE.AdditiveBlending,
        depthWrite: false,
      }),
    );
    this.afterburnerOuter = new THREE.Mesh(outerGeo, outerMat);
    this.afterburnerOuter.position.set(0, 0.42, 2.08);
    this.afterburnerOuter.visible = false;
    this.chassisGroup.add(this.afterburnerOuter);

    const coreGeo = this.trackGeo(new THREE.ConeGeometry(0.075, 0.85, 10));
    coreGeo.rotateX(Math.PI / 2);
    coreGeo.translate(0, 0, 0.425);
    const coreMat = this.trackMat(
      new THREE.MeshBasicMaterial({
        color: 0x7fd4ff,
        transparent: true,
        opacity: 0.92,
        blending: THREE.AdditiveBlending,
        depthWrite: false,
      }),
    );
    this.afterburnerCore = new THREE.Mesh(coreGeo, coreMat);
    this.afterburnerCore.position.set(0, 0.42, 2.08);
    this.afterburnerCore.visible = false;
    this.chassisGroup.add(this.afterburnerCore);
  }

  applyState(state: VehicleState): void {
    this.group.position.copy(state.position);
    this.group.quaternion.copy(state.quaternion);

    this.wheels.frontLeft.rotation.y = state.steerAngle;
    this.wheels.frontRight.rotation.y = state.steerAngle;

    for (let i = 0; i < 4; i++) {
      const cfg = FORMULA_CAR_CONFIG.wheels[i];
      const wheelGroup = this.wheelList[i];
      const suspLen = state.wheelSuspensionLengths[i];
      wheelGroup.position.y = cfg.connectionPoint.y - suspLen;

      // Rotate inner tyre/rim meshes around local X axle
      const spinAngle = -state.wheelRotations[i];
      for (const child of wheelGroup.children) {
        child.rotation.x = spinAngle;
      }
    }

    const active = state.afterburnerIntensity > 0.02;
    this.afterburnerOuter.visible = active;
    this.afterburnerCore.visible = active;
    if (active) {
      const flicker = 0.85 + 0.3 * Math.sin(performance.now() * 0.06);
      const lenScale = state.afterburnerIntensity * flicker;
      this.afterburnerOuter.scale.set(1, 1, lenScale);
      this.afterburnerCore.scale.set(1, 1, lenScale * 0.95);
    }
  }

  dispose(): void {
    for (const geo of this.geometries) geo.dispose();
    for (const mat of this.materials) mat.dispose();
  }

  private addMergedMesh(
    name: string,
    geos: THREE.BufferGeometry[],
    mat: THREE.Material,
    castShadow: boolean,
  ): void {
    const merged = mergeGeometries(geos, false);
    for (const g of geos) g.dispose();
    if (!merged) return;

    this.geometries.push(merged);
    const mesh = new THREE.Mesh(merged, mat);
    mesh.name = name;
    mesh.castShadow = castShadow;
    mesh.receiveShadow = true;
    this.chassisGroup.add(mesh);
  }

  private createWheel(
    name: string,
    x: number,
    y: number,
    z: number,
    radius: number,
    width: number,
    tyreMat: THREE.Material,
    rimMat: THREE.Material,
  ): THREE.Group {
    const wheelGroup = new THREE.Group();
    wheelGroup.name = name;
    wheelGroup.position.set(x, y, z);

    const tyreGeo = this.trackGeo(new THREE.CylinderGeometry(radius, radius, width, 18));
    tyreGeo.rotateZ(Math.PI / 2);
    const tyreMesh = new THREE.Mesh(tyreGeo, tyreMat);
    tyreMesh.castShadow = true;
    wheelGroup.add(tyreMesh);

    const rimGeo = this.trackGeo(
      new THREE.CylinderGeometry(radius * 0.56, radius * 0.56, width + 0.015, 12),
    );
    rimGeo.rotateZ(Math.PI / 2);
    const rimMesh = new THREE.Mesh(rimGeo, rimMat);
    wheelGroup.add(rimMesh);

    this.group.add(wheelGroup);
    return wheelGroup;
  }

  private trackGeo<T extends THREE.BufferGeometry>(geo: T): T {
    this.geometries.push(geo);
    return geo;
  }

  private trackMat<T extends THREE.Material>(mat: T): T {
    this.materials.push(mat);
    return mat;
  }
}

function transformedGeo(
  geo: THREE.BufferGeometry,
  x: number,
  y: number,
  z: number,
  rot?: { rx?: number; ry?: number; rz?: number },
): THREE.BufferGeometry {
  if (rot?.rx) geo.rotateX(rot.rx);
  if (rot?.ry) geo.rotateY(rot.ry);
  if (rot?.rz) geo.rotateZ(rot.rz);
  geo.translate(x, y, z);
  return geo;
}
