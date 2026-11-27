import type { VehicleControls } from '../core/types';

export interface InputCallbacks {
  onToggleCamera: () => void;
  onResetVehicle: () => void;
}

export interface GamepadButtonMap {
  upshift: number;
  downshift: number;
  camera: number;
  reset: number;
}

const DEFAULT_GAMEPAD_MAP: GamepadButtonMap = {
  upshift: 5, // RB
  downshift: 4, // LB
  camera: 3, // Y / Triangle
  reset: 2, // X / Square
};

export class InputManager {
  private callbacks: InputCallbacks;
  private gamepadMap: GamepadButtonMap;
  private keysDown = new Set<string>();
  private pendingUpshift = false;
  private pendingDownshift = false;
  private activeGamepadIndex: number | null = null;
  private prevGamepadButtons = new Map<number, boolean>();

  private handleKeyDown: (e: KeyboardEvent) => void;
  private handleKeyUp: (e: KeyboardEvent) => void;
  private handleBlur: () => void;
  private handleGamepadConnected: (e: GamepadEvent) => void;
  private handleGamepadDisconnected: (e: GamepadEvent) => void;

  constructor(callbacks: InputCallbacks, gamepadMap: GamepadButtonMap = DEFAULT_GAMEPAD_MAP) {
    this.callbacks = callbacks;
    this.gamepadMap = { ...gamepadMap };

    this.handleKeyDown = (e: KeyboardEvent) => {
      const target = e.target as HTMLElement | null;
      if (
        target &&
        (target.tagName === 'INPUT' ||
          target.tagName === 'SELECT' ||
          target.tagName === 'TEXTAREA' ||
          target.isContentEditable)
      ) {
        return;
      }

      this.keysDown.add(e.code);
      if (e.repeat) return;

      if (e.code === 'KeyC') {
        this.callbacks.onToggleCamera();
      } else if (e.code === 'KeyR') {
        this.callbacks.onResetVehicle();
      } else if (e.code === 'KeyE') {
        this.pendingUpshift = true;
      } else if (e.code === 'KeyQ') {
        this.pendingDownshift = true;
      }
    };

    this.handleKeyUp = (e: KeyboardEvent) => {
      this.keysDown.delete(e.code);
    };

    this.handleBlur = () => {
      this.keysDown.clear();
    };

    this.handleGamepadConnected = (e: GamepadEvent) => {
      if (this.activeGamepadIndex === null) {
        this.activeGamepadIndex = e.gamepad.index;
      }
    };

    this.handleGamepadDisconnected = (e: GamepadEvent) => {
      if (this.activeGamepadIndex === e.gamepad.index) {
        this.activeGamepadIndex = null;
        this.prevGamepadButtons.clear();
      }
    };

    window.addEventListener('keydown', this.handleKeyDown);
    window.addEventListener('keyup', this.handleKeyUp);
    window.addEventListener('blur', this.handleBlur);
    window.addEventListener('gamepadconnected', this.handleGamepadConnected);
    window.addEventListener('gamepaddisconnected', this.handleGamepadDisconnected);
  }

  sampleControls(): VehicleControls {
    let throttle = this.keysDown.has('KeyW') ? 1 : 0;
    let brake = this.keysDown.has('KeyS') ? 1 : 0;
    let steer =
      (this.keysDown.has('KeyD') ? 1 : 0) - (this.keysDown.has('KeyA') ? 1 : 0);

    let upshift = this.pendingUpshift;
    let downshift = this.pendingDownshift;
    this.pendingUpshift = false;
    this.pendingDownshift = false;

    const pad = this.getActiveGamepad();
    if (pad) {
      const rawAxis = pad.axes[0] ?? 0;
      const padSteer = applyDeadzone(rawAxis, 0.12);
      const padThrottle = applyDeadzone(pad.buttons[7]?.value ?? 0, 0.08);
      const padBrake = applyDeadzone(pad.buttons[6]?.value ?? 0, 0.08);

      if (Math.abs(padSteer) > Math.abs(steer)) steer = padSteer;
      if (padThrottle > throttle) throttle = padThrottle;
      if (padBrake > brake) brake = padBrake;

      if (this.wasButtonJustPressed(pad, this.gamepadMap.upshift)) upshift = true;
      if (this.wasButtonJustPressed(pad, this.gamepadMap.downshift)) downshift = true;
      if (this.wasButtonJustPressed(pad, this.gamepadMap.camera)) {
        this.callbacks.onToggleCamera();
      }
      if (this.wasButtonJustPressed(pad, this.gamepadMap.reset)) {
        this.callbacks.onResetVehicle();
      }
    }

    return { throttle, brake, steer, upshift, downshift };
  }

  dispose(): void {
    window.removeEventListener('keydown', this.handleKeyDown);
    window.removeEventListener('keyup', this.handleKeyUp);
    window.removeEventListener('blur', this.handleBlur);
    window.removeEventListener('gamepadconnected', this.handleGamepadConnected);
    window.removeEventListener('gamepaddisconnected', this.handleGamepadDisconnected);
  }

  private getActiveGamepad(): Gamepad | null {
    if (!navigator.getGamepads) return null;
    const pads = navigator.getGamepads();
    if (this.activeGamepadIndex !== null) {
      const pad = pads[this.activeGamepadIndex];
      if (pad && pad.connected) return pad;
      this.activeGamepadIndex = null;
      this.prevGamepadButtons.clear();
    }
    for (const pad of pads) {
      if (pad && pad.connected) {
        this.activeGamepadIndex = pad.index;
        return pad;
      }
    }
    return null;
  }

  private wasButtonJustPressed(pad: Gamepad, index: number): boolean {
    const pressed = Boolean(pad.buttons[index]?.pressed);
    const prev = this.prevGamepadButtons.get(index) ?? false;
    this.prevGamepadButtons.set(index, pressed);
    return pressed && !prev;
  }
}

function applyDeadzone(value: number, deadzone: number): number {
  const abs = Math.abs(value);
  if (abs <= deadzone) return 0;
  return Math.sign(value) * ((abs - deadzone) / (1 - deadzone));
}
