import * as THREE from 'three';
import type {
  GraphicsPresetId,
  GraphicsSettings,
  HudTelemetry,
  ShadowQuality,
} from '../game/core/types';
import { GRAPHICS_PRESETS } from '../game/rendering/GraphicsSettings';

export interface HudCallbacks {
  onSettingsChange: (next: GraphicsSettings) => void;
  onToggleCamera: () => void;
  onResetVehicle: () => void;
}

interface MinimapTransform {
  minX: number;
  minZ: number;
  scale: number;
  offsetX: number;
  offsetY: number;
}

export class RacingHud {
  private root: HTMLDivElement;
  private speedEl: HTMLElement;
  private gearEl: HTMLElement;
  private rpmValueEl: HTMLElement;
  private rpmBarEl: HTMLElement;
  private lapEl: HTMLElement;
  private posEl: HTMLElement;
  private timerEl: HTMLElement;
  private lastLapEl: HTMLElement;
  private lastDeltaEl: HTMLElement;
  private bestLapEl: HTMLElement;
  private sectorEls: [HTMLElement, HTMLElement, HTMLElement];
  private sectorDeltaEls: [HTMLElement, HTMLElement, HTMLElement];
  private alertEl: HTMLElement;
  private cameraEl: HTMLElement;
  private fpsEl: HTMLElement;
  private settingsPanelEl: HTMLElement;
  private debugPanelEl: HTMLElement;
  private debugFields: Record<string, HTMLElement>;
  private presetSelectEl: HTMLSelectElement;
  private scaleInputEl: HTMLInputElement;
  private scaleValueEl: HTMLElement;
  private shadowSelectEl: HTMLSelectElement;
  private minimapCanvas: HTMLCanvasElement;
  private minimapCtx: CanvasRenderingContext2D;
  private minimapTrackImage: ImageData | null = null;
  private minimapTransform: MinimapTransform | null = null;
  private callbacks: HudCallbacks;
  private currentSettings: GraphicsSettings;

