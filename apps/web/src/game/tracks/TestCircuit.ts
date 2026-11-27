import type { TrackDefinition } from './TrackTypes';

/**
 * Procedural greybox Grand Prix test circuit (original layout, not a real-world track).
 * Scaled (~3.2 km) for 330 km/h Formula-inspired SIMCADE speeds:
 * - Long ~750 m main straight along X = 0 (-Z direction)
 * - Fast sweeping Turn 1 right-hander
 * - Flowing high-speed S-curves
 * - Medium-speed back-section sweeper
 * - Wide hairpin with proper heavy-braking zone
 * - Sweeping final corner onto the main straight
 * - Parallel pit lane on the right side of the main straight
 */
export const TEST_CIRCUIT: TrackDefinition = {
  id: 'apex-test-circuit',
  name: "Breaking G's Test Circuit (Greybox)",
  width: 16,
  samples: 520,
  startLineT: 0.07,
  gridSlots: 8,
  controlPoints: [
    [0, 0, 320],       // Main straight entry
    [0, 0, 0],         // Main straight mid
    [0, 0, -400],      // End of long straight -> heavy braking zone
    [110, 0, -540],    // Turn 1 fast right-hander
    [300, 0, -490],    // S-curve entry
    [410, 0, -310],    // S-curve apex
    [570, 0, -210],    // S-curve exit
    [660, 0, 40],      // Fast back sweeper
    [540, 0, 260],     // Hairpin braking zone
    [620, 0, 460],     // Hairpin entry
    [515, 0, 540],     // Hairpin apex
    [390, 0, 430],     // Hairpin exit
    [240, 0, 480],     // Final corner complex
    [75, 0, 475],      // Exit onto main straight
  ],
  pitLanePoints: [
    [14, 0, 260],
    [26, 0, 150],
    [26, 0, 0],
    [26, 0, -150],
    [14, 0, -280],
  ],
  pitLaneWidth: 7.5,
};
