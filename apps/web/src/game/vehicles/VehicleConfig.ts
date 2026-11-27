export interface WheelConfig {
  id: 'FL' | 'FR' | 'RL' | 'RR';
  isFront: boolean;
  isDriven: boolean;
  connectionPoint: { x: number; y: number; z: number };
  radius: number;
  suspensionRestLength: number;
  maxSuspensionTravel: number;
  suspensionStiffness: number;
  suspensionCompression: number;
  suspensionRelaxation: number;
  maxSuspensionForce: number;
  frictionSlip: number;
  sideFrictionStiffness: number;
}

export interface VehicleConfig {
  chassisMassKg: number;
  chassisHalfExtents: { x: number; y: number; z: number };
  chassisColliderOffsetY: number;
  linearDamping: number;
  angularDamping: number;

  steering: {
    maxAngleRad: number;
    minAngleAtHighSpeedRad: number;
    speedFadeEndKmh: number;
    steerRate: number;
    returnRate: number;
  };

  engine: {
    idleRpm: number;
    redlineRpm: number;
    maxPowerWatts: number;
    topSpeedKmh: number;
    maxTorqueNm: number;
    finalDrive: number;
    drivetrainEfficiency: number;
    reverseRatio: number;
    gearRatios: readonly number[];
    /** [rpm, torqueMultiplier] pairs */
    torqueCurve: readonly (readonly [number, number])[];
  };

  brakes: {
    maxBrakingForceN: number;
    maxBrakeImpulse: number;
    brakeRampRate: number;
    frontBias: number;
    engineBraking: number;
  };

  tyres: {
    frictionCoeff: number;
    baseSideStiffnessFront: number;
    baseSideStiffnessRear: number;
    understeerGain: number;
    oversteerGain: number;
    tractionControlSlipThreshold: number;
    tractionControlMaxCut: number;
  };

  aero: {
    airDensity: number;
    frontalAreaM2: number;
    dragCoeff: number;
    downforceCoeff: number;
  };

  wheels: readonly WheelConfig[];
}

export const FORMULA_CAR_CONFIG: VehicleConfig = {
  // Adapted from BrandonT310442/F1-Car-Simulation: 780 kg F1 chassis, 330 km/h top speed, mu = 1.7, 20,000 N braking
  chassisMassKg: 780,
  chassisHalfExtents: { x: 0.72, y: 0.24, z: 2.05 },
  chassisColliderOffsetY: 0.42,
  linearDamping: 0.005,
  angularDamping: 0.14,

  steering: {
    maxAngleRad: 0.48,
    minAngleAtHighSpeedRad: 0.18,
    speedFadeEndKmh: 300,
    steerRate: 4.4,
    returnRate: 6.5,
  },

  engine: {
    idleRpm: 3200,
    redlineRpm: 13500,
    maxPowerWatts: 735000, // ~985 hp F1 power unit
    topSpeedKmh: 330,
    maxTorqueNm: 590,
    finalDrive: 3.35,
    drivetrainEfficiency: 0.9,
    reverseRatio: -2.8,
    gearRatios: [3.2, 2.35, 1.82, 1.46, 1.2, 1.02],
    torqueCurve: [
      [3000, 0.55],
      [5500, 0.76],
      [8500, 0.94],
      [11000, 1.0],
      [12600, 0.94],
      [13500, 0.74],
    ],
  },

  brakes: {
    maxBrakingForceN: 20000,
    maxBrakeImpulse: 340,
    brakeRampRate: 14.0,
    frontBias: 0.58,
    engineBraking: 55,
  },

  tyres: {
    frictionCoeff: 1.7,
    baseSideStiffnessFront: 0.96,
    baseSideStiffnessRear: 1.0,
    understeerGain: 0.22,
    oversteerGain: 0.08,
    tractionControlSlipThreshold: 0.14,
    tractionControlMaxCut: 0.6,
  },

  aero: {
    airDensity: 1.225,
    frontalAreaM2: 1.5,
    // Calibrated so P = 0.5 * rho * Cd * A * v_max^3 -> v_max = 330 km/h (91.67 m/s)
    dragCoeff: 1.04,
    downforceCoeff: 2.8,
  },

  wheels: [
    {
      id: 'FL',
      isFront: true,
      isDriven: false,
      connectionPoint: { x: -0.86, y: 0.44, z: -1.52 },
      radius: 0.33,
      suspensionRestLength: 0.24,
      maxSuspensionTravel: 0.16,
      suspensionStiffness: 62,
      suspensionCompression: 6.5,
      suspensionRelaxation: 8.5,
      maxSuspensionForce: 22000,
      frictionSlip: 3.2,
      sideFrictionStiffness: 0.94,
    },
    {
      id: 'FR',
      isFront: true,
      isDriven: false,
      connectionPoint: { x: 0.86, y: 0.44, z: -1.52 },
      radius: 0.33,
      suspensionRestLength: 0.24,
      maxSuspensionTravel: 0.16,
      suspensionStiffness: 62,
      suspensionCompression: 6.5,
      suspensionRelaxation: 8.5,
      maxSuspensionForce: 22000,
      frictionSlip: 3.2,
      sideFrictionStiffness: 0.94,
    },
    {
      id: 'RL',
      isFront: false,
      isDriven: true,
      connectionPoint: { x: -0.88, y: 0.46, z: 1.42 },
      radius: 0.35,
      suspensionRestLength: 0.24,
      maxSuspensionTravel: 0.16,
      suspensionStiffness: 66,
      suspensionCompression: 6.8,
      suspensionRelaxation: 8.8,
      maxSuspensionForce: 22000,
      frictionSlip: 3.3,
      sideFrictionStiffness: 1.0,
    },
    {
      id: 'RR',
      isFront: false,
      isDriven: true,
      connectionPoint: { x: 0.88, y: 0.46, z: 1.42 },
      radius: 0.35,
      suspensionRestLength: 0.24,
      maxSuspensionTravel: 0.16,
      suspensionStiffness: 66,
      suspensionCompression: 6.8,
      suspensionRelaxation: 8.8,
      maxSuspensionForce: 22000,
      frictionSlip: 3.3,
      sideFrictionStiffness: 1.0,
    },
  ],
};
