import RAPIER from '@dimforge/rapier3d-compat';
import * as THREE from 'three';
import type {
  VehicleControls,
  VehicleDebugTelemetry,
  VehiclePose,
  VehicleState,
} from '../core/types';
import { FORMULA_CAR_CONFIG, type VehicleConfig } from '../vehicles/VehicleConfig';
import type { PhysicsWorld } from './PhysicsWorld';

const LOCAL_FORWARD = new THREE.Vector3(0, 0, -1);
const LOCAL_RIGHT = new THREE.Vector3(1, 0, 0);

export class VehiclePhysics {
  readonly chassis: RAPIER.RigidBody;
  readonly controller: RAPIER.DynamicRayCastVehicleController;
  readonly config: VehicleConfig;

  private gearIndex = 0; // -1 = R, 0 = N, 1..N = forward gears
  private rpm: number;
  private steerAngle = 0;
  private brakeLevel = 0;
  private afterburnerTimer = 0;
  private wheelSlip: [number, number, number, number] = [0, 0, 0, 0];
  private suspensionCompressionMm: [number, number, number, number] = [0, 0, 0, 0];
  private tcActive = false;

  private tmpQuat = new THREE.Quaternion();
  private tmpForward = new THREE.Vector3();
  private tmpRight = new THREE.Vector3();
  private tmpVel = new THREE.Vector3();

  constructor(physicsWorld: PhysicsWorld, spawnPose: VehiclePose, config = FORMULA_CAR_CONFIG) {
    this.config = config;
    this.rpm = config.engine.idleRpm;

    const bodyDesc = RAPIER.RigidBodyDesc.dynamic()
      .setTranslation(spawnPose.position.x, spawnPose.position.y + 0.11, spawnPose.position.z)
      .setRotation({
        x: spawnPose.quaternion.x,
        y: spawnPose.quaternion.y,
        z: spawnPose.quaternion.z,
        w: spawnPose.quaternion.w,
      })
      .setLinearDamping(config.linearDamping)
      .setAngularDamping(config.angularDamping)
      .setCanSleep(false);

    this.chassis = physicsWorld.world.createRigidBody(bodyDesc);

    const ext = config.chassisHalfExtents;
    const colliderDesc = RAPIER.ColliderDesc.cuboid(ext.x, ext.y, ext.z)
      .setTranslation(0, config.chassisColliderOffsetY, 0)
      .setMass(config.chassisMassKg)
      .setFriction(0.25)
      .setRestitution(0.15);
    physicsWorld.world.createCollider(colliderDesc, this.chassis);

    this.controller = physicsWorld.world.createVehicleController(this.chassis);
    this.controller.indexUpAxis = 1;
    this.controller.setIndexForwardAxis = 2;

    const dir = { x: 0, y: -1, z: 0 };
    const axle = { x: -1, y: 0, z: 0 };

    for (let i = 0; i < config.wheels.length; i++) {
      const w = config.wheels[i];
      this.controller.addWheel(w.connectionPoint, dir, axle, w.suspensionRestLength, w.radius);
      this.controller.setWheelMaxSuspensionTravel(i, w.maxSuspensionTravel);
      this.controller.setWheelSuspensionStiffness(i, w.suspensionStiffness);
      this.controller.setWheelSuspensionCompression(i, w.suspensionCompression);
      this.controller.setWheelSuspensionRelaxation(i, w.suspensionRelaxation);
      this.controller.setWheelMaxSuspensionForce(i, w.maxSuspensionForce);
      this.controller.setWheelFrictionSlip(i, w.frictionSlip);
      this.controller.setWheelSideFrictionStiffness(i, w.sideFrictionStiffness);
    }
  }

  reset(pose: VehiclePose): void {
    this.chassis.setTranslation({ x: pose.position.x, y: pose.position.y + 0.11, z: pose.position.z }, true);
    this.chassis.setRotation(
      { x: pose.quaternion.x, y: pose.quaternion.y, z: pose.quaternion.z, w: pose.quaternion.w },
      true,
    );
    this.chassis.setLinvel({ x: 0, y: 0, z: 0 }, true);
    this.chassis.setAngvel({ x: 0, y: 0, z: 0 }, true);
    this.chassis.resetForces(true);
    this.chassis.resetTorques(true);

    this.gearIndex = 0;
    this.rpm = this.config.engine.idleRpm;
    this.steerAngle = 0;
    this.brakeLevel = 0;
    this.afterburnerTimer = 0;
    this.tcActive = false;
  }

