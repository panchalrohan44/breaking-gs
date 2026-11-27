import * as THREE from 'three';
import type { VehiclePose } from '../core/types';
import type { TrackBuildResult, TrackDefinition } from './TrackTypes';

const UP = new THREE.Vector3(0, 1, 0);
const LOCAL_FORWARD = new THREE.Vector3(0, 0, -1);

export function buildTrack(def: TrackDefinition): TrackBuildResult {
  const group = new THREE.Group();
  group.name = `Track_${def.id}`;

  const disposables: Array<{ dispose: () => void }> = [];
  const colliderMeshes: THREE.Mesh[] = [];
  const points = def.controlPoints.map(([x, y, z]) => new THREE.Vector3(x, y, z));
  const centerline = new THREE.CatmullRomCurve3(points, true, 'catmullrom', 0.4);

  const halfWidth = def.width / 2;
  const kerbWidth = 1.1;
  const barrierOffset = halfWidth + kerbWidth + 4.5;

  // 1. Main closed asphalt ribbon with boundary lines baked into texture
  const asphaltTex = createAsphaltTexture(def.samples);
  disposables.push(asphaltTex);
  const trackGeo = buildRibbonGeometry(centerline, def.samples, def.width, 0.02, true);
  const trackMat = new THREE.MeshLambertMaterial({ map: asphaltTex });
  disposables.push(trackGeo, trackMat);
  const trackMesh = new THREE.Mesh(trackGeo, trackMat);
  trackMesh.receiveShadow = true;
  group.add(trackMesh);

  // 2. Left & right kerbs
  const kerbTex = createKerbTexture(def.samples);
  disposables.push(kerbTex);
  const kerbMat = new THREE.MeshLambertMaterial({ map: kerbTex });
  disposables.push(kerbMat);

  for (const side of [-1, 1] as const) {
    const kerbGeo = buildOffsetRibbonGeometry(
      centerline,
      def.samples,
      side * (halfWidth + kerbWidth * 0.5),
      kerbWidth,
      0.028,
      true,
    );
    disposables.push(kerbGeo);
    const kerbMesh = new THREE.Mesh(kerbGeo, kerbMat);
    kerbMesh.receiveShadow = true;
    group.add(kerbMesh);
  }

  // 3. Outer & inner safety barriers
  const barrierTex = createBarrierTexture(def.samples);
  disposables.push(barrierTex);
  const barrierMat = new THREE.MeshLambertMaterial({ map: barrierTex, side: THREE.DoubleSide });
  disposables.push(barrierMat);

  for (const side of [-1, 1] as const) {
    const barrierGeo = buildWallGeometry(
      centerline,
      def.samples,
      side * barrierOffset,
      1.1,
      0.0,
      true,
    );
    disposables.push(barrierGeo);
    const barrierMesh = new THREE.Mesh(barrierGeo, barrierMat);
    barrierMesh.castShadow = true;
    barrierMesh.receiveShadow = true;
    group.add(barrierMesh);
    colliderMeshes.push(barrierMesh);
  }

  // 4. Optional pit lane & pit wall
  if (def.pitLanePoints && def.pitLanePoints.length >= 3) {
    const pitPts = def.pitLanePoints.map(([x, y, z]) => new THREE.Vector3(x, y, z));
    const pitCurve = new THREE.CatmullRomCurve3(pitPts, false, 'catmullrom', 0.35);
    const pitWidth = def.pitLaneWidth ?? 7.0;
    const pitSamples = Math.max(40, Math.floor(def.samples * 0.25));

    const pitTex = createPitAsphaltTexture(pitSamples);
    disposables.push(pitTex);
    const pitGeo = buildRibbonGeometry(pitCurve, pitSamples, pitWidth, 0.015, false);
    const pitMat = new THREE.MeshLambertMaterial({ map: pitTex });
    disposables.push(pitGeo, pitMat);
    const pitMesh = new THREE.Mesh(pitGeo, pitMat);
    pitMesh.receiveShadow = true;
    group.add(pitMesh);

    const pitWallGeo = buildWallGeometry(pitCurve, pitSamples, pitWidth * 0.5 + 0.6, 0.9, 0.0, false);
    disposables.push(pitWallGeo);
    const pitWallMesh = new THREE.Mesh(pitWallGeo, barrierMat);
    pitWallMesh.castShadow = true;
    group.add(pitWallMesh);
    colliderMeshes.push(pitWallMesh);
  }

  // 5. Start/finish line
  const startPos = centerline.getPointAt(def.startLineT);
  const startTan = centerline.getTangentAt(def.startLineT).normalize();
  const startQuat = new THREE.Quaternion().setFromUnitVectors(LOCAL_FORWARD, startTan);

  const finishTex = createCheckeredTexture();
  disposables.push(finishTex);
  const finishGeo = new THREE.PlaneGeometry(def.width - 0.6, 2.2);
  finishGeo.rotateX(-Math.PI / 2);
  const finishMat = new THREE.MeshBasicMaterial({ map: finishTex });
  disposables.push(finishGeo, finishMat);

  const finishMesh = new THREE.Mesh(finishGeo, finishMat);
  finishMesh.position.copy(startPos).setY(startPos.y + 0.032);
  finishMesh.quaternion.copy(startQuat);
  group.add(finishMesh);

  // 6. Instanced starting grid markings (2xN staggered, 1 draw call)
  const gridPoses: VehiclePose[] = [];
  if (def.gridSlots > 0) {
    const trackLength = centerline.getLength();
    const slotGeo = createGridSlotGeometry();
    const slotMat = new THREE.MeshBasicMaterial({ color: 0xf2f4f8 });
    disposables.push(slotGeo, slotMat);

    const gridInstanced = new THREE.InstancedMesh(slotGeo, slotMat, def.gridSlots);
    const matrix = new THREE.Matrix4();
    const scale = new THREE.Vector3(1, 1, 1);

    for (let i = 0; i < def.gridSlots; i++) {
      const row = Math.floor(i / 2);
      const col = i % 2;
      const distBehind = 8 + row * 8 + col * 3.5;
      const t = (((def.startLineT - distBehind / trackLength) % 1) + 1) % 1;

      const pos = centerline.getPointAt(t);
      const tan = centerline.getTangentAt(t).normalize();
      const right = new THREE.Vector3().crossVectors(tan, UP).normalize();
      const lateralOffset = col === 0 ? -def.width * 0.22 : def.width * 0.22;

      const slotPos = pos.clone().addScaledVector(right, lateralOffset);
      const slotQuat = new THREE.Quaternion().setFromUnitVectors(LOCAL_FORWARD, tan);

      matrix.compose(
        new THREE.Vector3(slotPos.x, slotPos.y + 0.031, slotPos.z),
        slotQuat,
        scale,
      );
      gridInstanced.setMatrixAt(i, matrix);

      gridPoses.push({
        position: new THREE.Vector3(slotPos.x, slotPos.y + 0.02, slotPos.z),
        quaternion: slotQuat.clone(),
      });
    }
    gridInstanced.instanceMatrix.needsUpdate = true;
    group.add(gridInstanced);
  }

  return {
    group,
    centerline,
    startPose: gridPoses[0] ?? {
      position: new THREE.Vector3(startPos.x, startPos.y + 0.02, startPos.z),
      quaternion: startQuat.clone(),
    },
    gridPoses,
    colliderMeshes,
    dispose: () => {
      for (const item of disposables) {
        item.dispose();
      }
    },
  };
}