  constructor(
    parent: HTMLElement,
    initialSettings: GraphicsSettings,
    centerline: THREE.CatmullRomCurve3,
    startLineT: number,
    callbacks: HudCallbacks,
  ) {
    this.callbacks = callbacks;
    this.currentSettings = { ...initialSettings };

    this.root = document.createElement('div');
    this.root.className = 'apex-hud';
    this.root.innerHTML = `
      <div class="hud-top">
        <div class="hud-card hud-minimap-card">
          <canvas class="hud-minimap" width="164" height="132" data-field="minimap"></canvas>
        </div>

        <div class="hud-alert" data-field="alert" hidden>
          OFF TRACK — LAP INVALIDATED
        </div>

        <div class="hud-top-right">
          <div class="hud-card hud-race-meta">
            <div class="hud-metric">
              <span class="hud-label">POS</span>
              <span class="hud-value" data-field="pos">-- / --</span>
            </div>
            <div class="hud-metric">
              <span class="hud-label">LAP</span>
              <span class="hud-value" data-field="lap">1</span>
            </div>
            <div class="hud-metric">
              <span class="hud-label">CURRENT</span>
              <span class="hud-value hud-mono" data-field="time">00:00.000</span>
            </div>
            <div class="hud-metric">
              <span class="hud-label">LAST</span>
              <span class="hud-value hud-mono" data-field="last-lap">--:--.---</span>
              <span class="hud-delta" data-field="last-delta"></span>
            </div>
            <div class="hud-metric">
              <span class="hud-label">BEST</span>
              <span class="hud-value hud-mono hud-best" data-field="best-lap">--:--.---</span>
            </div>
          </div>

          <div class="hud-card hud-sectors">
            <div class="sector-cell">
              <span class="hud-label">S1</span>
              <span class="hud-mono sector-time" data-field="s1">--.---</span>
              <span class="hud-delta" data-field="s1-delta"></span>
            </div>
            <div class="sector-cell">
              <span class="hud-label">S2</span>
              <span class="hud-mono sector-time" data-field="s2">--.---</span>
              <span class="hud-delta" data-field="s2-delta"></span>
            </div>
            <div class="sector-cell">
              <span class="hud-label">S3</span>
              <span class="hud-mono sector-time" data-field="s3">--.---</span>
              <span class="hud-delta" data-field="s3-delta"></span>
            </div>
          </div>

          <div class="hud-top-actions">
            <button type="button" class="hud-btn" data-action="reset">
              RESET <kbd>R</kbd>
            </button>
            <button type="button" class="hud-btn" data-action="camera">
              CAM: <span data-field="camera">CHASE</span> <kbd>C</kbd>
            </button>
          </div>
        </div>
      </div>

      <div class="hud-bottom">
        <div class="hud-card hud-debug-panel" data-panel="debug">
          <div class="debug-title">PHYSICS DEBUG <span data-dbg="tc" class="dbg-tc">TC READY</span></div>
          <div class="debug-grid">
            <span>Speed</span><span data-dbg="speed">0.0 km/h</span>
            <span>RPM / Gear</span><span data-dbg="rpm-gear">3200 / N</span>
            <span>Throttle</span><span data-dbg="throttle">0%</span>
            <span>Brake</span><span data-dbg="brake">0%</span>
            <span>Steer</span><span data-dbg="steer">0.0°</span>
            <span>Slip (FL/FR/RL/RR)</span><span data-dbg="slip">0.00 0.00 0.00 0.00</span>
            <span>Susp mm (FL/FR/RL/RR)</span><span data-dbg="susp">0 0 0 0</span>
          </div>
          <div class="debug-hint">W/S Throttle/Brake · A/D Steer · E/Q Upshift/Downshift · C Cam · R Reset</div>
        </div>

        <div class="hud-bottom-right">
          <div class="hud-card hud-telemetry">
            <div class="hud-gear-block">
              <span class="hud-label">GEAR</span>
              <span class="hud-gear" data-field="gear">N</span>
            </div>
            <div class="hud-speed-block">
              <div class="hud-speed-row">
                <span class="hud-speed" data-field="speed">0</span>
                <span class="hud-unit">KM/H</span>
              </div>
              <div class="hud-rpm-row">
                <span class="hud-label">RPM</span>
                <span class="hud-rpm-val" data-field="rpm">3200</span>
              </div>
              <div class="hud-rpm-track">
                <div class="hud-rpm-fill" data-field="rpm-bar"></div>
              </div>
            </div>
          </div>

          <div class="hud-bottom-actions">
            <div class="hud-settings-panel" data-panel="settings" hidden>
              <div class="settings-row">
                <label for="gfx-preset">Preset</label>
                <select id="gfx-preset" data-control="preset">
                  <option value="low">Low (Default)</option>
                  <option value="medium">Medium</option>
                  <option value="high">High</option>
                </select>
              </div>
              <div class="settings-row">
                <label for="gfx-scale">Render Scale (<span data-field="scale-val">85%</span>)</label>
                <input id="gfx-scale" data-control="scale" type="range" min="0.6" max="1.25" step="0.05" />
              </div>
              <div class="settings-row">
                <label for="gfx-shadow">Shadow Quality</label>
                <select id="gfx-shadow" data-control="shadow">
                  <option value="off">Off</option>
                  <option value="low">Low (512px)</option>
                  <option value="medium">Medium (1024px)</option>
                  <option value="high">High (2048px)</option>
                </select>
              </div>
            </div>
            <button type="button" class="hud-btn" data-action="toggle-debug">
              DEBUG
            </button>
            <button type="button" class="hud-btn" data-action="toggle-settings">
              GRAPHICS <span class="hud-fps" data-field="fps">-- FPS</span>
            </button>
          </div>
        </div>
      </div>
    `;

    parent.appendChild(this.root);

    this.speedEl = this.q('[data-field="speed"]');
    this.gearEl = this.q('[data-field="gear"]');
    this.rpmValueEl = this.q('[data-field="rpm"]');
    this.rpmBarEl = this.q('[data-field="rpm-bar"]');
    this.lapEl = this.q('[data-field="lap"]');
    this.posEl = this.q('[data-field="pos"]');
    this.timerEl = this.q('[data-field="time"]');
    this.lastLapEl = this.q('[data-field="last-lap"]');
    this.lastDeltaEl = this.q('[data-field="last-delta"]');
    this.bestLapEl = this.q('[data-field="best-lap"]');
    this.sectorEls = [
      this.q('[data-field="s1"]'),
      this.q('[data-field="s2"]'),
      this.q('[data-field="s3"]'),
    ];
    this.sectorDeltaEls = [
      this.q('[data-field="s1-delta"]'),
      this.q('[data-field="s2-delta"]'),
      this.q('[data-field="s3-delta"]'),
    ];
    this.alertEl = this.q('[data-field="alert"]');
    this.cameraEl = this.q('[data-field="camera"]');
    this.fpsEl = this.q('[data-field="fps"]');
    this.settingsPanelEl = this.q('[data-panel="settings"]');
    this.debugPanelEl = this.q('[data-panel="debug"]');
    this.presetSelectEl = this.q<HTMLSelectElement>('[data-control="preset"]');
    this.scaleInputEl = this.q<HTMLInputElement>('[data-control="scale"]');
    this.scaleValueEl = this.q('[data-field="scale-val"]');
    this.shadowSelectEl = this.q<HTMLSelectElement>('[data-control="shadow"]');
    this.minimapCanvas = this.q<HTMLCanvasElement>('[data-field="minimap"]');
    this.minimapCtx = this.minimapCanvas.getContext('2d')!;

    this.bakeMinimapTrack(centerline, startLineT);

    this.debugFields = {
      tc: this.q('[data-dbg="tc"]'),
      speed: this.q('[data-dbg="speed"]'),
      rpmGear: this.q('[data-dbg="rpm-gear"]'),
      throttle: this.q('[data-dbg="throttle"]'),
      brake: this.q('[data-dbg="brake"]'),
      steer: this.q('[data-dbg="steer"]'),
      slip: this.q('[data-dbg="slip"]'),
      susp: this.q('[data-dbg="susp"]'),
    };

    this.syncControls();

    this.q('[data-action="camera"]').addEventListener('click', () => {
      this.callbacks.onToggleCamera();
    });

    this.q('[data-action="reset"]').addEventListener('click', () => {
      this.callbacks.onResetVehicle();
    });

    this.q('[data-action="toggle-debug"]').addEventListener('click', () => {
      this.debugPanelEl.hidden = !this.debugPanelEl.hidden;
    });

    this.q('[data-action="toggle-settings"]').addEventListener('click', () => {
      this.settingsPanelEl.hidden = !this.settingsPanelEl.hidden;
    });

    this.presetSelectEl.addEventListener('change', () => {
      const preset = this.presetSelectEl.value as GraphicsPresetId;
      this.currentSettings = { ...GRAPHICS_PRESETS[preset] };
      this.syncControls();
      this.callbacks.onSettingsChange({ ...this.currentSettings });
    });

    this.scaleInputEl.addEventListener('input', () => {
      this.currentSettings.resolutionScale = Number(this.scaleInputEl.value);
      this.scaleValueEl.textContent = `${Math.round(this.currentSettings.resolutionScale * 100)}%`;
      this.callbacks.onSettingsChange({ ...this.currentSettings });
    });

    this.shadowSelectEl.addEventListener('change', () => {
      this.currentSettings.shadowQuality = this.shadowSelectEl.value as ShadowQuality;
      this.callbacks.onSettingsChange({ ...this.currentSettings });
    });
  }