  step(dt: number, controls: VehicleControls): void {
    const r = this.chassis.rotation();
    const lv = this.chassis.linvel();
    this.tmpQuat.set(r.x, r.y, r.z, r.w);
    this.tmpForward.copy(LOCAL_FORWARD).applyQuaternion(this.tmpQuat);
    this.tmpRight.copy(LOCAL_RIGHT).applyQuaternion(this.tmpQuat);
    this.tmpVel.set(lv.x, lv.y, lv.z);

    const forwardSpeed = this.tmpVel.dot(this.tmpForward); // + when moving -Z
    const lateralSpeed = this.tmpVel.dot(this.tmpRight);
    const speedAbs = this.tmpVel.length();
    const speedKmh = Math.abs(forwardSpeed) * 3.6;

    // 1. Speed-sensitive steering (A = -1 -> +steerAngle left, D = +1 -> -steerAngle right)
    const steerFade = Math.min(1, speedKmh / this.config.steering.speedFadeEndKmh);
    const maxSteer =
      this.config.steering.maxAngleRad +
      (this.config.steering.minAngleAtHighSpeedRad - this.config.steering.maxAngleRad) * steerFade;
    const targetSteer = -controls.steer * maxSteer;
    const rate = Math.abs(controls.steer) > 0.02 ? this.config.steering.steerRate : this.config.steering.returnRate;
    const maxDelta = rate * dt;
    this.steerAngle += THREE.MathUtils.clamp(targetSteer - this.steerAngle, -maxDelta, maxDelta);

    // 2. Manual gearbox (E = upshift, Q = downshift; must shift through N to R)
    const maxGear = this.config.engine.gearRatios.length;
    if (controls.upshift && this.gearIndex < maxGear) {
      this.gearIndex += 1;
    }
    if (controls.downshift && this.gearIndex > -1) {
      this.gearIndex -= 1;
    }

    // 3. Realistic progressive braking (S always brakes; W drives in gears 1..6 and R)
    const throttleInput = controls.throttle;
    const rawBrakeInput = controls.brake;

    // Hydraulic brake ramp (prevents instant artificial lock-stop)
    const brakeRate = this.config.brakes.brakeRampRate * dt;
    if (rawBrakeInput > this.brakeLevel) {
      this.brakeLevel = Math.min(rawBrakeInput, this.brakeLevel + brakeRate);
    } else {
      this.brakeLevel = Math.max(rawBrakeInput, this.brakeLevel - brakeRate * 1.6);
    }

    // 4. RPM & Engine Torque Curve
    const drivenWheelRadius = this.config.wheels[2].radius;
    const gearRatio = this.getCurrentGearRatio();
    const wheelRpm = (Math.abs(forwardSpeed) / (2 * Math.PI * drivenWheelRadius)) * 60;
    const targetWheelEngineRpm = wheelRpm * Math.abs(gearRatio) * this.config.engine.finalDrive;

    if (this.gearIndex === 0) {
      const freeRev =
        this.config.engine.idleRpm +
        throttleInput * (this.config.engine.redlineRpm - this.config.engine.idleRpm);
      this.rpm += (freeRev - this.rpm) * Math.min(1, dt * 8);
    } else {
      const clutchSlipRpm = this.config.engine.idleRpm + throttleInput * 3200;
      const coupledRpm = Math.max(clutchSlipRpm, targetWheelEngineRpm);
      this.rpm += (coupledRpm - this.rpm) * Math.min(1, dt * 14);
    }
    this.rpm = THREE.MathUtils.clamp(this.rpm, this.config.engine.idleRpm, this.config.engine.redlineRpm);

    // Exhaust afterburner triggers for 2.5s when hitting near-max RPM in Neutral
    if (this.gearIndex === 0 && this.rpm >= this.config.engine.redlineRpm - 600) {
      this.afterburnerTimer = 2.5;
    } else if (this.afterburnerTimer > 0) {
      this.afterburnerTimer = Math.max(0, this.afterburnerTimer - dt);
    }

    const revLimiter = this.rpm >= this.config.engine.redlineRpm - 150 ? 0.15 : 1.0;
    const engineTorque =
      this.config.engine.maxTorqueNm * evaluateTorqueCurve(this.config.engine.torqueCurve, this.rpm);

    let driveForceTotal = 0;
    if (this.gearIndex !== 0) {
      if (throttleInput > 0.02) {
        const wheelTorque =
          engineTorque *
          gearRatio *
          this.config.engine.finalDrive *
          this.config.engine.drivetrainEfficiency *
          throttleInput *
          revLimiter;
        const torqueDriveForce = wheelTorque / drivenWheelRadius;
        // Clamp longitudinal drive force by tyre static friction limit (mu * FN_total)
        const normalForce =
          this.config.chassisMassKg * 9.81 +
          0.5 * this.config.aero.airDensity * this.config.aero.downforceCoeff * this.config.aero.frontalAreaM2 * speedAbs * speedAbs;
        const maxTractionForce = this.config.tyres.frictionCoeff * normalForce;
        driveForceTotal = THREE.MathUtils.clamp(torqueDriveForce, -maxTractionForce, maxTractionForce);
      } else if (Math.abs(forwardSpeed) > 2.0) {
        driveForceTotal = -Math.sign(forwardSpeed) * this.config.brakes.engineBraking;
      }
    }

    // 5. Tyre grip & weight-transfer-driven Understeer / Oversteer + Traction Control
    const speedNorm = Math.min(1, speedKmh / 220);
    const steerMag = Math.abs(controls.steer);
    const lateralSlipRatio = Math.abs(lateralSpeed) / Math.max(4, speedAbs);

    // Physical tyre saturation: high-speed steering saturation softens front bite slightly (mild understeer);
    // trail-braking or low-gear cornering softens rear bite slightly (controllable oversteer).
    const understeerFactor =
      speedNorm * steerMag * (0.55 + 0.35 * throttleInput) * this.config.tyres.understeerGain;

    const lowGearPowerOversteer =
      this.gearIndex >= 1 && this.gearIndex <= 3 && throttleInput > 0.7 && steerMag > 0.35
        ? (throttleInput - 0.55) * steerMag * (1.1 - this.gearIndex * 0.2)
        : 0;
    const trailBrakeOversteer = this.brakeLevel > 0.3 && steerMag > 0.3 ? this.brakeLevel * steerMag * 0.6 : 0;
    const oversteerFactor =
      (lowGearPowerOversteer + trailBrakeOversteer) * this.config.tyres.oversteerGain;

    this.tcActive = false;
    if (throttleInput > 0.25 && this.gearIndex > 0 && lateralSlipRatio > this.config.tyres.tractionControlSlipThreshold) {
      const excess = Math.min(1, (lateralSlipRatio - this.config.tyres.tractionControlSlipThreshold) / 0.35);
      driveForceTotal *= 1 - excess * this.config.tyres.tractionControlMaxCut;
      this.tcActive = true;
    }

    const frontStiffness =
      this.config.tyres.baseSideStiffnessFront * Math.max(0.78, 1 - understeerFactor);
    const rearStiffness =
      this.config.tyres.baseSideStiffnessRear * Math.max(0.88, 1 - oversteerFactor);

    // Aero downforce increases normal load -> higher available brake grip at speed
    const brakeGripScale = 1 + 0.45 * speedNorm;
    let effectiveBrake = this.brakeLevel * this.config.brakes.maxBrakeImpulse * brakeGripScale;

    // Static tyre hold at standstill when no throttle is applied (prevents micro-creep/yaw)
    if (throttleInput <= 0.02 && speedAbs < 0.25) {
      effectiveBrake = Math.max(effectiveBrake, 25);
    }

    for (let i = 0; i < this.config.wheels.length; i++) {
      const w = this.config.wheels[i];
      this.controller.setWheelSteering(i, w.isFront ? this.steerAngle : 0);
      this.controller.setWheelSideFrictionStiffness(i, w.isFront ? frontStiffness : rearStiffness);
      this.controller.setWheelEngineForce(i, w.isDriven ? -driveForceTotal * 0.5 : 0);

      const bias = w.isFront ? this.config.brakes.frontBias : 1 - this.config.brakes.frontBias;
      this.controller.setWheelBrake(i, effectiveBrake * bias);
    }

    // 6. Newtonian Aerodynamic Downforce, Drag & Rolling Resistance (no artificial yaw torques)
    this.chassis.resetForces(true);
    this.chassis.resetTorques(true);

    const horizSpeed = Math.hypot(this.tmpVel.x, this.tmpVel.z);
    if (horizSpeed > 0.1) {
      const qDyn = 0.5 * this.config.aero.airDensity * horizSpeed * horizSpeed * this.config.aero.frontalAreaM2;
      const downforce = this.config.aero.downforceCoeff * qDyn;
      const aeroDrag = this.config.aero.dragCoeff * qDyn;
      const rollingResistance = 0.015 * this.config.chassisMassKg * 9.81;
      const totalResist = aeroDrag + rollingResistance;
      const invSpeed = 1 / horizSpeed;
      this.chassis.addForce(
        {
          x: -this.tmpVel.x * invSpeed * totalResist,
          y: -downforce,
          z: -this.tmpVel.z * invSpeed * totalResist,
        },
        true,
      );
    }

    // 7. Step Rapier VehicleController
    const chassisHandle = this.chassis.handle;
    this.controller.updateVehicle(dt, undefined, undefined, (col) => col.parent()?.handle !== chassisHandle);

    // 8. Record per-wheel slip & suspension travel
    for (let i = 0; i < 4; i++) {
      const w = this.config.wheels[i];
      const suspLen = this.controller.wheelSuspensionLength(i) ?? w.suspensionRestLength;
      this.suspensionCompressionMm[i] = Math.max(0, (w.suspensionRestLength - suspLen) * 1000);

      const sideImp = Math.abs(this.controller.wheelSideImpulse(i) ?? 0);
      const fwdImp = Math.abs(this.controller.wheelForwardImpulse(i) ?? 0);
      const suspForce = Math.max(1, this.controller.wheelSuspensionForce(i) ?? 1);
      this.wheelSlip[i] = Math.min(1, (sideImp + fwdImp * 0.35) / (suspForce * 0.08));
    }
  }

