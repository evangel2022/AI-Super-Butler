import { PERCEPTION_GATES } from '../config';
import type {
  ButlerRecord,
  ControlEvent,
  PersonState,
} from '../../domain/types';
import type {
  FusedVisionState,
  LandmarkPoint,
  PerceptionEngineSnapshot,
  PerceptionModelInfo,
  PoseFeatures,
  RawPerceptionFrame,
  RawPersonDetection,
  VisualActivity,
  VisualEventRecord,
} from '../types';
import { classifyActivity } from './activity';
import { VisionEventAdapter } from './adapter';
import { PrimaryTracker } from './tracker';
import { resolveZone } from './zones';

export interface PerceptionFrameMeta {
  sessionId: string;
  epoch: number;
  frameSeq: number;
  ptsMs: number;
  width: number;
  height: number;
  receivedAtMs: number;
}

export interface PerceptionEngineOptions {
  sessionId: string;
  dispatch: (event: ControlEvent) => ButlerRecord;
  getPersonState?: () => PersonState;
  now?: () => number;
  gates?: typeof PERCEPTION_GATES;
  onUpdate?: () => void;
  maxEvents?: number;
}

interface LatencySeries {
  values: number[];
  count: number;
  p50: number;
  p95: number;
  max: number;
}

function makeSeries(): LatencySeries {
  return { values: [], count: 0, p50: 0, p95: 0, max: 0 };
}

function pushSeries(series: LatencySeries, value: number): void {
  if (!Number.isFinite(value) || value < 0) return;
  series.values.push(value);
  if (series.values.length > 300) series.values.shift();
  series.count += 1;
}

function summarize(series: LatencySeries): { count: number; p50: number; p95: number; max: number } {
  const sorted = [...series.values].sort((a, b) => a - b);
  const pct = (p: number) => {
    if (sorted.length === 0) return 0;
    return sorted[Math.min(sorted.length - 1, Math.max(0, Math.ceil(p * sorted.length) - 1))] ?? 0;
  };
  return {
    count: series.count,
    p50: Math.round(pct(0.5) * 10) / 10,
    p95: Math.round(pct(0.95) * 10) / 10,
    max: Math.round((sorted[sorted.length - 1] ?? 0) * 10) / 10,
  };
}

/**
 * Main-thread perception coordinator (P1.2–P1.4): real-worker observations ->
 * tracker -> posture/activity -> zone -> deterministic adapter -> G1 dispatch.
 * It is intentionally lightweight (sub-millisecond for 5 FPS) and testable with
 * synthetic RawPerceptionFrame inputs; all model work stays in the Worker.
 */
export class PerceptionEngine {
  private readonly sessionId: string;
  private readonly tracker = new PrimaryTracker();
  private readonly adapter: VisionEventAdapter;
  private readonly now: () => number;
  private readonly gates: typeof PERCEPTION_GATES;
  private readonly onUpdate?: () => void;
  private readonly maxEvents: number;

  private epoch = 0;
  private framesProcessed = 0;
  private framesDropped = 0;
  private trackerResets = 0;
  private events: VisualEventRecord[] = [];
  private eventCount = 0;
  private current: FusedVisionState | null = null;
  private lastFeatures: PoseFeatures | null = null;
  private rawDetections: RawPersonDetection[] = [];
  private rawPoseLandmarks: LandmarkPoint[] = [];
  private model: PerceptionModelInfo | null = null;
  private delegate: 'GPU' | 'CPU' | null = null;
  private state = 'idle';
  private lastPtsMs: number | null = null;
  private readonly poseSeries = makeSeries();
  private readonly detectorSeries = makeSeries();
  private readonly totalSeries = makeSeries();

  constructor(options: PerceptionEngineOptions) {
    this.sessionId = options.sessionId;
    this.now = options.now ?? (() => Date.now());
    this.gates = options.gates ?? PERCEPTION_GATES;
    this.onUpdate = options.onUpdate;
    this.maxEvents = options.maxEvents ?? 12;
    this.adapter = new VisionEventAdapter({
      sessionId: options.sessionId,
      dispatch: options.dispatch,
      getPersonState: options.getPersonState,
      now: this.now,
      gates: this.gates,
    });
  }

  getSessionId(): string {
    return this.sessionId;
  }

  getEpoch(): number {
    return this.epoch;
  }

  setModel(model: PerceptionModelInfo | null): void {
    this.model = model;
    if (model) this.delegate = model.delegate;
  }

  resetEpoch(epoch: number): void {
    this.epoch = epoch;
    this.tracker.reset(epoch);
    this.adapter.resetEpoch(epoch);
    this.current = null;
    this.lastFeatures = null;
    this.rawDetections = [];
    this.rawPoseLandmarks = [];
    this.lastPtsMs = null;
    this.trackerResets += 1;
    this.state = 'reacquiring';
    this.onUpdate?.();
  }

