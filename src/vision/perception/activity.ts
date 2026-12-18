import { PERCEPTION_GATES } from '../config';
import type { LandmarkPoint, PoseFeatures, VisualActivity } from '../types';

export const POSE_LANDMARK = {
  nose: 0,
  leftShoulder: 11,
  rightShoulder: 12,
  leftElbow: 13,
  rightElbow: 14,
  leftWrist: 15,
  rightWrist: 16,
  leftHip: 23,
  rightHip: 24,
  leftKnee: 25,
  rightKnee: 26,
  leftAnkle: 27,
  rightAnkle: 28,
  leftHeel: 29,
  rightHeel: 30,
  leftFoot: 31,
  rightFoot: 32,
} as const;

const VISIBILITY_MIN = 0.35;
const CORE_VISIBILITY_INDICES = [11, 12, 13, 14, 15, 16, 23, 24, 25, 26, 27, 28];

export function clamp(value: number, min: number, max: number): number {
  return Math.min(max, Math.max(min, value));
}

export function mean(values: readonly number[]): number {
  if (values.length === 0) return 0;
  return values.reduce((sum, v) => sum + v, 0) / values.length;
}

function validPoint(point: LandmarkPoint | undefined): point is LandmarkPoint {
  return Boolean(point) && Number.isFinite(point!.x) && Number.isFinite(point!.y);
}

function visiblePoint(landmarks: readonly LandmarkPoint[], index: number): LandmarkPoint | null {
  const point = landmarks[index];
  if (!validPoint(point)) return null;
  if ((point.visibility ?? 0.5) < VISIBILITY_MIN) return null;
  return point;
}

/** Angle ABC in degrees in the 2D image plane (y grows downward). */
export function angleAt(a: LandmarkPoint, b: LandmarkPoint, c: LandmarkPoint): number | null {
  const bax = a.x - b.x;
  const bay = a.y - b.y;
  const bcx = c.x - b.x;
  const bcy = c.y - b.y;
  const magA = Math.hypot(bax, bay);
  const magC = Math.hypot(bcx, bcy);
  if (magA < 1e-6 || magC < 1e-6) return null;
  const cos = clamp((bax * bcx + bay * bcy) / (magA * magC), -1, 1);
  return (Math.acos(cos) * 180) / Math.PI;
}

export function emptyPoseFeatures(): PoseFeatures {
  return {
    leftKneeAngle: null,
    rightKneeAngle: null,
    leftHipAngle: null,
    rightHipAngle: null,
    kneeAngle: null,
    hipAngle: null,
    torsoLeanDeg: null,
    hipY: null,
    kneeY: null,
    ankleY: null,
    shoulderY: null,
    thighRatio: null,
    visibility: 0,
    poseScore: 0,
    keypointCount: 0,
  };
}

/**
 * Extract interpretable geometric features from MediaPipe's 33 normalized pose
 * landmarks. This is a real measurement from the model; no synthetic pose is
 * fabricated. Missing/low-visibility keypoints yield null angles.
 */
export function extractPoseFeatures(
  landmarks: readonly LandmarkPoint[],
  poseScore?: number,
): PoseFeatures {
  const base = emptyPoseFeatures();
  if (!landmarks || landmarks.length === 0) return base;

  const visibleCore = CORE_VISIBILITY_INDICES.map((index) => landmarks[index]).filter(validPoint);
  const coreVis = visibleCore.map((point) => clamp(point.visibility ?? 0.5, 0, 1));
  base.visibility = mean(coreVis);
  base.poseScore = poseScore ?? base.visibility;
  base.keypointCount = landmarks.filter((point) => validPoint(point) && (point.visibility ?? 0.5) >= VISIBILITY_MIN).length;

  const lS = visiblePoint(landmarks, 11);
  const rS = visiblePoint(landmarks, 12);
  const lH = visiblePoint(landmarks, 23);
  const rH = visiblePoint(landmarks, 24);
  const lK = visiblePoint(landmarks, 25);
  const rK = visiblePoint(landmarks, 26);
  const lA = visiblePoint(landmarks, 27);
  const rA = visiblePoint(landmarks, 28);

  base.leftKneeAngle = lH && lK && lA ? angleAt(lH, lK, lA) : null;
  base.rightKneeAngle = rH && rK && rA ? angleAt(rH, rK, rA) : null;
  base.leftHipAngle = lS && lH && lK ? angleAt(lS, lH, lK) : null;
  base.rightHipAngle = rS && rH && rK ? angleAt(rS, rH, rK) : null;

  const kneeAngles = [base.leftKneeAngle, base.rightKneeAngle].filter((v): v is number => v !== null);
  const hipAngles = [base.leftHipAngle, base.rightHipAngle].filter((v): v is number => v !== null);
  base.kneeAngle = kneeAngles.length ? mean(kneeAngles) : null;
  base.hipAngle = hipAngles.length ? mean(hipAngles) : null;

  const ys = (points: Array<LandmarkPoint | null>): number | null => {
    const valid = points.filter((p): p is LandmarkPoint => Boolean(p));
    return valid.length ? mean(valid.map((p) => p.y)) : null;
  };
  base.shoulderY = ys([lS, rS]);
  base.hipY = ys([lH, rH]);
  base.kneeY = ys([lK, rK]);
  base.ankleY = ys([lA, rA]);

  if (base.shoulderY !== null && base.hipY !== null && Math.abs(base.hipY - base.shoulderY) > 1e-4) {
    const shX = [lS, rS].filter((p): p is LandmarkPoint => Boolean(p));
    const hiX = [lH, rH].filter((p): p is LandmarkPoint => Boolean(p));
    if (shX.length > 0 && hiX.length > 0) {
      const dx = mean(hiX.map((p) => p.x)) - mean(shX.map((p) => p.x));
      const dy = base.hipY - base.shoulderY;
      base.torsoLeanDeg = Math.abs((Math.atan2(dx, dy) * 180) / Math.PI);
    }
  }
  if (base.shoulderY !== null && base.hipY !== null && base.kneeY !== null) {
    const torsoLength = base.hipY - base.shoulderY;
    if (torsoLength > 0.05) {
      base.thighRatio = (base.kneeY - base.hipY) / torsoLength;
    }
  }
  return base;
}