  readState(out: VehicleState): void {
    const t = this.chassis.translation();
    const r = this.chassis.rotation();
    const lv = this.chassis.linvel();
    const av = this.chassis.angvel();

    out.position.set(t.x, t.y, t.z);
    out.quaternion.set(r.x, r.y, r.z, r.w);
    out.linearVelocity.set(lv.x, lv.y, lv.z);
    out.angularVelocity.set(av.x, av.y, av.z);
    out.steerAngle = this.steerAngle;
    out.afterburnerIntensity = Math.min(1, this.afterburnerTimer / 0.6);

    for (let i = 0; i < 4; i++) {
      out.wheelRotations[i] = this.controller.wheelRotation(i) ?? 0;
      out.wheelSuspensionLengths[i] =
        this.controller.wheelSuspensionLength(i) ?? this.config.wheels[i].suspensionRestLength;
    }
  }

  getDebugTelemetry(controls: VehicleControls): VehicleDebugTelemetry {
    const lv = this.chassis.linvel();
    const r = this.chassis.rotation();
    this.tmpQuat.set(r.x, r.y, r.z, r.w);
    this.tmpForward.copy(LOCAL_FORWARD).applyQuaternion(this.tmpQuat);
    this.tmpVel.set(lv.x, lv.y, lv.z);

    return {
      speedKmh: Math.abs(this.tmpVel.dot(this.tmpForward)) * 3.6,
      rpm: this.rpm,
      gear: this.getGearLabel(),
      throttle: controls.throttle,
      brake: this.brakeLevel,
      steerAngleDeg: THREE.MathUtils.radToDeg(this.steerAngle),
      wheelSlip: [...this.wheelSlip] as [number, number, number, number],
      suspensionCompressionMm: [...this.suspensionCompressionMm] as [number, number, number, number],
      tcActive: this.tcActive,
    };
  }

  getGearLabel(): string {
    if (this.gearIndex === -1) return 'R';
    if (this.gearIndex === 0) return 'N';
    return String(this.gearIndex);
  }

  private getCurrentGearRatio(): number {
    if (this.gearIndex === -1) return this.config.engine.reverseRatio;
    if (this.gearIndex === 0) return 0;
    return this.config.engine.gearRatios[this.gearIndex - 1] ?? 1;
  }
}

function evaluateTorqueCurve(
  curve: readonly (readonly [number, number])[],
  rpm: number,
): number {
  if (rpm <= curve[0][0]) return curve[0][1];
  for (let i = 1; i < curve.length; i++) {
    const [r1, m1] = curve[i];
    if (rpm <= r1) {
      const [r0, m0] = curve[i - 1];
      const t = (rpm - r0) / Math.max(1, r1 - r0);
      return m0 + (m1 - m0) * t;
    }
  }
  return curve[curve.length - 1][1];
}