function buildRibbonGeometry(
  curve: THREE.CatmullRomCurve3,
  segments: number,
  width: number,
  yOffset: number,
  closed: boolean,
): THREE.BufferGeometry {
  return buildOffsetRibbonGeometry(curve, segments, 0, width, yOffset, closed);
}

function buildOffsetRibbonGeometry(
  curve: THREE.CatmullRomCurve3,
  segments: number,
  lateralCenter: number,
  width: number,
  yOffset: number,
  closed: boolean,
): THREE.BufferGeometry {
  const half = width * 0.5;
  const positions: number[] = [];
  const uvs: number[] = [];
  const indices: number[] = [];

  const pt = new THREE.Vector3();
  const tan = new THREE.Vector3();
  const right = new THREE.Vector3();

  for (let i = 0; i <= segments; i++) {
    const t = closed ? (i % segments) / segments : i / segments;
    curve.getPointAt(t, pt);
    curve.getTangentAt(t, tan).normalize();
    right.crossVectors(tan, UP).normalize();

    const leftOffset = lateralCenter - half;
    const rightOffset = lateralCenter + half;

    positions.push(
      pt.x + right.x * leftOffset,
      pt.y + yOffset,
      pt.z + right.z * leftOffset,
      pt.x + right.x * rightOffset,
      pt.y + yOffset,
      pt.z + right.z * rightOffset,
    );
    uvs.push(0, i / segments, 1, i / segments);

    if (i < segments) {
      const base = i * 2;
      indices.push(base, base + 1, base + 2, base + 1, base + 3, base + 2);
    }
  }

  const geo = new THREE.BufferGeometry();
  geo.setAttribute('position', new THREE.Float32BufferAttribute(positions, 3));
  geo.setAttribute('uv', new THREE.Float32BufferAttribute(uvs, 2));
  geo.setIndex(indices);
  geo.computeVertexNormals();
  return geo;
}

