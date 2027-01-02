import type { WheelInput } from './handWheel';
import type { VehicleInput } from '../simulation/vehiclePhysics';

export interface EdgeCommands {
  pausePressed: boolean;
  cameraPressed: boolean;
  startConfirmPressed: boolean;
}

export class UnifiedInputManager {
  private keysDown = new Set<string>();
  private touchState = {
    left: false,
    right: false,
    throttle: false,
    brake: false,
    nitro: false,
    drift: false,
  };

  private recoverQueued = false;
  private pauseQueued = false;
  private cameraQueued = false;
  private startConfirmQueued = false;
  private prevPadButtons: boolean[] = [];

  private readonly onKeyDown = (e: KeyboardEvent) => {
    const code = e.code;
    if (
      code === 'Space' ||
      code === 'ArrowUp' ||
      code === 'ArrowDown' ||
      code === 'ArrowLeft' ||
      code === 'ArrowRight'
    ) {
      // Prevent page scrolling in iframe
      if (document.activeElement === document.body || document.body.dataset.state === 'playing') {
        e.preventDefault();
      }
    }

    const wasDown = this.keysDown.has(code);
    this.keysDown.add(code);

    if (!wasDown) {
      if (code === 'Escape' || code === 'KeyP') {
        this.pauseQueued = true;
      }
      if (code === 'KeyC') {
        this.cameraQueued = true;
      }
      if (code === 'KeyR') {
        this.recoverQueued = true;
      }
      if (
        (code === 'Enter' || code === 'Space') &&
        !(document.activeElement instanceof HTMLButtonElement)
      ) {
        this.startConfirmQueued = true;
      }
    }
  };

  private readonly onKeyUp = (e: KeyboardEvent) => {
    this.keysDown.delete(e.code);
  };

  private readonly onBlurOrHide = () => {
    this.clearHeldInputs();
  };

  mount(): void {
    window.addEventListener('keydown', this.onKeyDown);
    window.addEventListener('keyup', this.onKeyUp);
    window.addEventListener('blur', this.onBlurOrHide);
    document.addEventListener('visibilitychange', this.onBlurOrHide);
  }

  unmount(): void {
    window.removeEventListener('keydown', this.onKeyDown);
    window.removeEventListener('keyup', this.onKeyUp);
    window.removeEventListener('blur', this.onBlurOrHide);
    document.removeEventListener('visibilitychange', this.onBlurOrHide);
  }

  clearHeldInputs(): void {
    this.keysDown.clear();
    this.touchState = {
      left: false,
      right: false,
      throttle: false,
      brake: false,
      nitro: false,
      drift: false,
    };
    this.recoverQueued = false;
  }

  setTouchControl(
    control: 'left' | 'right' | 'throttle' | 'brake' | 'nitro' | 'drift',
    pressed: boolean
  ): void {
    this.touchState[control] = pressed;
  }

  triggerRecover(): void {
    this.recoverQueued = true;
  }

  consumeEdges(): EdgeCommands {
    this.pollGamepadEdges();
    const edges: EdgeCommands = {
      pausePressed: this.pauseQueued,
      cameraPressed: this.cameraQueued,
      startConfirmPressed: this.startConfirmQueued,
    };
    this.pauseQueued = false;
    this.cameraQueued = false;
    this.startConfirmQueued = false;
    return edges;
  }

  private pollGamepadEdges(): void {
    if (typeof navigator === 'undefined' || !navigator.getGamepads) return;
    const pad = navigator.getGamepads()[0];
    if (!pad) return;

    const bStart = Boolean(pad.buttons[9]?.pressed);
    const bY = Boolean(pad.buttons[3]?.pressed);
    const bSelect = Boolean(pad.buttons[8]?.pressed);
    const bA = Boolean(pad.buttons[0]?.pressed);

    if (bStart && !this.prevPadButtons[9]) this.pauseQueued = true;
    if (bY && !this.prevPadButtons[3]) this.cameraQueued = true;
    if (bSelect && !this.prevPadButtons[8]) this.recoverQueued = true;
    if (bA && !this.prevPadButtons[0]) this.startConfirmQueued = true;

    this.prevPadButtons[9] = bStart;
    this.prevPadButtons[3] = bY;
    this.prevPadButtons[8] = bSelect;
    this.prevPadButtons[0] = bA;
  }

  sampleVehicleInput(wheel?: WheelInput, speedKmh = 0): VehicleInput {
    const accelKey =
      this.keysDown.has('KeyW') || this.keysDown.has('ArrowUp') || this.touchState.throttle;
    const brakeKey =
      this.keysDown.has('KeyS') || this.keysDown.has('ArrowDown') || this.touchState.brake;
    const leftKey =
      this.keysDown.has('KeyA') || this.keysDown.has('ArrowLeft') || this.touchState.left;
    const rightKey =
      this.keysDown.has('KeyD') || this.keysDown.has('ArrowRight') || this.touchState.right;
    const nitroKey = this.keysDown.has('Space') || this.touchState.nitro;
    const driftKey =
      this.keysDown.has('ShiftLeft') || this.keysDown.has('ShiftRight') || this.touchState.drift;

    let throttle = accelKey ? 1 : 0;
    let brake = brakeKey ? 1 : 0;
    let steer = (rightKey ? 1 : 0) - (leftKey ? 1 : 0);
    let nitro = nitroKey;
    let drift = driftKey;

    if (typeof navigator !== 'undefined' && navigator.getGamepads) {
      const pad = navigator.getGamepads()[0];
      if (pad) {
        const rt = pad.buttons[7]?.value ?? 0;
        const lt = pad.buttons[6]?.value ?? 0;
        const stickX = pad.axes[0] ?? 0;
        if (rt > 0.08) throttle = Math.max(throttle, rt);
        if (lt > 0.08) brake = Math.max(brake, lt);
        if (Math.abs(stickX) > 0.14) steer = stickX;
        if (pad.buttons[0]?.pressed) nitro = true;
        if (pad.buttons[1]?.pressed || pad.buttons[5]?.pressed) drift = true;
      }
    }

    if (wheel) {
      // A manual input always owns its axis. Gesture braking cannot select reverse.
      if (!leftKey && !rightKey && !steer) steer = wheel.steer;
      if (!throttle && !brake) {
        throttle = wheel.throttle;
        brake = speedKmh > 5 ? wheel.brake : 0;
      }
    }
    const recover = this.recoverQueued;
    this.recoverQueued = false;

    return {
      throttle,
      brake,
      steer,
      nitro,
      drift,
      recover,
    };
  }
}
