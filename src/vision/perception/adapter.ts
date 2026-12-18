import { PERCEPTION_GATES } from '../config';
import type {
  ButlerRecord,
  ControlEvent,
  PersonEventType,
  PersonState,
} from '../../domain/types';
import type {
  FusedVisionState,
  VisualActivity,
  VisualEventRecord,
} from '../types';

export interface VisionEventAdapterDeps {
  sessionId: string;
  dispatch: (event: ControlEvent) => ButlerRecord;
  getPersonState?: () => PersonState;
  now?: () => number;
  gates?: typeof PERCEPTION_GATES;
  fallbackAcquireMs?: number;
}

type SemanticState =
  | 'unknown'
  | 'sitting'
  | 'standing'
  | 'walking'
  | 'standing_up'
  | 'lost'
  | 'away';

/**
 * Deterministic temporal adapter: FusedVisionState -> existing G1 person.*
 * events only. It never mutates devices directly; every cross-layer action is
 * `dispatch({ id, type: 'person.*', source: 'vision' })`.
 *
 * Rules:
 *  - Time windows use media PTS (not wall clock): sitting 550ms, stand-up
 *    320ms, walking 380ms, presence acquire 260ms, missing→lost 600ms.
 *  - A single semantic transition is emitted; repeated frames do not re-emit.
 *  - Entering/appearing in the entry zone emits `person.entered`; sitting
 *    first emits `person.sitting` without an artificial entered event.
 *  - Missing in the exit edge (moving) emits `person.left`; other missing
 *    emits `person.lost` and G1's own 6s grace handles the rest.
 *  - Seek/replay/stop reset the adapter for the new epoch without emitting
 *    left/lost; G1 state/history stays intact.
 *  - Low-confidence/unknown frames hold the current state; brief gaps <600ms
 *    do not emit.
 */
export class VisionEventAdapter {
  private readonly sessionId: string;
  private readonly dispatch: (event: ControlEvent) => ButlerRecord;
  private readonly getPersonState?: () => PersonState;
  private readonly now: () => number;
  private readonly gates: typeof PERCEPTION_GATES;
  private readonly fallbackAcquireMs: number;

  private epoch = 0;
  private semantic: SemanticState = 'unknown';
  private candidate: VisualActivity = 'unknown';
  private candidateSincePts: number | null = null;
  private candidateFrames = 0;
  private acquireSincePts: number | null = null;
  private eventCounter = 0;
  private lastPtsMs: number | null = null;
  private lastFrameSeq = -1;

  constructor(deps: VisionEventAdapterDeps) {
    this.sessionId = deps.sessionId;
    this.dispatch = deps.dispatch;
    this.getPersonState = deps.getPersonState;
    this.now = deps.now ?? (() => Date.now());
    this.gates = deps.gates ?? PERCEPTION_GATES;
    this.fallbackAcquireMs = deps.fallbackAcquireMs ?? 700;
  }

  getState(): string {
    return this.semantic;
  }

  getEpoch(): number {
    return this.epoch;
  }

  resetEpoch(epoch: number): void {
    this.epoch = epoch;
    this.semantic = 'unknown';
    this.candidate = 'unknown';
    this.candidateSincePts = null;
    this.candidateFrames = 0;
    this.acquireSincePts = null;
    this.lastPtsMs = null;
    this.lastFrameSeq = -1;
  }

  private needsAcquire(): boolean {
    return this.semantic === 'unknown' || this.semantic === 'lost' || this.semantic === 'away';
  }

  private confidenceOk(fused: FusedVisionState): boolean {
    const track = fused.track;
    if (!track) return false;
    return (
      fused.activityConfidence >= 0.55 &&
      (track.detectionScore >= 0.3 || track.poseScore >= this.gates.minPoseScore)
    );
  }

  private emit(type: PersonEventType, fused: FusedVisionState, confidence: number): VisualEventRecord {
    this.eventCounter += 1;
    const id = `${this.sessionId}:${fused.epoch}:${type}:${fused.track?.trackId ?? 'primary'}:${this.eventCounter}`;
    let dispatched = false;
    let error: string | undefined;
    let decision: VisualEventRecord['decision'] = null;
    try {
      const record = this.dispatch({ id, type, source: 'vision' });
      dispatched = true;
      decision = {
        source: record.source,
        kind: record.kind,
        title: record.title,
        inputMode: record.inputMode ?? null,
      };
    } catch (caught) {
      error = caught instanceof Error ? caught.message : String(caught);
    }
    return {
      id,
      type,
      ptsMs: fused.ptsMs,
      at: this.now(),
      epoch: fused.epoch,
      frameSeq: fused.frameSeq,
      trackId: fused.track?.trackId ?? null,
      confidence: Math.round(confidence * 100) / 100,
      dispatched,
      decision,
      error,
    };
  }