  process(raw: RawPerceptionFrame, meta: PerceptionFrameMeta): VisualEventRecord[] {
    if (meta.sessionId !== this.sessionId) {
      this.framesDropped += 1;
      return [];
    }
    if (meta.epoch !== this.epoch) {
      if (meta.epoch > this.epoch) this.resetEpoch(meta.epoch);
      else {
        this.framesDropped += 1;
        return [];
      }
    }
    if (this.lastPtsMs !== null && meta.ptsMs < this.lastPtsMs) {
      this.framesDropped += 1;
      return [];
    }
    this.lastPtsMs = meta.ptsMs;
    this.framesProcessed += 1;
    if (raw.inference) {
      pushSeries(this.poseSeries, raw.inference.poseMs);
      pushSeries(this.detectorSeries, raw.inference.detectorMs);
      pushSeries(this.totalSeries, raw.inference.totalMs);
      this.delegate = raw.inference.delegate;
    }

    const tracked = this.tracker.update(raw, {
      ptsMs: meta.ptsMs,
      epoch: meta.epoch,
      frameSeq: meta.frameSeq,
      width: meta.width,
      height: meta.height,
    });
    const track = tracked.track;
    let activity: VisualActivity = 'unknown';
    let activityConfidence = 0;
    if (tracked.presence === 'present' && track) {
      const classification = classifyActivity(
        track.poseFeatures,
        track.motionSpeed,
        track.heightSpeed,
        this.gates,
      );
      activity = classification.activity;
      activityConfidence = classification.confidence;
      // Near the frame edge while moving fast, a partial/occluded pose can look
      // seated; treat it as walking so an exiting person does not emit sitting.
      const nearEdge =
        track.center.x <= 0.1 ||
        track.center.x >= 0.9 ||
        track.center.y >= 0.82;
      if (
        activity === 'sitting' &&
        nearEdge &&
        (track.motionSpeed >= 0.15 || Math.abs(track.heightSpeed) >= 0.2)
      ) {
        activity = 'walking';
        activityConfidence = Math.max(0.62, activityConfidence);
      }
    }
    const zoneRes = resolveZone(track, activity, this.gates);
    const fused: FusedVisionState = {
      epoch: meta.epoch,
      frameSeq: meta.frameSeq,
      ptsMs: meta.ptsMs,
      receivedAtMs: meta.receivedAtMs,
      presence: tracked.presence,
      track,
      activity,
      activityConfidence: Math.round(activityConfidence * 100) / 100,
      zone: zoneRes.zone,
      zoneConfidence: zoneRes.confidence,
      exitCandidate: zoneRes.exitCandidate,
      inferenceMs: raw.inference?.totalMs ?? 0,
      latencyMs: Math.round((raw.inference?.totalMs ?? 0) * 10) / 10,
      delegate: raw.inference?.delegate ?? null,
    };
    this.current = fused;
    this.lastFeatures = track?.poseFeatures ?? null;
    this.rawDetections = raw.detections ?? [];
    this.rawPoseLandmarks = track?.landmarks ?? [];

    const produced = this.adapter.update(fused);
    if (produced.length > 0) {
      this.events = [...produced.slice(-this.maxEvents), ...this.events].slice(0, this.maxEvents);
      this.eventCount += produced.length;
    }
    this.state =
      fused.presence === 'missing'
        ? `missing:${this.adapter.getState()}`
        : fused.presence === 'present'
          ? `tracking:${this.adapter.getState()}`
          : `waiting:${this.adapter.getState()}`;
    this.onUpdate?.();
    return produced;
  }

  getSnapshot(): PerceptionEngineSnapshot {
    return {
      state: this.state,
      current: this.current,
      events: [...this.events],
      eventCount: this.eventCount,
      framesProcessed: this.framesProcessed,
      framesDropped: this.framesDropped,
      trackerResets: this.trackerResets,
      lastFeatures: this.lastFeatures,
      rawDetections: [...this.rawDetections],
      rawPoseLandmarks: [...this.rawPoseLandmarks],
      model: this.model,
      delegate: this.delegate,
      inference: {
        poseMs: summarize(this.poseSeries),
        detectorMs: summarize(this.detectorSeries),
        totalMs: summarize(this.totalSeries),
      },
      eventLogLimited: this.eventCount > this.events.length ? this.eventCount - this.events.length : 0,
    };
  }

  dispose(): void {
    this.current = null;
    this.events = [];
    this.rawDetections = [];
    this.rawPoseLandmarks = [];
  }
}
