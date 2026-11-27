import * as THREE from 'three';
import { CameraRig } from '../cameras/CameraRig';
import { InputManager } from '../controls/InputManager';
import { PhysicsWorld } from '../physics/PhysicsWorld';
import { VehiclePhysics } from '../physics/VehiclePhysics';
import { createDefaultGraphicsSettings } from '../rendering/GraphicsSettings';
import { RendererManager } from '../rendering/RendererManager';
import { EnvironmentBuilder } from '../scene/EnvironmentBuilder';
import { LapTimer } from '../tracks/LapTimer';
import { TEST_CIRCUIT } from '../tracks/TestCircuit';
import { buildTrack } from '../tracks/TrackBuilder';
import type { TrackBuildResult } from '../tracks/TrackTypes';
import { FormulaCar } from '../vehicles/FormulaCar';
import { RacingHud } from '../../ui/RacingHud';
import type { GraphicsSettings, VehicleControls, VehicleState } from './types';

const FIXED_DT = 1 / 60;
const MAX_FRAME_DT = 0.1;

export class GameApp {
  private container: HTMLElement;
  private scene: THREE.Scene;
  private rendererManager: RendererManager;
  private environment: EnvironmentBuilder;
  private track: TrackBuildResult;
  private lapTimer: LapTimer;
  private physicsWorld: PhysicsWorld;
  private vehiclePhysics: VehiclePhysics;
  private car: FormulaCar;
  private cameraRig: CameraRig;
  private input: InputManager;
  private hud: RacingHud;
  private resizeObserver: ResizeObserver;

  private settings: GraphicsSettings;
  private rafId: number | null = null;
  private lastTime = 0;
  private accumulator = 0;
  private fpsFrames = 0;
  private fpsAccumulator = 0;
  private currentFps = 0;

  private prevState: VehicleState;
  private currState: VehicleState;
  private renderState: VehicleState;
  private lastControls: VehicleControls = {
    throttle: 0,
    brake: 0,
    steer: 0,
    upshift: false,
    downshift: false,
  };

  private constructor(container: HTMLElement, physicsWorld: PhysicsWorld) {
    this.container = container;
    this.physicsWorld = physicsWorld;
    this.settings = createDefaultGraphicsSettings();

    this.scene = new THREE.Scene();
    this.rendererManager = new RendererManager(this.container, this.settings);
    this.environment = new EnvironmentBuilder(this.scene, this.settings.shadowQuality);

    this.track = buildTrack(TEST_CIRCUIT);
    this.scene.add(this.track.group);
    this.environment.fitShadowFrustum(new THREE.Box3().setFromObject(this.track.group));
    this.physicsWorld.addStaticMeshColliders(this.track.colliderMeshes);
    this.lapTimer = new LapTimer(this.track.centerline, TEST_CIRCUIT.width, TEST_CIRCUIT.startLineT);

    this.vehiclePhysics = new VehiclePhysics(this.physicsWorld, this.track.startPose);
    this.prevState = createEmptyVehicleState();
    this.currState = createEmptyVehicleState();
    this.renderState = createEmptyVehicleState();
    this.vehiclePhysics.readState(this.currState);
    copyVehicleState(this.currState, this.prevState);
    copyVehicleState(this.currState, this.renderState);

    this.car = new FormulaCar();
    this.car.applyState(this.renderState);
    this.scene.add(this.car.group);

    const aspect =
      Math.max(1, this.container.clientWidth) / Math.max(1, this.container.clientHeight);
    this.cameraRig = new CameraRig(aspect, this.car.cameraAnchors);
    this.cameraRig.snapTo(this.renderState);

    this.input = new InputManager({
      onToggleCamera: () => this.toggleCamera(),
      onResetVehicle: () => this.resetVehicle(),
    });

    this.hud = new RacingHud(
      this.container,
      this.settings,
      this.track.centerline,
      TEST_CIRCUIT.startLineT,
      {
        onSettingsChange: (next) => this.applyGraphicsSettings(next),
        onToggleCamera: () => this.toggleCamera(),
        onResetVehicle: () => this.resetVehicle(),
      },
    );

    this.resizeObserver = new ResizeObserver(() => this.handleResize());
    this.resizeObserver.observe(this.container);
  }

  static async create(container: HTMLElement): Promise<GameApp> {
    const physicsWorld = await PhysicsWorld.create(FIXED_DT);
    return new GameApp(container, physicsWorld);
  }

