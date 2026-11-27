import * as THREE from 'three';
import type { CompletedLap, LapTimingState, SectorTiming } from '../core/types';

interface TrackSample {
  x: number;
  z: number;
  t: number;
}

const SAMPLE_COUNT = 360;
const SECTOR_1_END = 1 / 3;
const SECTOR_2_END = 2 / 3;

// Car bounding corners in local XZ space (half-width 1.05 m, half-length 2.15 m)
const CAR_CORNERS: readonly [number, number][] = [
  [-1.05, -2.15],
  [1.05, -2.15],
  [-1.05, 2.15],
  [1.05, 2.15],
];

export class LapTimer {
  private samples: TrackSample[] = [];
  private trackPlusKerbHalfWidth: number;
  private lastSampleIdx = 0;
  private prevT: number | null = null;

  private lap = 1;
  private lapStarted = false;
  private currentLapTimeMs = 0;
  private sectorStartMs = 0;
  private currentLapInvalid = false;
  private currentSector: 1 | 2 | 3 = 1;
  private sectors: [SectorTiming, SectorTiming, SectorTiming] = [
    { timeMs: null, deltaMs: null },
    { timeMs: null, deltaMs: null },
    { timeMs: null, deltaMs: null },
  ];
  private prevSectorTimes: [number | null, number | null, number | null] = [null, null, null];
  private prevLapTimeMs: number | null = null;
  private lastLap: CompletedLap | null = null;
  private bestLapTimeMs: number | null = null;
  private offTrackNoticeTimer = 0;
  private isOffTrack = false;

  private tmpCorner = new THREE.Vector3();

  constructor(centerline: THREE.CatmullRomCurve3, trackWidth: number, startLineT = 0) {
    // Outer edge of track + kerb (1.1 m)
    this.trackPlusKerbHalfWidth = trackWidth * 0.5 + 1.1;

    const pt = new THREE.Vector3();
    for (let i = 0; i < SAMPLE_COUNT; i++) {
      const t = i / SAMPLE_COUNT;
      centerline.getPointAt(t, pt);
      const tRel = (((t - startLineT) % 1) + 1) % 1;
      this.samples.push({ x: pt.x, z: pt.z, t: tRel });
    }
  }

  resetCurrentLap(): void {
    this.prevT = null;
    this.lapStarted = false;
    this.currentLapTimeMs = 0;
    this.sectorStartMs = 0;
    this.currentLapInvalid = false;
    this.currentSector = 1;
    this.offTrackNoticeTimer = 0;
    this.isOffTrack = false;
    this.sectors = [
      { timeMs: null, deltaMs: null },
      { timeMs: null, deltaMs: null },
      { timeMs: null, deltaMs: null },
    ];
  }

