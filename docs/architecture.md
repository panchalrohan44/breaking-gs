# Breaking G's Architecture

## Overview

Breaking G's is a browser-first 3D Formula-inspired SIMCADE racing game structured as an npm workspaces monorepo (`apps/*`, `packages/*`). Rendering, physics, vehicle configuration, track/lap timing, input, cameras, and UI are separated into dedicated modules inside `apps/web/src/` and tuned for integrated GPUs (Intel Core i3 11th Gen, 8GB RAM, Intel UHD Graphics) with a 30 FPS baseline target on Low settings.

## Technology Stack

- **Language:** TypeScript (strict, Vanilla TypeScript)
- **Bundler & Dev Server:** Vite
- **3D Rendering:** Three.js (`three` + `@types/three`) on WebGL
- **Physics Engine:** Rapier3D (`@dimforge/rapier3d-compat`, `DynamicRayCastVehicleController`)
- **Planned Future Targets:** Tauri 2 (Windows desktop), Colyseus (multiplayer)

## Module Structure (`apps/web/src/`)

```text
apps/web/src/
├── main.ts                         # Application bootstrap, error boundary & HMR cleanup
├── style.css                       # Viewport, motorsport HUD, minimap & debug panel styles
├── game/
│   ├── core/
│   │   ├── types.ts                # VehicleState, controls, timing, graphics & HUD types
│   │   └── GameApp.ts              # Fixed 1/60s accumulator, interpolation & module wiring
│   ├── rendering/
│   │   ├── GraphicsSettings.ts     # Low (default), Medium, High presets & overrides
│   │   └── RendererManager.ts      # WebGLRenderer, DPR/scale, MSAA & shadow management
│   ├── scene/
│   │   └── EnvironmentBuilder.ts   # Sky dome, fog, ground plane & fitted sun shadow frustum
│   ├── tracks/
│   │   ├── TrackTypes.ts           # Modular closed-circuit definition interfaces
│   │   ├── TrackBuilder.ts         # Procedural closed track, kerbs, barriers, grid & pit lane
│   │   ├── TestCircuit.ts          # ~3.2 km Grand Prix greybox test circuit
│   │   └── LapTimer.ts             # Sector timing (S1–S3), deltas & 4-corner off-track check
│   ├── vehicles/
│   │   ├── VehicleConfig.ts        # Tunable chassis, suspension, engine, tyre & aero parameters
│   │   └── FormulaCar.ts           # Merged-chassis open-wheel car, wheels & afterburner FX
│   ├── cameras/
│   │   └── CameraRig.ts            # Car-locked Chase & Cockpit cameras with mode transition
│   ├── controls/
│   │   └── InputManager.ts         # Keyboard (W/S/A/D/E/Q/C/R) + Gamepad API polling
│   └── physics/
│       ├── PhysicsWorld.ts         # Rapier3D world, ground & static barrier trimesh colliders
│       └── VehiclePhysics.ts       # Raycast vehicle controller, gearbox, RPM, aero & grip
└── ui/
    └── RacingHud.ts                # Minimap, lap/sector HUD, telemetry, debug & graphics UI
```

## Phase 2 Simulation & Tuning Notes

- **Fixed-Timestep Loop:** `GameApp` runs physics at `1/60s` inside an accumulator (`MAX_FRAME_DT = 0.1s`) and interpolates `prevState` → `currState` for rendering and camera tracking.
- **SIMCADE Physics Foundation:** `VehiclePhysics` drives Rapier's `DynamicRayCastVehicleController` using parameters from `VehicleConfig.ts` (`780 kg` chassis, `330 km/h` aero-drag top speed, `mu = 1.7` traction limit, speed-sensitive steering, progressive understeer/oversteer grip balance, traction control, and Newtonian rolling resistance + $v^2$ downforce/drag).
- **Parameters Needing Further Live Playtest Tuning:**
  - `VehicleConfig.tyres` (`understeerGain: 0.22`, `oversteerGain: 0.08`, `tractionControlSlipThreshold: 0.14`) for corner-entry vs. exit balance across `TEST_CIRCUIT`.
  - `VehicleConfig.brakes.maxBrakeImpulse` (`340`) and `frontBias` (`0.58`) for Turn 1 and hairpin braking markers.
  - `VehicleConfig.aero.downforceCoeff` (`2.8`) vs. `dragCoeff` (`1.04`) for high-speed S-curve grip and straight-line top speed.
- **Known Limitations:**
  - Single-player local testing only (no AI opponents, multiplayer, or Web Audio synthesis yet).
  - Production bundle exceeds Vite's 500 kB chunk warning due to Three.js + Rapier WASM.
