import type * as THREE from 'three';
import type { VehiclePose } from '../core/types';

export interface TrackDefinition {
  id: string;
  name: string;
  width: number;
  samples: number;
  controlPoints: readonly [number, number, number][];
  pitLanePoints?: readonly [number, number, number][];
  pitLaneWidth?: number;
  startLineT: number;
  gridSlots: number;
}

export interface TrackBuildResult {
  group: THREE.Group;
  centerline: THREE.CatmullRomCurve3;
  startPose: VehiclePose;
  gridPoses: VehiclePose[];
  colliderMeshes: THREE.Mesh[];
  dispose: () => void;
}