function buildWallGeometry(
  curve: THREE.CatmullRomCurve3,
  segments: number,
  lateralOffset: number,
  height: number,
  yOffset: number,
  closed: boolean,
): THREE.BufferGeometry {
  const positions: number[] = [];
  const uvs: number[] = [];
  const indices: number[] = [];

  const pt = new THREE.Vector3();
  const tan = new THREE.Vector3();
  const right = new THREE.Vector3();

  for (let i = 0; i <= segments; i++) {
    const t = closed ? (i % segments) / segments : i / segments;
    curve.getPointAt(t, pt);
    curve.getTangentAt(t, tan).normalize();
    right.crossVectors(tan, UP).normalize();

    const wx = pt.x + right.x * lateralOffset;
    const wz = pt.z + right.z * lateralOffset;

    positions.push(wx, pt.y + yOffset, wz, wx, pt.y + yOffset + height, wz);
    uvs.push(i / segments, 0, i / segments, 1);

    if (i < segments) {
      const base = i * 2;
      indices.push(base, base + 2, base + 1, base + 1, base + 2, base + 3);
    }
  }

  const geo = new THREE.BufferGeometry();
  geo.setAttribute('position', new THREE.Float32BufferAttribute(positions, 3));
  geo.setAttribute('uv', new THREE.Float32BufferAttribute(uvs, 2));
  geo.setIndex(indices);
  geo.computeVertexNormals();
  return geo;
}

function createGridSlotGeometry(): THREE.BufferGeometry {
  const w = 2.4;
  const l = 4.6;
  const bar = 0.14;

  const positions = [
    -w / 2, 0, -l / 2, w / 2, 0, -l / 2, -w / 2, 0, -l / 2 + bar, w / 2, 0, -l / 2 + bar,
    -w / 2, 0, -l / 2, -w / 2 + bar, 0, -l / 2, -w / 2, 0, l / 2, -w / 2 + bar, 0, l / 2,
    w / 2 - bar, 0, -l / 2, w / 2, 0, -l / 2, w / 2 - bar, 0, l / 2, w / 2, 0, l / 2,
  ];
  const normals = new Array(12 * 3).fill(0).map((_, idx) => (idx % 3 === 1 ? 1 : 0));
  const indices = [
    0, 2, 1, 1, 2, 3,
    4, 6, 5, 5, 6, 7,
    8, 10, 9, 9, 10, 11,
  ];

  const geo = new THREE.BufferGeometry();
  geo.setAttribute('position', new THREE.Float32BufferAttribute(positions, 3));
  geo.setAttribute('normal', new THREE.Float32BufferAttribute(normals, 3));
  geo.setIndex(indices);
  return geo;
}

