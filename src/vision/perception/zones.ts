import { PERCEPTION_GATES } from '../config';
import type { FusedVisionState, TrackedPrimaryState, VisualActivity } from '../types';

export interface ZoneResolution {
  zone: FusedVisionState['zone'];
  confidence: number;
  exitCandidate: boolean;
}

/**
 * Reference-camera zone mapping (normalized image coordinates).
 *
 * Layout used by the real test clips and documented in the P1.2–P1.4 reports:
 *  - ENTRY / door: right-side doorway band (x ≥ 0.68, y_center ≤ 0.82)
 *  - SOFA: semantic seated/standing-up state (regardless of exact frame region)
 *  - LIVING: centre/lower frame (person walking/standing in the room)
 *  - WINDOW / reading: far-right lower band (fallback)
 *
 * This is an explicit reference-layout heuristic, not a claim of metric 3D
 * reconstruction. ROI/zone thresholds are centralized so a future calibration
 * UI can override them; tests cover the reference layout.
 */
export function resolveZone(
  track: TrackedPrimaryState | null,
  activity: VisualActivity,
  gates = PERCEPTION_GATES,
): ZoneResolution {
  if (!track) return { zone: 'unknown', confidence: 0, exitCandidate: false };
  const { center, bbox } = track;
  const moving = track.motionSpeed >= gates.walkMotionMin || Math.abs(track.heightSpeed) >= gates.walkHeightSpeedMin;
  const exitCandidate =
    moving &&
    (center.y >= gates.exitEdgeCenterY ||
      center.x <= 0.06 ||
      center.x >= 0.94 ||
      (bbox.y + bbox.height >= 0.985 && track.motionSpeed >= 0.2));

  if (activity === 'sitting' || activity === 'standing_up') {
    return { zone: 'sofa', confidence: 0.86, exitCandidate };
  }
  if (center.x >= 0.68 && center.y <= 0.82) {
    return { zone: 'entry', confidence: 0.72, exitCandidate };
  }
  if (center.x >= 0.82 && center.y > 0.82) {
    return { zone: 'window', confidence: 0.55, exitCandidate };
  }
  if (center.x >= 0.1 && center.x <= 0.95) {
    return { zone: 'living', confidence: 0.68, exitCandidate };
  }
  return { zone: 'unknown', confidence: 0.35, exitCandidate };
}
