import type * as THREE from 'three';

export type GraphicsPresetId = 'low' | 'medium' | 'high';
export type ShadowQuality = 'off' | 'low' | 'medium' | 'high';
export type CameraMode = 'chase' | 'cockpit';

export interface GraphicsSettings {
  preset: GraphicsPresetId;
  maxDpr: number;
  resolutionScale: number;
  shadowQuality: ShadowQuality;
}

export interface VehiclePose {
  position: THREE.Vector3;
  quaternion: THREE.Quaternion;
}

export interface VehicleState extends VehiclePose {
  linearVelocity: THREE.Vector3;
  angularVelocity: THREE.Vector3;
  steerAngle: number;
  wheelRotations: [number, number, number, number];
  wheelSuspensionLengths: [number, number, number, number];
  afterburnerIntensity: number;
}

export interface VehicleControls {
  throttle: number; // 0..1
  brake: number; // 0..1
  steer: number; // -1 (left) .. +1 (right)
  upshift: boolean;
  downshift: boolean;
}

export interface VehicleDebugTelemetry {
  speedKmh: number;
  rpm: number;
  gear: string;
  throttle: number;
  brake: number;
  steerAngleDeg: number;
  wheelSlip: [number, number, number, number];
  suspensionCompressionMm: [number, number, number, number];
  tcActive: boolean;
}

export interface SectorTiming {
  timeMs: number | null;
  deltaMs: number | null;
}

export interface CompletedLap {
  lapNumber: number;
  timeMs: number;
  invalid: boolean;
  deltaMs: number | null;
}

export interface LapTimingState {
  lap: number;
  lapStarted: boolean;
  currentLapTimeMs: number;
  currentLapInvalid: boolean;
  currentSector: 1 | 2 | 3;
  sectors: [SectorTiming, SectorTiming, SectorTiming];
  lastLap: CompletedLap | null;
  bestLapTimeMs: number | null;
  offTrackNoticeActive: boolean;
  isOffTrack: boolean;
}

export interface HudTelemetry {
  speedKmh: number;
  rpm: number | null;
  gear: string;
  lapTiming: LapTimingState;
  carPosition: { x: number; z: number };
  position: number | null;
  totalCars: number | null;
  cameraMode: CameraMode;
  fps: number;
  debug: VehicleDebugTelemetry;
}
