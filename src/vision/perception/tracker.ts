import { PERCEPTION_GATES } from '../config';
import type {
  LandmarkPoint,
  NormalizedBox,
  PoseFeatures,
  RawPerceptionFrame,
  RawPersonDetection,
  RawPose,
  TrackedPrimaryState,
} from '../types';
import { clamp, emptyPoseFeatures, extractPoseFeatures } from './activity';

export interface TrackerMeta {
  ptsMs: number;
  epoch: number;
  frameSeq: number;
  width: number;
  height: number;
}

export interface TrackerOutput {
  presence: 'present' | 'missing' | 'unknown';
  track: TrackedPrimaryState | null;
  trackChanged: boolean;
  raw: RawPerceptionFrame;
}

export interface DetectionCandidate {
  bbox: NormalizedBox;
  detectionScore: number;
  pose: RawPose | null;
  poseScore: number;
}

export function iou(a: NormalizedBox, b: NormalizedBox): number {
  const x1 = Math.max(a.x, b.x);
  const y1 = Math.max(a.y, b.y);
  const x2 = Math.min(a.x + a.width, b.x + b.width);
  const y2 = Math.min(a.y + a.height, b.y + b.height);
  const interW = Math.max(0, x2 - x1);
  const interH = Math.max(0, y2 - y1);
  const inter = interW * interH;
  const union = a.width * a.height + b.width * b.height - inter;
  return union > 1e-9 ? inter / union : 0;
}

export function boxCenter(box: NormalizedBox): { x: number; y: number } {
  return { x: box.x + box.width / 2, y: box.y + box.height / 2 };
}

export function centerDistance(a: NormalizedBox, b: NormalizedBox): number {
  const ca = boxCenter(a);
  const cb = boxCenter(b);
  return Math.hypot(ca.x - cb.x, ca.y - cb.y);
}

export function bboxFromPose(landmarks: readonly LandmarkPoint[]): NormalizedBox | null {
  const visible = landmarks.filter(
    (point) => Number.isFinite(point.x) && Number.isFinite(point.y) && (point.visibility ?? 0.5) >= 0.25,
  );
  if (visible.length < 6) return null;
  const xs = visible.map((point) => point.x);
  const ys = visible.map((point) => point.y);
  const minX = Math.min(...xs);
  const maxX = Math.max(...xs);
  const minY = Math.min(...ys);
  const maxY = Math.max(...ys);
  const margin = 0.035;
  const x = clamp(minX - margin, 0, 1);
  const y = clamp(minY - margin, 0, 1);
  const right = clamp(maxX + margin, 0, 1);
  const bottom = clamp(maxY + margin, 0, 1);
  const width = Math.max(0, right - x);
  const height = Math.max(0, bottom - y);
  if (width < 0.02 || height < 0.03) return null;
  return { x, y, width, height };
}

/**
 * Fuse real detector boxes + real pose landmarks into primary candidates.
 * Detector boxes provide stable extents; pose-only candidates are used when
 * the detector is unavailable or misses a person. Every candidate derives from
 * actual model output.
 */
export function buildCandidates(raw: RawPerceptionFrame): DetectionCandidate[] {
  const poses = raw.poses
    .map((pose) => ({ pose, bbox: bboxFromPose(pose.landmarks) }))
    .filter((entry): entry is { pose: RawPose; bbox: NormalizedBox } => entry.bbox !== null)
    .filter(({ pose, bbox }) => {
      // Reject implausible pose-only halucinations (e.g. a plant/step at the
      // frame bottom): real person shoulders/hips must be inside the frame and
      // the body must have plausible extent/visibility.
      if (pose.poseScore < 0.52) return false;
      const shoulders = [pose.landmarks[11], pose.landmarks[12]].filter(
        (p): p is LandmarkPoint => Boolean(p) && (p!.visibility ?? 0.5) >= 0.25,
      );
      const hips = [pose.landmarks[23], pose.landmarks[24]].filter(
        (p): p is LandmarkPoint => Boolean(p) && (p!.visibility ?? 0.5) >= 0.25,
      );
      if (shoulders.length === 0 || hips.length === 0) return false;
      const shoulderY = shoulders.reduce((sum, p) => sum + p.y, 0) / shoulders.length;
      const hipY = hips.reduce((sum, p) => sum + p.y, 0) / hips.length;
      const centerY = bbox.y + bbox.height / 2;
      return (
        shoulderY >= 0.02 &&
        shoulderY <= 0.97 &&
        hipY >= 0.05 &&
        hipY <= 1.03 &&
        bbox.y <= 0.85 &&
        bbox.height >= 0.12 &&
        centerY <= 0.9
      );
    });
  const usedPose = new Set<number>();
  const candidates: DetectionCandidate[] = [];

  const detections: RawPersonDetection[] = [...raw.detections]
    .filter((detection) => detection.score > 0 && detection.box.width > 0.01 && detection.box.height > 0.01)
    .sort((a, b) => b.score - a.score);

  for (const detection of detections) {
    let bestIndex = -1;
    let bestOverlap = 0;
    let bestDistance = Number.POSITIVE_INFINITY;
    poses.forEach((entry, index) => {
      if (usedPose.has(index)) return;
      const overlap = iou(detection.box, entry.bbox);
      const distance = centerDistance(detection.box, entry.bbox);
      if (overlap > bestOverlap || (overlap > 0.01 && distance < bestDistance)) {
        bestOverlap = overlap;
        bestDistance = distance;
        bestIndex = index;
      }
    });
    let pose: RawPose | null = null;
    if (bestIndex >= 0 && (bestOverlap >= 0.03 || bestDistance <= 0.28)) {
      pose = poses[bestIndex]!.pose;
      usedPose.add(bestIndex);
    }
    candidates.push({
      bbox: detection.box,
      detectionScore: detection.score,
      pose,
      poseScore: pose?.poseScore ?? 0,
    });
  }

  poses.forEach((entry, index) => {
    if (usedPose.has(index)) return;
    candidates.push({
      bbox: entry.bbox,
      detectionScore: clamp(entry.pose.poseScore * 0.9, 0, 1),
      pose: entry.pose,
      poseScore: entry.pose.poseScore,
    });
  });

  return candidates.sort((a, b) => {
    const qa = a.detectionScore * 0.72 + a.poseScore * 0.28;
    const qb = b.detectionScore * 0.72 + b.poseScore * 0.28;
    return qb - qa;
  });
}