  start(): void {
    if (this.rafId !== null) return;
    this.lastTime = performance.now();
    const tick = (now: number) => {
      const rawDt = Math.max(0, (now - this.lastTime) / 1000);
      this.lastTime = now;

      this.fpsFrames += 1;
      this.fpsAccumulator += rawDt;
      if (this.fpsAccumulator >= 0.5) {
        this.currentFps = Math.round(this.fpsFrames / this.fpsAccumulator);
        this.fpsFrames = 0;
        this.fpsAccumulator = 0;
      }

      const clampedDt = Math.min(rawDt, MAX_FRAME_DT);
      this.accumulator += clampedDt;
      while (this.accumulator >= FIXED_DT) {
        copyVehicleState(this.currState, this.prevState);
        this.lastControls = this.input.sampleControls();
        this.vehiclePhysics.step(FIXED_DT, this.lastControls);
        this.physicsWorld.step();
        this.vehiclePhysics.readState(this.currState);
        this.lapTimer.update(this.currState.position, this.currState.quaternion, FIXED_DT);
        this.accumulator -= FIXED_DT;
      }

      const alpha = this.accumulator / FIXED_DT;
      interpolateVehicleState(this.prevState, this.currState, alpha, this.renderState);

      this.car.applyState(this.renderState);
      this.cameraRig.update(this.renderState, clampedDt);
      this.rendererManager.render(this.scene, this.cameraRig.camera);

      const debug = this.vehiclePhysics.getDebugTelemetry(this.lastControls);
      this.hud.update({
        speedKmh: debug.speedKmh,
        rpm: debug.rpm,
        gear: debug.gear,
        lapTiming: this.lapTimer.getState(),
        carPosition: { x: this.renderState.position.x, z: this.renderState.position.z },
        position: null,
        totalCars: null,
        cameraMode: this.cameraRig.getMode(),
        fps: this.currentFps,
        debug,
      });

      this.rafId = requestAnimationFrame(tick);
    };
    this.rafId = requestAnimationFrame(tick);
  }

  dispose(): void {
    if (this.rafId !== null) {
      cancelAnimationFrame(this.rafId);
      this.rafId = null;
    }
    this.resizeObserver.disconnect();
    this.input.dispose();
    this.hud.dispose();
    this.car.dispose();
    this.track.dispose();
    this.environment.dispose();
    this.physicsWorld.free();
    this.rendererManager.dispose();
  }

  private resetVehicle(): void {
    this.vehiclePhysics.reset(this.track.startPose);
    this.lapTimer.resetCurrentLap();
    this.vehiclePhysics.readState(this.currState);
    copyVehicleState(this.currState, this.prevState);
    copyVehicleState(this.currState, this.renderState);
    this.car.applyState(this.renderState);
    this.cameraRig.snapTo(this.renderState);
  }

  private toggleCamera(): void {
    this.cameraRig.toggleMode();
  }

  private applyGraphicsSettings(next: GraphicsSettings): void {
    this.settings = { ...next };
    this.rendererManager.applySettings(this.settings);
    this.environment.updateShadowQuality(this.settings.shadowQuality);
  }

  private handleResize(): void {
    this.rendererManager.resize();
    const aspect =
      Math.max(1, this.container.clientWidth) / Math.max(1, this.container.clientHeight);
    this.cameraRig.setAspect(aspect);
  }
}

function createEmptyVehicleState(): VehicleState {
  return {
    position: new THREE.Vector3(),
    quaternion: new THREE.Quaternion(),
    linearVelocity: new THREE.Vector3(),
    angularVelocity: new THREE.Vector3(),
    steerAngle: 0,
    wheelRotations: [0, 0, 0, 0],
    wheelSuspensionLengths: [0.24, 0.24, 0.24, 0.24],
    afterburnerIntensity: 0,
  };
}

function copyVehicleState(src: VehicleState, dst: VehicleState): void {
  dst.position.copy(src.position);
  dst.quaternion.copy(src.quaternion);
  dst.linearVelocity.copy(src.linearVelocity);
  dst.angularVelocity.copy(src.angularVelocity);
  dst.steerAngle = src.steerAngle;
  dst.afterburnerIntensity = src.afterburnerIntensity;
  for (let i = 0; i < 4; i++) {
    dst.wheelRotations[i] = src.wheelRotations[i];
    dst.wheelSuspensionLengths[i] = src.wheelSuspensionLengths[i];
  }
}

function interpolateVehicleState(
  a: VehicleState,
  b: VehicleState,
  alpha: number,
  out: VehicleState,
): void {
  out.position.lerpVectors(a.position, b.position, alpha);
  out.quaternion.slerpQuaternions(a.quaternion, b.quaternion, alpha);
  out.linearVelocity.lerpVectors(a.linearVelocity, b.linearVelocity, alpha);
  out.angularVelocity.lerpVectors(a.angularVelocity, b.angularVelocity, alpha);
  out.steerAngle = a.steerAngle + (b.steerAngle - a.steerAngle) * alpha;
  out.afterburnerIntensity =
    a.afterburnerIntensity + (b.afterburnerIntensity - a.afterburnerIntensity) * alpha;
  for (let i = 0; i < 4; i++) {
    out.wheelRotations[i] =
      a.wheelRotations[i] + (b.wheelRotations[i] - a.wheelRotations[i]) * alpha;
    out.wheelSuspensionLengths[i] =
      a.wheelSuspensionLengths[i] +
      (b.wheelSuspensionLengths[i] - a.wheelSuspensionLengths[i]) * alpha;
  }
}