  update(fused: FusedVisionState): VisualEventRecord[] {
    if (fused.epoch !== this.epoch) {
      if (fused.epoch > this.epoch) this.resetEpoch(fused.epoch);
      else return [];
    }
    if (this.lastPtsMs !== null && fused.ptsMs < this.lastPtsMs) return [];
    if (this.lastPtsMs === fused.ptsMs && this.lastFrameSeq === fused.frameSeq) return [];
    this.lastPtsMs = fused.ptsMs;
    this.lastFrameSeq = fused.frameSeq;

    if (fused.presence === 'missing') {
      if (this.semantic !== 'lost' && this.semantic !== 'away' && this.semantic !== 'unknown') {
        this.acquireSincePts = null;
        this.candidate = 'unknown';
        this.candidateSincePts = null;
        this.candidateFrames = 0;
        const confidence = fused.track?.detectionScore ?? 0.5;
        if (fused.exitCandidate) {
          const event = this.emit('person.left', fused, confidence);
          this.semantic = 'away';
          return [event];
        }
        const event = this.emit('person.lost', fused, confidence);
        this.semantic = 'lost';
        return [event];
      }
      return [];
    }

    if (fused.presence !== 'present' || !fused.track) {
      // Short detection gap (<600ms) or no person yet: hold state; never emit.
      return [];
    }

    // Update the per-frame candidate timer. Unknown/low-quality candidate
    // frames do not reset a previously confident posture/motion estimate.
    if (fused.activity !== 'unknown') {
      if (fused.activity !== this.candidate) {
        this.candidate = fused.activity;
        this.candidateSincePts = fused.ptsMs;
        this.candidateFrames = 1;
      } else {
        this.candidateFrames += 1;
      }
    }
    const stableMs =
      this.candidateSincePts === null ? 0 : Math.max(0, fused.ptsMs - this.candidateSincePts);
    const confidence = fused.activityConfidence;

    const events: VisualEventRecord[] = [];

    if (this.needsAcquire()) {
      if (this.acquireSincePts === null) this.acquireSincePts = fused.ptsMs;
      const acquireElapsed = Math.max(0, fused.ptsMs - this.acquireSincePts);

      if (
        this.candidate === 'sitting' &&
        stableMs >= this.gates.sittingConfirmMs &&
        confidence >= this.gates.minSittingConfidence
      ) {
        events.push(this.emit('person.sitting', fused, confidence));
        this.semantic = 'sitting';
        this.acquireSincePts = null;
        return events;
      }
      if (
        this.candidate === 'walking' &&
        stableMs >= this.gates.walkingConfirmMs &&
        this.confidenceOk(fused)
      ) {
        if (fused.zone === 'entry') {
          events.push(this.emit('person.entered', fused, confidence));
          this.semantic = 'standing';
          this.acquireSincePts = null;
          // The next stable walking frame emits `walking` via normal flow.
        } else {
          events.push(this.emit('person.walking', fused, confidence));
          this.semantic = 'walking';
          this.acquireSincePts = null;
        }
        return events;
      }
      if (
        this.candidate === 'standing' &&
        stableMs >= Math.max(this.gates.standingConfirmMs, this.gates.presenceConfirmMs) &&
        this.confidenceOk(fused)
      ) {
        if (fused.zone === 'entry') {
          events.push(this.emit('person.entered', fused, confidence));
          this.semantic = 'standing';
        } else {
          // Appearing standing inside the room: semantic placement `walking`
          // (G1 home; 3D walks/settles), per P1.0 mapping policy.
          events.push(this.emit('person.walking', fused, confidence));
          this.semantic = 'walking';
        }
        this.acquireSincePts = null;
        return events;
      }
      if (fused.activity === 'unknown' && acquireElapsed >= this.fallbackAcquireMs) {
        // Detector-only fallback: pose insufficient, but real person detection
        // persisted. Use the zone to place the avatar; do not claim a posture.
        if (fused.zone === 'entry') {
          events.push(
            this.emit('person.entered', fused, Math.max(0.5, fused.track?.detectionScore ?? 0.5)),
          );
          this.semantic = 'standing';
        } else {
          events.push(
            this.emit('person.walking', fused, Math.max(0.5, fused.track?.detectionScore ?? 0.5)),
          );
          this.semantic = 'walking';
        }
        this.acquireSincePts = null;
        return events;
      }
      return events;
    }

    // Already acquired: process stable transitions only.
    if (this.semantic === 'sitting') {
      if (
        (this.candidate === 'standing' || this.candidate === 'walking') &&
        stableMs >= this.gates.standUpConfirmMs &&
        this.confidenceOk(fused)
      ) {
        events.push(this.emit('person.stand_up', fused, confidence));
        this.semantic = 'standing_up';
      }
      return events;
    }

    if (this.semantic === 'standing_up') {
      if (
        this.candidate === 'walking' &&
        stableMs >= this.gates.walkingConfirmMs &&
        this.confidenceOk(fused)
      ) {
        events.push(this.emit('person.walking', fused, confidence));
        this.semantic = 'walking';
      } else if (this.candidate === 'standing' && stableMs >= this.gates.standingConfirmMs) {
        this.semantic = 'standing';
      } else if (
        this.candidate === 'sitting' &&
        stableMs >= this.gates.sittingConfirmMs &&
        confidence >= this.gates.minSittingConfidence
      ) {
        events.push(this.emit('person.sitting', fused, confidence));
        this.semantic = 'sitting';
      }
      return events;
    }

    if (this.semantic === 'walking') {
      if (
        this.candidate === 'sitting' &&
        stableMs >= this.gates.sittingConfirmMs &&
        confidence >= this.gates.minSittingConfidence
      ) {
        events.push(this.emit('person.sitting', fused, confidence));
        this.semantic = 'sitting';
      } else if (this.candidate === 'standing' && stableMs >= this.gates.stopConfirmMs) {
        this.semantic = 'standing';
      }
      return events;
    }

    if (this.semantic === 'standing') {
      if (
        this.candidate === 'sitting' &&
        stableMs >= this.gates.sittingConfirmMs &&
        confidence >= this.gates.minSittingConfidence
      ) {
        events.push(this.emit('person.sitting', fused, confidence));
        this.semantic = 'sitting';
      } else if (
        this.candidate === 'walking' &&
        stableMs >= this.gates.walkingConfirmMs &&
        this.confidenceOk(fused)
      ) {
        events.push(this.emit('person.walking', fused, confidence));
        this.semantic = 'walking';
      }
      return events;
    }

    return events;
  }
}