  update(t: HudTelemetry): void {
    this.speedEl.textContent = `${Math.round(t.speedKmh)}`;
    this.gearEl.textContent = t.gear;
    this.rpmValueEl.textContent = t.rpm === null ? '----' : `${Math.round(t.rpm)}`;
    this.rpmBarEl.style.width = t.rpm === null ? '0%' : `${Math.min(100, (t.rpm / 13500) * 100)}%`;

    const lt = t.lapTiming;
    this.lapEl.textContent = `${lt.lap}`;
    this.posEl.textContent =
      t.position === null || t.totalCars === null ? '-- / --' : `${t.position} / ${t.totalCars}`;

    this.timerEl.textContent = lt.lapStarted ? formatLapTime(lt.currentLapTimeMs) : '00:00.000';
    this.timerEl.classList.toggle('hud-invalid', lt.currentLapInvalid);

    if (lt.lastLap) {
      this.lastLapEl.textContent = formatLapTime(lt.lastLap.timeMs);
      this.lastLapEl.classList.toggle('hud-invalid', lt.lastLap.invalid);
      renderDelta(this.lastDeltaEl, lt.lastLap.deltaMs, lt.lastLap.invalid);
    } else {
      this.lastLapEl.textContent = '--:--.---';
      this.lastLapEl.classList.remove('hud-invalid');
      this.lastDeltaEl.textContent = '';
    }

    this.bestLapEl.textContent =
      lt.bestLapTimeMs !== null ? formatLapTime(lt.bestLapTimeMs) : '--:--.---';

    for (let i = 0; i < 3; i++) {
      const s = lt.sectors[i];
      this.sectorEls[i].textContent = s.timeMs !== null ? formatSectorTime(s.timeMs) : '--.---';
      renderDelta(this.sectorDeltaEls[i], s.deltaMs, false);
    }

    this.alertEl.hidden = !lt.offTrackNoticeActive;

    this.cameraEl.textContent = t.cameraMode === 'chase' ? 'CHASE' : 'COCKPIT';
    this.fpsEl.textContent = `${t.fps} FPS`;

    this.drawMinimapCar(t.carPosition.x, t.carPosition.z, lt.isOffTrack);

    if (!this.debugPanelEl.hidden) {
      const d = t.debug;
      this.debugFields.tc.textContent = d.tcActive ? 'TC ACTIVE' : 'TC READY';
      this.debugFields.tc.classList.toggle('active', d.tcActive);
      this.debugFields.speed.textContent = `${d.speedKmh.toFixed(1)} km/h`;
      this.debugFields.rpmGear.textContent = `${Math.round(d.rpm)} / ${d.gear}`;
      this.debugFields.throttle.textContent = `${Math.round(d.throttle * 100)}%`;
      this.debugFields.brake.textContent = `${Math.round(d.brake * 100)}%`;
      this.debugFields.steer.textContent = `${d.steerAngleDeg.toFixed(1)}°`;
      this.debugFields.slip.textContent = d.wheelSlip.map((s) => s.toFixed(2)).join(' ');
      this.debugFields.susp.textContent = d.suspensionCompressionMm
        .map((m) => Math.round(m))
        .join(' ');
    }
  }