export interface ActivityClassification {
  activity: Exclude<VisualActivity, 'standing_up'>;
  confidence: number;
  sittingConfidence: number;
  standingConfidence: number;
  reason: string;
}

/**
 * Per-frame deterministic behaviour evidence from posture + tracker motion.
 * Temporal confirmation (debounce/time window) is handled by the adapter.
 */
export function classifyActivity(
  features: PoseFeatures,
  motionSpeed: number,
  heightSpeed: number,
  gates = PERCEPTION_GATES,
): ActivityClassification {
  const { kneeAngle, hipAngle, poseScore } = features;
  const hasAngles = kneeAngle !== null && hipAngle !== null;
  const poseOk = poseScore >= gates.minPoseScore;

  const thighRatio = features.thighRatio;
  const torsoOk = features.torsoLeanDeg === null || features.torsoLeanDeg <= 45;
  const sitsByKnee =
    hasAngles &&
    kneeAngle! <= gates.sitKneeStrongMax &&
    hipAngle! <= gates.sitHipStrongMax &&
    torsoOk;
  const sitsByHip =
    hasAngles &&
    hipAngle! <= gates.sitHipAngleMax &&
    kneeAngle! <= gates.sitKneeAngleMax &&
    (thighRatio === null || thighRatio <= gates.thighRatioSitMax);
  const sitsByThigh =
    thighRatio !== null &&
    thighRatio <= gates.thighRatioRelaxedSitMax &&
    hipAngle !== null &&
    hipAngle <= 160 &&
    torsoOk;
  let sittingConfidence = 0;
  if (poseOk && (sitsByKnee || sitsByHip || sitsByThigh)) {
    const kneeMargin =
      kneeAngle !== null ? clamp((135 - kneeAngle) / 40, 0, 1) : 0.25;
    const hipMargin = hipAngle !== null ? clamp((gates.sitHipAngleMax - hipAngle) / 35, 0, 1) : 0.25;
    const thighMargin =
      thighRatio !== null ? clamp((gates.thighRatioSitMax - thighRatio) / 0.16, 0, 1) : 0.25;
    const margin = Math.max(kneeMargin, hipMargin, thighMargin);
    sittingConfidence = clamp(poseScore * (0.74 + 0.26 * margin), 0, 1);
  }
  let standingConfidence = 0;
  if (poseOk && hasAngles && kneeAngle! >= gates.standKneeAngleMin && hipAngle! >= gates.standHipAngleMin) {
    const kneeMargin = clamp((kneeAngle! - gates.standKneeAngleMin) / 25, 0, 1);
    const hipMargin = clamp((hipAngle! - gates.standHipAngleMin) / 30, 0, 1);
    standingConfidence = clamp(poseScore * (0.68 + 0.32 * ((kneeMargin + hipMargin) / 2)), 0, 1);
  }

  const moving =
    motionSpeed >= gates.walkMotionMin ||
    (Math.abs(heightSpeed) >= gates.walkHeightSpeedMin && motionSpeed >= gates.walkMinSpeedForHeight);
  const motionMargin = Math.max(
    motionSpeed / Math.max(1e-6, gates.walkMotionMin),
    Math.abs(heightSpeed) / Math.max(1e-6, gates.walkHeightSpeedMin),
  );

  if (sittingConfidence >= gates.minSittingConfidence) {
    return {
      activity: 'sitting',
      confidence: sittingConfidence,
      sittingConfidence,
      standingConfidence,
      reason: `seated posture (knee ${Math.round(kneeAngle!)}°, hip ${Math.round(hipAngle!)}°)`,
    };
  }
  if (moving && !(sittingConfidence > 0.45)) {
    const confidence = clamp(
      (poseOk ? 0.62 : 0.5) + 0.2 * clamp((motionMargin - 1) / 2, 0, 1) + 0.08 * standingConfidence,
      0,
      1,
    );
    return {
      activity: 'walking',
      confidence,
      sittingConfidence,
      standingConfidence,
      reason: `motion (speed ${motionSpeed.toFixed(3)}/s, height ${heightSpeed.toFixed(3)}/s)`,
    };
  }
  if (standingConfidence >= 0.5) {
    return {
      activity: 'standing',
      confidence: standingConfidence,
      sittingConfidence,
      standingConfidence,
      reason: `upright posture (knee ${Math.round(kneeAngle!)}°, hip ${Math.round(hipAngle!)}°)`,
    };
  }
  return {
    activity: 'unknown',
    confidence: 0,
    sittingConfidence,
    standingConfidence,
    reason: poseOk ? 'posture between seated/upright thresholds' : 'insufficient pose visibility',
  };
}