/**
 * Single-primary tracker (P1.2): bounded state, IoU/centre association,
 * short-loss/reacquire continuity and primary lock. It tracks one person only;
 * other detections remain visible to the overlay but never produce G1 events.
 */
export class PrimaryTracker {
  private primary: TrackedPrimaryState | null = null;
  private lastSeenPtsMs: number | null = null;
  private nextTrackNumber = 0;
  private currentEpoch = 0;
  private currentFrameSeq = 0;

  reset(epoch = 0): void {
    this.primary = null;
    this.lastSeenPtsMs = null;
    this.currentEpoch = epoch;
    this.currentFrameSeq = 0;
  }

  update(raw: RawPerceptionFrame, meta: TrackerMeta): TrackerOutput {
    if (meta.epoch !== this.currentEpoch || meta.frameSeq < this.currentFrameSeq) {
      this.reset(meta.epoch);
    }
    this.currentEpoch = meta.epoch;
    this.currentFrameSeq = meta.frameSeq;
    const candidates = buildCandidates(raw);

    if (candidates.length === 0) {
      if (this.primary) {
        const elapsed = this.lastSeenPtsMs === null ? 0 : Math.max(0, meta.ptsMs - this.lastSeenPtsMs);
        const missingMs = Math.max(this.primary.missingMs, elapsed);
        const track: TrackedPrimaryState = { ...this.primary, missingMs };
        this.primary = track;
        const presence = missingMs >= PERCEPTION_GATES.missingToLostMs ? 'missing' : 'unknown';
        return { presence, track, trackChanged: false, raw };
      }
      return { presence: 'unknown', track: null, trackChanged: false, raw };
    }

    const previous = this.primary;
    const scored = candidates.map((candidate, index) => {
      const overlap = previous ? iou(previous.bbox, candidate.bbox) : 0;
      const distance = previous ? centerDistance(previous.bbox, candidate.bbox) : 1;
      const quality = candidate.detectionScore * 0.72 + candidate.poseScore * 0.28;
      const continuity = previous ? overlap * 0.7 + clamp(1 - distance / 0.35, 0, 1) * 0.3 : 0;
      return { candidate, index, overlap, distance, quality, continuity };
    });

    let chosen = scored[0]!;
    let keepIdentity = false;
    if (previous) {
      const insideGate = scored.filter((entry) => entry.overlap >= 0.08 || entry.distance <= 0.22);
      if (insideGate.length > 0) {
        insideGate.sort(
          (a, b) =>
            b.continuity + b.quality * 0.15 - (a.continuity + a.quality * 0.15),
        );
        chosen = insideGate[0]!;
        keepIdentity = true;
      } else if (previous.missingMs > 0 && previous.missingMs <= PERCEPTION_GATES.reacquireMs) {
        const near = scored
          .filter((entry) => entry.distance <= 0.32)
          .sort((a, b) => a.distance - b.distance)[0];
        if (near) {
          chosen = near;
          keepIdentity = true;
        }
      }
    }

    const trackChanged = !previous || !keepIdentity;
    const trackId = trackChanged ? `trk-${++this.nextTrackNumber}` : previous!.trackId;
    const candidate = chosen.candidate;
    const center = boxCenter(candidate.bbox);
    const poseFeatures: PoseFeatures = candidate.pose
      ? extractPoseFeatures(candidate.pose.landmarks, candidate.poseScore)
      : emptyPoseFeatures();
    const landmarks = candidate.pose?.landmarks ?? [];

    let motionSpeed = 0;
    let heightSpeed = 0;
    let ageFrames = 1;
    if (previous && keepIdentity && this.lastSeenPtsMs !== null) {
      const dtMs = meta.ptsMs - this.lastSeenPtsMs;
      ageFrames = previous.ageFrames + 1;
      if (dtMs > 0 && dtMs <= 1500) {
        const dt = dtMs / 1000;
        const dx = center.x - previous.center.x;
        const dy = center.y - previous.center.y;
        const instantSpeed = Math.hypot(dx, dy) / dt;
        const instantHeight = (candidate.bbox.height - previous.bbox.height) / dt;
        const alpha = 0.55;
        motionSpeed = previous.motionSpeed * (1 - alpha) + instantSpeed * alpha;
        heightSpeed = previous.heightSpeed * (1 - alpha) + instantHeight * alpha;
      }
    }
    motionSpeed = clamp(motionSpeed, 0, 3);
    heightSpeed = clamp(heightSpeed, -3, 3);

    const track: TrackedPrimaryState = {
      trackId,
      bbox: candidate.bbox,
      center,
      detectionScore: candidate.detectionScore,
      poseScore: candidate.poseScore,
      motionSpeed,
      heightSpeed,
      missingMs: 0,
      ageFrames,
      landmarks,
      poseFeatures,
    };
    this.primary = track;
    this.lastSeenPtsMs = meta.ptsMs;
    return { presence: 'present', track, trackChanged, raw };
  }
}