  dispose(): void {
    this.root.remove();
  }

  private bakeMinimapTrack(centerline: THREE.CatmullRomCurve3, startLineT: number): void {
    const w = this.minimapCanvas.width;
    const h = this.minimapCanvas.height;
    const pad = 14;

    const pts: THREE.Vector3[] = [];
    let minX = Infinity;
    let maxX = -Infinity;
    let minZ = Infinity;
    let maxZ = -Infinity;

    const count = 160;
    for (let i = 0; i < count; i++) {
      const p = centerline.getPointAt(i / count);
      pts.push(p);
      if (p.x < minX) minX = p.x;
      if (p.x > maxX) maxX = p.x;
      if (p.z < minZ) minZ = p.z;
      if (p.z > maxZ) maxZ = p.z;
    }

    const spanX = Math.max(1, maxX - minX);
    const spanZ = Math.max(1, maxZ - minZ);
    const scale = Math.min((w - pad * 2) / spanX, (h - pad * 2) / spanZ);
    const offsetX = (w - spanX * scale) * 0.5;
    const offsetY = (h - spanZ * scale) * 0.5;

    this.minimapTransform = { minX, minZ, scale, offsetX, offsetY };

    const ctx = this.minimapCtx;
    ctx.clearRect(0, 0, w, h);

    ctx.beginPath();
    for (let i = 0; i < pts.length; i++) {
      const mx = offsetX + (pts[i].x - minX) * scale;
      const my = offsetY + (pts[i].z - minZ) * scale;
      if (i === 0) ctx.moveTo(mx, my);
      else ctx.lineTo(mx, my);
    }
    ctx.closePath();

    ctx.lineJoin = 'round';
    ctx.lineCap = 'round';
    ctx.strokeStyle = 'rgba(255, 255, 255, 0.22)';
    ctx.lineWidth = 7;
    ctx.stroke();

    ctx.strokeStyle = '#cfd6e0';
    ctx.lineWidth = 3;
    ctx.stroke();

    // Start/finish marker
    const sf = centerline.getPointAt(startLineT);
    const sx = offsetX + (sf.x - minX) * scale;
    const sy = offsetY + (sf.z - minZ) * scale;
    ctx.fillStyle = '#ffffff';
    ctx.fillRect(sx - 3, sy - 3, 6, 6);

    this.minimapTrackImage = ctx.getImageData(0, 0, w, h);
  }

