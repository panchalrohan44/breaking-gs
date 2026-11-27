import type { GraphicsPresetId, GraphicsSettings, ShadowQuality } from '../core/types';

export const GRAPHICS_PRESETS: Record<GraphicsPresetId, GraphicsSettings> = {
  low: {
    preset: 'low',
    maxDpr: 1.25,
    resolutionScale: 0.85,
    shadowQuality: 'low',
  },
  medium: {
    preset: 'medium',
    maxDpr: 1.5,
    resolutionScale: 1.0,
    shadowQuality: 'medium',
  },
  high: {
    preset: 'high',
    maxDpr: 2.0,
    resolutionScale: 1.0,
    shadowQuality: 'high',
  },
};

export const SHADOW_MAP_SIZES: Record<ShadowQuality, number> = {
  off: 0,
  low: 512,
  medium: 1024,
  high: 2048,
};

export function createDefaultGraphicsSettings(): GraphicsSettings {
  return { ...GRAPHICS_PRESETS.low };
}
