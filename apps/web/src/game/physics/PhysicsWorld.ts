import RAPIER from '@dimforge/rapier3d-compat';
import type * as THREE from 'three';

export class PhysicsWorld {
  readonly world: RAPIER.World;

  private constructor(timestep: number) {
    this.world = new RAPIER.World({ x: 0, y: -9.81, z: 0 });
    this.world.timestep = timestep;

    // Ground plane collider (top surface at y = 0)
    const groundBody = this.world.createRigidBody(RAPIER.RigidBodyDesc.fixed());
    const groundCol = RAPIER.ColliderDesc.cuboid(1800, 0.5, 1800)
      .setTranslation(0, -0.5, 0)
      .setFriction(1.0)
      .setRestitution(0.0);
    this.world.createCollider(groundCol, groundBody);
  }

  static async create(timestep = 1 / 60): Promise<PhysicsWorld> {
    await RAPIER.init();
    return new PhysicsWorld(timestep);
  }

  addStaticMeshColliders(meshes: readonly THREE.Mesh[]): void {
    const staticBody = this.world.createRigidBody(RAPIER.RigidBodyDesc.fixed());

    for (const mesh of meshes) {
      const geo = mesh.geometry;
      const posAttr = geo.getAttribute('position');
      const indexAttr = geo.getIndex();
      if (!posAttr || !indexAttr) continue;

      const vertices = new Float32Array(posAttr.array);
      const indices = new Uint32Array(indexAttr.array);
      const colliderDesc = RAPIER.ColliderDesc.trimesh(vertices, indices)
        .setFriction(0.95)
        .setRestitution(0.15);
      this.world.createCollider(colliderDesc, staticBody);
    }
  }

  step(): void {
    this.world.step();
  }

  free(): void {
    this.world.free();
  }
}