  private drawMinimapCar(x: number, z: number, offTrack: boolean): void {
    if (!this.minimapTrackImage || !this.minimapTransform) return;
    const { minX, minZ, scale, offsetX, offsetY } = this.minimapTransform;
    const ctx = this.minimapCtx;
    ctx.putImageData(this.minimapTrackImage, 0, 0);

    const cx = offsetX + (x - minX) * scale;
    const cy = offsetY + (z - minZ) * scale;

    ctx.beginPath();
    ctx.arc(cx, cy, 4.5, 0, Math.PI * 2);
    ctx.fillStyle = offTrack ? '#ff3b30' : '#e10600';
    ctx.fill();
    ctx.lineWidth = 1.5;
    ctx.strokeStyle = '#ffffff';
    ctx.stroke();
  }

  private syncControls(): void {
    this.presetSelectEl.value = this.currentSettings.preset;
    this.scaleInputEl.value = String(this.currentSettings.resolutionScale);
    this.scaleValueEl.textContent = `${Math.round(this.currentSettings.resolutionScale * 100)}%`;
    this.shadowSelectEl.value = this.currentSettings.shadowQuality;
  }

  private q<T extends HTMLElement = HTMLElement>(selector: string): T {
    const el = this.root.querySelector<T>(selector);
    if (!el) throw new Error(`Missing HUD element: ${selector}`);
    return el;
  }
}

function renderDelta(el: HTMLElement, deltaMs: number | null, invalid: boolean): void {
  el.classList.remove('delta-faster', 'delta-slower', 'hud-invalid');
  if (invalid) {
    el.textContent = 'INVALID';
    el.classList.add('hud-invalid');
    return;
  }
  if (deltaMs === null) {
    el.textContent = '';
    return;
  }
  const sec = deltaMs / 1000;
  el.textContent = `${sec >= 0 ? '+' : ''}${sec.toFixed(3)}s`;
  el.classList.add(sec <= 0 ? 'delta-faster' : 'delta-slower');
}

function formatLapTime(ms: number): string {
  const totalMs = Math.max(0, Math.floor(ms));
  const minutes = Math.floor(totalMs / 60000);
  const seconds = Math.floor((totalMs % 60000) / 1000);
  const millis = totalMs % 1000;
  return `${String(minutes).padStart(2, '0')}:${String(seconds).padStart(2, '0')}.${String(millis).padStart(3, '0')}`;
}

function formatSectorTime(ms: number): string {
  return (Math.max(0, ms) / 1000).toFixed(3);
}