  update(position: THREE.Vector3, quaternion: THREE.Quaternion, dt: number): void {
    if (this.offTrackNoticeTimer > 0) {
      this.offTrackNoticeTimer = Math.max(0, this.offTrackNoticeTimer - dt);
    }

    const { t: currT, idx: centerIdx } = this.findClosestTrackPoint(position.x, position.z);

    // 100% of the car is off-track iff ALL 4 corners are outside track + kerb
    let allCornersOffTrack = true;
    for (const [cx, cz] of CAR_CORNERS) {
      this.tmpCorner.set(cx, 0, cz).applyQuaternion(quaternion).add(position);
      const dist = this.distanceToCenterlineNear(this.tmpCorner.x, this.tmpCorner.z, centerIdx);
      if (dist <= this.trackPlusKerbHalfWidth) {
        allCornersOffTrack = false;
        break;
      }
    }
    this.isOffTrack = allCornersOffTrack;

    if (this.prevT === null) {
      this.prevT = currT;
      return;
    }

    const crossedFinishForward = this.prevT > 0.85 && currT < 0.15;

    if (!this.lapStarted) {
      if (crossedFinishForward) {
        this.lapStarted = true;
        this.currentLapTimeMs = 0;
        this.sectorStartMs = 0;
        this.currentSector = 1;
        this.currentLapInvalid = false;
        this.sectors = [
          { timeMs: null, deltaMs: null },
          { timeMs: null, deltaMs: null },
          { timeMs: null, deltaMs: null },
        ];
      }
      this.prevT = currT;
      return;
    }

    this.currentLapTimeMs += dt * 1000;

    if (this.isOffTrack && !this.currentLapInvalid) {
      this.currentLapInvalid = true;
      this.offTrackNoticeTimer = 3.0;
    }

    // Sector 1 -> Sector 2
    if (this.currentSector === 1 && this.prevT < SECTOR_1_END && currT >= SECTOR_1_END) {
      const s1 = this.currentLapTimeMs - this.sectorStartMs;
      const prevS1 = this.prevSectorTimes[0];
      this.sectors[0] = { timeMs: s1, deltaMs: prevS1 !== null ? s1 - prevS1 : null };
      this.currentSector = 2;
      this.sectorStartMs = this.currentLapTimeMs;
    }

    // Sector 2 -> Sector 3
    if (this.currentSector === 2 && this.prevT < SECTOR_2_END && currT >= SECTOR_2_END) {
      const s2 = this.currentLapTimeMs - this.sectorStartMs;
      const prevS2 = this.prevSectorTimes[1];
      this.sectors[1] = { timeMs: s2, deltaMs: prevS2 !== null ? s2 - prevS2 : null };
      this.currentSector = 3;
      this.sectorStartMs = this.currentLapTimeMs;
    }

    // Sector 3 -> Finish Line (Lap complete)
    if (this.currentSector === 3 && crossedFinishForward) {
      const s3 = this.currentLapTimeMs - this.sectorStartMs;
      const prevS3 = this.prevSectorTimes[2];
      this.sectors[2] = { timeMs: s3, deltaMs: prevS3 !== null ? s3 - prevS3 : null };

      const completedTime = this.currentLapTimeMs;
      const deltaMs = this.prevLapTimeMs !== null ? completedTime - this.prevLapTimeMs : null;

      this.lastLap = {
        lapNumber: this.lap,
        timeMs: completedTime,
        invalid: this.currentLapInvalid,
        deltaMs,
      };

      if (!this.currentLapInvalid && (this.bestLapTimeMs === null || completedTime < this.bestLapTimeMs)) {
        this.bestLapTimeMs = completedTime;
      }

      this.prevLapTimeMs = completedTime;
      this.prevSectorTimes = [
        this.sectors[0].timeMs,
        this.sectors[1].timeMs,
        this.sectors[2].timeMs,
      ];

      this.lap += 1;
      this.currentLapTimeMs = 0;
      this.sectorStartMs = 0;
      this.currentSector = 1;
      this.currentLapInvalid = false;
    }

    this.prevT = currT;
  }

  getState(): LapTimingState {
    return {
      lap: this.lap,
      lapStarted: this.lapStarted,
      currentLapTimeMs: this.currentLapTimeMs,
      currentLapInvalid: this.currentLapInvalid,
      currentSector: this.currentSector,
      sectors: this.sectors,
      lastLap: this.lastLap,
      bestLapTimeMs: this.bestLapTimeMs,
      offTrackNoticeActive: this.offTrackNoticeTimer > 0,
      isOffTrack: this.isOffTrack,
    };
  }

  private findClosestTrackPoint(x: number, z: number): { t: number; idx: number } {
    const n = this.samples.length;
    let bestIdx = this.lastSampleIdx;
    let bestDistSq = Infinity;

    const searchRadius = this.prevT === null ? n : 18;
    for (let offset = -searchRadius; offset <= searchRadius; offset++) {
      const idx = ((this.lastSampleIdx + offset) % n + n) % n;
      const s = this.samples[idx];
      const dx = x - s.x;
      const dz = z - s.z;
      const d2 = dx * dx + dz * dz;
      if (d2 < bestDistSq) {
        bestDistSq = d2;
        bestIdx = idx;
      }
    }

    this.lastSampleIdx = bestIdx;
    return { t: this.samples[bestIdx].t, idx: bestIdx };
  }

  private distanceToCenterlineNear(x: number, z: number, centerIdx: number): number {
    const n = this.samples.length;
    let minDistSq = Infinity;

    for (let offset = -2; offset <= 1; offset++) {
      const i0 = ((centerIdx + offset) % n + n) % n;
      const i1 = (i0 + 1) % n;
      const a = this.samples[i0];
      const b = this.samples[i1];
      const d2 = pointToSegmentDistSq(x, z, a.x, a.z, b.x, b.z);
      if (d2 < minDistSq) minDistSq = d2;
    }

    return Math.sqrt(minDistSq);
  }
}

function pointToSegmentDistSq(
  px: number,
  pz: number,
  ax: number,
  az: number,
  bx: number,
  bz: number,
): number {
  const abx = bx - ax;
  const abz = bz - az;
  const lenSq = abx * abx + abz * abz;
  if (lenSq <= 1e-6) {
    const dx = px - ax;
    const dz = pz - az;
    return dx * dx + dz * dz;
  }
  const t = Math.max(0, Math.min(1, ((px - ax) * abx + (pz - az) * abz) / lenSq));
  const cx = ax + t * abx;
  const cz = az + t * abz;
  const dx = px - cx;
  const dz = pz - cz;
  return dx * dx + dz * dz;
}