function createAsphaltTexture(samples: number): THREE.CanvasTexture {
  const canvas = document.createElement('canvas');
  canvas.width = 256;
  canvas.height = 64;
  const ctx = canvas.getContext('2d')!;
  ctx.fillStyle = '#2d3138';
  ctx.fillRect(0, 0, 256, 64);

  ctx.fillStyle = 'rgba(255, 255, 255, 0.03)';
  for (let i = 0; i < 120; i++) {
    ctx.fillRect((i * 37) % 256, (i * 19) % 64, 2, 2);
  }

  ctx.fillStyle = '#e7ebf0';
  ctx.fillRect(6, 0, 5, 64);
  ctx.fillRect(245, 0, 5, 64);

  const tex = new THREE.CanvasTexture(canvas);
  tex.wrapS = THREE.ClampToEdgeWrapping;
  tex.wrapT = THREE.RepeatWrapping;
  tex.repeat.set(1, Math.max(20, Math.floor(samples / 3)));
  tex.colorSpace = THREE.SRGBColorSpace;
  return tex;
}

function createPitAsphaltTexture(samples: number): THREE.CanvasTexture {
  const canvas = document.createElement('canvas');
  canvas.width = 128;
  canvas.height = 64;
  const ctx = canvas.getContext('2d')!;
  ctx.fillStyle = '#363b42';
  ctx.fillRect(0, 0, 128, 64);
  ctx.fillStyle = '#e6b800';
  ctx.fillRect(4, 0, 3, 64);
  ctx.fillRect(121, 0, 3, 64);

  const tex = new THREE.CanvasTexture(canvas);
  tex.wrapS = THREE.ClampToEdgeWrapping;
  tex.wrapT = THREE.RepeatWrapping;
  tex.repeat.set(1, Math.max(10, Math.floor(samples / 2)));
  tex.colorSpace = THREE.SRGBColorSpace;
  return tex;
}

function createKerbTexture(samples: number): THREE.CanvasTexture {
  const canvas = document.createElement('canvas');
  canvas.width = 16;
  canvas.height = 64;
  const ctx = canvas.getContext('2d')!;
  ctx.fillStyle = '#d62828';
  ctx.fillRect(0, 0, 16, 32);
  ctx.fillStyle = '#f1f3f5';
  ctx.fillRect(0, 32, 16, 32);

  const tex = new THREE.CanvasTexture(canvas);
  tex.wrapS = THREE.ClampToEdgeWrapping;
  tex.wrapT = THREE.RepeatWrapping;
  tex.repeat.set(1, Math.max(60, Math.floor(samples * 0.6)));
  tex.colorSpace = THREE.SRGBColorSpace;
  return tex;
}

function createBarrierTexture(samples: number): THREE.CanvasTexture {
  const canvas = document.createElement('canvas');
  canvas.width = 128;
  canvas.height = 32;
  const ctx = canvas.getContext('2d')!;
  ctx.fillStyle = '#adb5bd';
  ctx.fillRect(0, 0, 128, 32);
  ctx.fillStyle = '#d62828';
  ctx.fillRect(0, 8, 64, 16);
  ctx.fillStyle = '#f8f9fa';
  ctx.fillRect(64, 8, 64, 16);

  const tex = new THREE.CanvasTexture(canvas);
  tex.wrapS = THREE.RepeatWrapping;
  tex.wrapT = THREE.ClampToEdgeWrapping;
  tex.repeat.set(Math.max(40, Math.floor(samples * 0.4)), 1);
  tex.colorSpace = THREE.SRGBColorSpace;
  return tex;
}

function createCheckeredTexture(): THREE.CanvasTexture {
  const canvas = document.createElement('canvas');
  canvas.width = 256;
  canvas.height = 32;
  const ctx = canvas.getContext('2d')!;
  const size = 16;
  for (let y = 0; y < 2; y++) {
    for (let x = 0; x < 16; x++) {
      ctx.fillStyle = (x + y) % 2 === 0 ? '#ffffff' : '#15171a';
      ctx.fillRect(x * size, y * size, size, size);
    }
  }
  const tex = new THREE.CanvasTexture(canvas);
  tex.colorSpace = THREE.SRGBColorSpace;
  return tex;
}
