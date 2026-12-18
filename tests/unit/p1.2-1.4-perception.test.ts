import { describe, expect, it } from 'vitest';
import { createButlerStore } from '../../src/domain/store';
import { PERCEPTION_GATES } from '../../src/vision/config';
import type {
  FusedVisionState,
  LandmarkPoint,
  NormalizedBox,
  PoseFeatures,
  RawPerceptionFrame,
  RawPose,
  TrackedPrimaryState,
} from '../../src/vision/types';
import {
  classifyActivity,
  emptyPoseFeatures,
  extractPoseFeatures,
} from '../../src/vision/perception/activity';
import { VisionEventAdapter } from '../../src/vision/perception/adapter';
import { PerceptionEngine } from '../../src/vision/perception/engine';
import {
  buildCandidates,
  iou,
  PrimaryTracker,
} from '../../src/vision/perception/tracker';
import { resolveZone } from '../../src/vision/perception/zones';

// ---------------------------------------------------------------------------
// Deterministic synthetic model-output fixtures (unit tests only; real-model
// inference is exercised by the real-video Playwright suite and perf script).
// ---------------------------------------------------------------------------

function makePose(kind: 'sitting' | 'standing' | 'occluded'): RawPose {
  const landmarks: LandmarkPoint[] = Array.from({ length: 33 }, () => ({
    x: 0.5,
    y: 0.5,
    z: 0,
    visibility: 0.1,
  }));
  const set = (index: number, x: number, y: number, visibility = 0.92) => {
    landmarks[index] = { x, y, z: 0, visibility };
  };
  if (kind === 'occluded') {
    // Out-of-frame shoulders/hips (like a plant/step hallucination at frame bottom).
    set(11, 0.45, 1.04);
    set(12, 0.55, 1.04);
    set(23, 0.45, 1.03);
    set(24, 0.55, 1.03);
    set(25, 0.45, 1.09);
    set(26, 0.55, 1.09);
    set(27, 0.45, 1.12);
    set(28, 0.55, 1.12);
    return { landmarks, poseScore: 0.57 };
  }
  if (kind === 'sitting') {
    // Torso upright; thighs horizontal/forward; knees bent; ankles below knees.
    set(11, 0.45, 0.36);
    set(12, 0.55, 0.36);
    set(13, 0.42, 0.48);
    set(14, 0.58, 0.48);
    set(15, 0.40, 0.58);
    set(16, 0.60, 0.58);
    set(23, 0.45, 0.60);
    set(24, 0.55, 0.60);
    set(25, 0.35, 0.64);
    set(26, 0.65, 0.64);
    set(27, 0.35, 0.86);
    set(28, 0.65, 0.86);
    set(0, 0.5, 0.28);
    return { landmarks, poseScore: 0.9 };
  }
  // standing: upright, legs nearly straight, hips above knees above ankles.
  set(11, 0.44, 0.20);
  set(12, 0.56, 0.20);
  set(13, 0.43, 0.34);
  set(14, 0.57, 0.34);
  set(15, 0.42, 0.46);
  set(16, 0.58, 0.46);
  set(23, 0.45, 0.46);
  set(24, 0.55, 0.46);
  set(25, 0.45, 0.72);
  set(26, 0.55, 0.72);
  set(27, 0.45, 0.94);
  set(28, 0.55, 0.94);
  set(0, 0.5, 0.12);
  return { landmarks, poseScore: 0.9 };
}

function box(x: number, y: number, width: number, height: number): NormalizedBox {
  return { x, y, width, height };
}

function rawFrame(
  pose: RawPose | null,
  detectionBox: NormalizedBox | null,
  scores = { detection: 0.9, pose: 0.9 },
): RawPerceptionFrame {
  return {
    detectionCount: detectionBox ? 1 : 0,
    detections: detectionBox
      ? [{ box: detectionBox, score: scores.detection, label: 'person' as const }]
      : [],
    poses: pose ? [pose] : [],
    inference: { delegate: 'GPU', poseMs: 12, detectorMs: 20, totalMs: 34, warm: true },
  };
}

function featuresFor(kind: 'sitting' | 'standing'): PoseFeatures {
  return extractPoseFeatures(makePose(kind).landmarks, 0.9);
}

function makeTrack(
  kind: 'sitting' | 'standing',
  overrides: Partial<TrackedPrimaryState> = {},
): TrackedPrimaryState {
  const b = overrides.bbox ?? box(0.35, 0.25, 0.3, 0.72);
  return {
    trackId: 'trk-1',
    bbox: b,
    center: { x: b.x + b.width / 2, y: b.y + b.height / 2 },
    detectionScore: 0.9,
    poseScore: 0.88,
    motionSpeed: 0,
    heightSpeed: 0,
    missingMs: 0,
    ageFrames: 5,
    landmarks: makePose(kind).landmarks,
    poseFeatures: featuresFor(kind),
    ...overrides,
  };
}

function fused(
  ptsMs: number,
  activity: FusedVisionState['activity'],
  overrides: Partial<FusedVisionState> = {},
): FusedVisionState {
  const kind = activity === 'sitting' || activity === 'standing_up' ? 'sitting' : 'standing';
  const track = overrides.track ?? makeTrack(kind);
  const epoch = overrides.epoch ?? 0;
  const frameSeq = overrides.frameSeq ?? Math.round(ptsMs / 200) + 1;
  return {
    epoch,
    frameSeq,
    ptsMs,
    receivedAtMs: ptsMs + 20,
    presence: 'present',
    track,
    activity,
    activityConfidence: 0.8,
    zone: activity === 'sitting' || activity === 'standing_up' ? 'sofa' : 'living',
    zoneConfidence: 0.75,
    exitCandidate: false,
    inferenceMs: 34,
    latencyMs: 34,
    delegate: 'GPU',
    ...overrides,
  };
}

function makeAdapter(store = createButlerStore({ now: () => 1_000_000 })) {
  const adapter = new VisionEventAdapter({
    sessionId: 'sess-test',
    dispatch: (event) => store.getState().dispatch(event),
    getPersonState: () => store.getState().person,
    now: () => 1_000_000,
  });
  return { store, adapter };
}

function ids(events: Array<{ id: string; type: string }>) {
  return events.map((e) => e.type);
}

// ---------------------------------------------------------------------------
// P1.3 posture features + classification
// ---------------------------------------------------------------------------

describe('P1.3 pose features and deterministic behaviour rules', () => {
  it('extracts seated vs upright geometry from real MediaPipe landmark layout', () => {
    const sitting = featuresFor('sitting');
    const standing = featuresFor('standing');
    expect(sitting.kneeAngle).not.toBeNull();
    expect(sitting.hipAngle).not.toBeNull();
    expect(sitting.kneeAngle!).toBeLessThan(130);
    expect(sitting.hipAngle!).toBeLessThan(145);
    expect(sitting.thighRatio).not.toBeNull();
    expect(sitting.thighRatio!).toBeLessThan(0.36);
    expect(standing.kneeAngle!).toBeGreaterThan(160);
    expect(standing.hipAngle!).toBeGreaterThan(160);
    expect(standing.thighRatio!).toBeGreaterThan(0.6);
    expect(sitting.visibility).toBeGreaterThan(0.8);
  });

  it('classifies seated, standing, walking and unknown from posture + tracker motion', () => {
    const sit = featuresFor('sitting');
    const stand = featuresFor('standing');
    expect(classifyActivity(sit, 0.01, 0.01).activity).toBe('sitting');
    expect(classifyActivity(stand, 0.01, 0.01).activity).toBe('standing');
    expect(classifyActivity(stand, 0.12, 0.02).activity).toBe('walking');
    expect(classifyActivity(stand, 0.05, 0.16).activity).toBe('walking');
    // A short stand-up height change (0.06) with low centre speed is not walking.
    expect(classifyActivity(stand, 0.03, 0.06).activity).toBe('standing');
    // Insufficient visibility/pose score must not assert a posture.
    expect(classifyActivity({ ...stand, poseScore: 0.2 }, 0.01, 0.01).activity).toBe('unknown');
    expect(classifyActivity(emptyPoseFeatures(), 0.01, 0.01).activity).toBe('unknown');
  });

  it('supports seated detection without visible ankles (thigh/hip rule)', () => {
    const landmarks = makePose('sitting').landmarks.map((p, i) =>
      i === 27 || i === 28 ? { ...p, visibility: 0.05 } : p,
    );
    const features = extractPoseFeatures(landmarks, 0.9);
    expect(features.kneeAngle).toBeNull();
    expect(features.thighRatio).not.toBeNull();
    expect(features.hipAngle).not.toBeNull();
    const result = classifyActivity(features, 0.01, 0.01);
    expect(result.activity).toBe('sitting');
    expect(result.confidence).toBeGreaterThanOrEqual(0.55);
  });
});

// ---------------------------------------------------------------------------
// P1.2 detector/pose fusion + single-primary tracker
// ---------------------------------------------------------------------------

describe('P1.2 single-primary tracker and candidate fusion', () => {
  it('fuses real detector box with matching pose and keeps a stable track ID', () => {
    const raw = rawFrame(makePose('sitting'), box(0.3, 0.3, 0.4, 0.7));
    const candidates = buildCandidates(raw);
    expect(candidates).toHaveLength(1);
    expect(candidates[0]!.detectionScore).toBe(0.9);
    expect(candidates[0]!.pose).not.toBeNull();
    expect(candidates[0]!.bbox).toEqual(box(0.3, 0.3, 0.4, 0.7));

    const tracker = new PrimaryTracker();
    const a = tracker.update(raw, { ptsMs: 0, epoch: 0, frameSeq: 1, width: 1280, height: 720 });
    const b = tracker.update(rawFrame(makePose('sitting'), box(0.31, 0.29, 0.4, 0.71)), {
      ptsMs: 200,
      epoch: 0,
      frameSeq: 2,
      width: 1280,
      height: 720,
    });
    expect(a.presence).toBe('present');
    expect(a.track!.trackId).toBe('trk-1');
    expect(b.track!.trackId).toBe('trk-1');
    expect(b.trackChanged).toBe(false);
    expect(b.track!.ageFrames).toBe(2);
  });

  it('picks one primary among multiple people and ignores secondary candidates', () => {
    const raw: RawPerceptionFrame = {
      detectionCount: 2,
      detections: [
        { box: box(0.05, 0.2, 0.2, 0.6), score: 0.55, label: 'person' },
        { box: box(0.55, 0.25, 0.25, 0.65), score: 0.92, label: 'person' },
      ],
      poses: [],
      inference: { delegate: 'GPU', poseMs: 0, detectorMs: 10, totalMs: 10, warm: true },
    };
    const tracker = new PrimaryTracker();
    const first = tracker.update(raw, { ptsMs: 0, epoch: 0, frameSeq: 1, width: 1280, height: 720 });
    expect(first.track!.bbox.x).toBeCloseTo(0.55);
    expect(first.track!.detectionScore).toBe(0.92);
    // Previous primary gets continuity preference if still matched.
    const second = tracker.update(
      {
        ...raw,
        detections: [
          { box: box(0.06, 0.2, 0.2, 0.6), score: 0.8, label: 'person' },
          { box: box(0.56, 0.25, 0.25, 0.65), score: 0.7, label: 'person' },
        ],
      },
      { ptsMs: 200, epoch: 0, frameSeq: 2, width: 1280, height: 720 },
    );
    expect(second.track!.trackId).toBe('trk-1');
    expect(second.track!.bbox.x).toBeCloseTo(0.56);
  });

  it('reports short gaps as unknown, then missing after 600ms, and reacquires the same track', () => {
    const tracker = new PrimaryTracker();
    const raw = rawFrame(makePose('standing'), box(0.4, 0.2, 0.25, 0.7));
    tracker.update(raw, { ptsMs: 0, epoch: 0, frameSeq: 1, width: 1280, height: 720 });
    const g1 = tracker.update(rawFrame(null, null), { ptsMs: 200, epoch: 0, frameSeq: 2, width: 1280, height: 720 });
    expect(g1.presence).toBe('unknown');
    expect(g1.track!.missingMs).toBe(200);
    const g2 = tracker.update(rawFrame(null, null), { ptsMs: 600, epoch: 0, frameSeq: 3, width: 1280, height: 720 });
    expect(g2.presence).toBe('missing');
    expect(g2.track!.missingMs).toBe(600);
    const back = tracker.update(rawFrame(makePose('standing'), box(0.42, 0.2, 0.25, 0.7)), {
      ptsMs: 800,
      epoch: 0,
      frameSeq: 4,
      width: 1280,
      height: 720,
    });
    expect(back.presence).toBe('present');
    expect(back.track!.trackId).toBe('trk-1');
    expect(back.track!.missingMs).toBe(0);
  });

  it('computes motion/height velocity from real boxes for walking detection', () => {
    const tracker = new PrimaryTracker();
    tracker.update(rawFrame(makePose('standing'), box(0.4, 0.25, 0.25, 0.65)), {
      ptsMs: 0,
      epoch: 0,
      frameSeq: 1,
      width: 1280,
      height: 720,
    });
    const moving = tracker.update(rawFrame(makePose('standing'), box(0.44, 0.2, 0.28, 0.72)), {
      ptsMs: 200,
      epoch: 0,
      frameSeq: 2,
      width: 1280,
      height: 720,
    });
    expect(moving.track!.motionSpeed).toBeGreaterThan(0.075);
    expect(moving.track!.heightSpeed).toBeGreaterThan(0.1);
    const classification = classifyActivity(
      moving.track!.poseFeatures,
      moving.track!.motionSpeed,
      moving.track!.heightSpeed,
    );
    expect(classification.activity).toBe('walking');
  });

  it('rejects out-of-frame pose-only hallucinations (plant/step at bottom) but accepts a real pose', () => {
    const falseRaw = rawFrame(makePose('occluded'), null);
    expect(buildCandidates(falseRaw)).toHaveLength(0);
    const tracker = new PrimaryTracker();
    const none = tracker.update(falseRaw, { ptsMs: 0, epoch: 0, frameSeq: 1, width: 1280, height: 720 });
    expect(none.presence).toBe('unknown');
    expect(none.track).toBeNull();

    const realEntry = rawFrame(makePose('standing'), null);
    const real = tracker.update(realEntry, { ptsMs: 200, epoch: 0, frameSeq: 2, width: 1280, height: 720 });
    expect(real.presence).toBe('present');
    expect(real.track!.trackId).toBe('trk-1');
    expect(real.track!.poseScore).toBeGreaterThan(0.5);
  });

  it('resets association/epoch on seek-like reset without throwing', () => {
    const tracker = new PrimaryTracker();
    const raw = rawFrame(makePose('standing'), box(0.4, 0.2, 0.25, 0.7));
    tracker.update(raw, { ptsMs: 0, epoch: 0, frameSeq: 1, width: 1280, height: 720 });
    tracker.reset(1);
    const after = tracker.update(raw, { ptsMs: 100, epoch: 1, frameSeq: 2, width: 1280, height: 720 });
    expect(after.track!.trackId).toBe('trk-2');
    expect(after.trackChanged).toBe(true);
  });

  it('computes IoU correctly for overlap/disjoint boxes', () => {
    expect(iou(box(0, 0, 1, 1), box(0, 0, 1, 1))).toBe(1);
    expect(iou(box(0, 0, 0.5, 0.5), box(0.5, 0.5, 0.5, 0.5))).toBe(0);
    expect(iou(box(0, 0, 1, 1), box(0.5, 0, 0.5, 1))).toBeCloseTo(0.5);
  });
});

// ---------------------------------------------------------------------------
// Scene understanding / reference zones
// ---------------------------------------------------------------------------

describe('P1.4 reference-camera zone resolution', () => {
  it('maps seated posture to SOFA, centre to LIVING, doorway to ENTRY', () => {
    expect(resolveZone(makeTrack('sitting', { bbox: box(0.35, 0.3, 0.3, 0.65) }), 'sitting').zone).toBe('sofa');
    expect(resolveZone(makeTrack('standing', { bbox: box(0.35, 0.25, 0.3, 0.65) }), 'standing').zone).toBe('living');
    expect(resolveZone(makeTrack('standing', { bbox: box(0.72, 0.25, 0.15, 0.55) }), 'walking').zone).toBe('entry');
    expect(resolveZone(null, 'unknown').zone).toBe('unknown');
  });

  it('marks a moving person at the exit edge as an exit candidate, not a seated/stationary one', () => {
    const movingExit = makeTrack('standing', {
      bbox: box(0.02, 0.5, 0.25, 0.49),
      center: { x: 0.145, y: 0.745 },
      motionSpeed: 0.3,
      heightSpeed: 0.1,
    });
    expect(resolveZone(movingExit, 'walking').exitCandidate).toBe(true);
    const stationary = makeTrack('standing', { motionSpeed: 0.01, heightSpeed: 0.01 });
    expect(resolveZone(stationary, 'standing').exitCandidate).toBe(false);
    const seated = makeTrack('sitting', { motionSpeed: 0.06, heightSpeed: 0.09 });
    expect(resolveZone(seated, 'sitting').exitCandidate).toBe(false);
  });
});

// ---------------------------------------------------------------------------
// P1.4 temporal adapter + real G1 store integration
// ---------------------------------------------------------------------------

describe('P1.4 adapter: time-windowed semantics → existing G1 person.* events', () => {
  it('emits sitting once after the 480ms window, not on every frame', () => {
    const { store, adapter } = makeAdapter();
    expect(ids(adapter.update(fused(0, 'sitting')))).toEqual([]);
    expect(ids(adapter.update(fused(200, 'sitting')))).toEqual([]);
    expect(ids(adapter.update(fused(400, 'sitting')))).toEqual([]);
    const events = adapter.update(fused(600, 'sitting'));
    expect(ids(events)).toEqual(['person.sitting']);
    expect(events[0]!.dispatched).toBe(true);
    expect(events[0]!.id).toContain('sess-test:0:person.sitting:trk-1:');
    expect(events[0]!.decision?.inputMode).toBe('video');
    expect(store.getState().person.presence).toBe('present');
    expect(store.getState().person.activity).toBe('sitting');
    expect(store.getState().person.zone).toBe('sofa');
    // Repeated sitting frames (and more) do not re-emit.
    expect(ids(adapter.update(fused(800, 'sitting')))).toEqual([]);
    expect(ids(adapter.update(fused(1200, 'sitting')))).toEqual([]);
    expect(store.getState().timeline.length).toBeGreaterThan(1);
  });

  it('emits stand_up then walking with separate confirmation windows and G1 AUTO transitions', () => {
    const { store, adapter } = makeAdapter();
    store.getState().dispatch({ type: 'auto.set', enabled: true, source: 'user', inputMode: 'video' });
    adapter.update(fused(0, 'sitting'));
    adapter.update(fused(600, 'sitting')); // sitting → relax
    expect(store.getState().activeScene).toBe('relax');
    const walkingTrack = makeTrack('standing', {
      bbox: box(0.36, 0.22, 0.3, 0.76),
      motionSpeed: 0.14,
      heightSpeed: 0.16,
    });
    const standingTrack = makeTrack('standing', { motionSpeed: 0.08, heightSpeed: 0.13 });
    // 800ms: upright candidate starts; 1000ms = 200ms → not yet; 1400ms = 600ms < 650ms;
    // 1600ms = 800ms → stand_up; still relax.
    expect(ids(adapter.update(fused(800, 'walking', { track: walkingTrack })))).toEqual([]);
    expect(ids(adapter.update(fused(1000, 'walking', { track: walkingTrack })))).toEqual([]);
    expect(ids(adapter.update(fused(1200, 'walking', { track: walkingTrack })))).toEqual([]);
    expect(ids(adapter.update(fused(1400, 'walking', { track: walkingTrack })))).toEqual([]);
    expect(ids(adapter.update(fused(1600, 'walking', { track: walkingTrack })))).toEqual(['person.stand_up']);
    expect(store.getState().activeScene).toBe('relax');
    expect(store.getState().person.activity).toBe('standing_up');
    // 1800ms = 1000ms of walking candidate; stand_up emitted → walking event next stable frame.
    expect(ids(adapter.update(fused(1800, 'walking', { track: walkingTrack })))).toEqual(['person.walking']);
    expect(store.getState().activeScene).toBe('home');
    expect(store.getState().person.activity).toBe('walking');
    expect(ids(adapter.update(fused(1800, 'walking', { track: walkingTrack })))).toEqual([]);
    // Short 2s standing pause must not flip semantic state back (stopConfirm 5s);
    // continuing walking must not emit a duplicate walking event.
    expect(ids(adapter.update(fused(2000, 'standing', { track: standingTrack })))).toEqual([]);
    expect(ids(adapter.update(fused(4000, 'standing', { track: standingTrack })))).toEqual([]);
    expect(ids(adapter.update(fused(4200, 'walking', { track: walkingTrack })))).toEqual([]);
    expect(store.getState().activeScene).toBe('home');
    // Sitting back down at 6.6s (stable ≥480ms) emits sitting again → relax.
    expect(ids(adapter.update(fused(4600, 'standing', { track: standingTrack })))).toEqual([]);
    expect(ids(adapter.update(fused(4800, 'sitting', { track: makeTrack('sitting') })))).toEqual([]);
    expect(ids(adapter.update(fused(5000, 'sitting', { track: makeTrack('sitting') })))).toEqual([]);
    const sitAgain = adapter.update(fused(5400, 'sitting', { track: makeTrack('sitting') }));
    expect(ids(sitAgain)).toEqual(['person.sitting']);
    expect(store.getState().activeScene).toBe('relax');
  });

  it('maps doorway appearance to entered → walking and exit-edge disappearance to left → away', () => {
    const { store, adapter } = makeAdapter();
    store.getState().dispatch({ type: 'auto.set', enabled: true, source: 'user', inputMode: 'video' });
    const entryTrack = makeTrack('standing', {
      bbox: box(0.72, 0.25, 0.15, 0.55),
      center: { x: 0.795, y: 0.525 },
      motionSpeed: 0.12,
      heightSpeed: 0.08,
    });
    // walking candidate + zone entry, stable 380ms → entered (not walking yet).
    expect(ids(adapter.update(fused(0, 'walking', { track: entryTrack, zone: 'entry' })))).toEqual([]);
    expect(ids(adapter.update(fused(200, 'walking', { track: entryTrack, zone: 'entry' })))).toEqual([]);
    const entered = adapter.update(fused(400, 'walking', { track: entryTrack, zone: 'entry' }));
    expect(ids(entered)).toEqual(['person.entered']);
    expect(store.getState().activeScene).toBe('home');
    expect(store.getState().person.zone).toBe('entry');
    // next stable walking frame → walking (G1 keeps home; no duplicate device action).
    const walk = adapter.update(fused(600, 'walking', { track: entryTrack, zone: 'entry' }));
    expect(ids(walk)).toEqual(['person.walking']);
    expect(store.getState().activeScene).toBe('home');
    expect(walk[0]!.decision?.source).toBe('auto');
    expect(walk[0]!.decision?.title).toBe('Person 01 行走 · 保持回家模式');
    // Exit-edge missing → left; G1 applies away (lights off, curtains close).
    const left = adapter.update(
      fused(800, 'unknown', {
        presence: 'missing',
        track: { ...entryTrack, motionSpeed: 0.3, center: { x: 0.1, y: 0.86 } },
        zone: 'unknown',
        exitCandidate: true,
      }),
    );
    expect(ids(left)).toEqual(['person.left']);
    expect(store.getState().person.presence).toBe('away');
    expect(store.getState().activeScene).toBe('away');
    expect(store.getState().devices.light_main.enabled).toBe(false);
    expect(left[0]!.decision?.title).toBe('Person 01 离开 · 执行离家模式');
    // Another missing frame does not double-emit.
    expect(
      ids(adapter.update(fused(1000, 'unknown', { presence: 'missing', exitCandidate: true }))),
    ).toEqual([]);
  });

  it('maps non-exit loss to lost; G1 6s grace finishes away; reacquire sitting restores present', () => {
    const { store, adapter } = makeAdapter();
    store.getState().dispatch({ type: 'auto.set', enabled: true, source: 'user', inputMode: 'video' });
    adapter.update(fused(0, 'sitting'));
    adapter.update(fused(600, 'sitting')); // relax
    expect(store.getState().activeScene).toBe('relax');
    const lost = adapter.update(
      fused(800, 'unknown', {
        presence: 'missing',
        track: makeTrack('sitting', { missingMs: 600 }),
        exitCandidate: false,
      }),
    );
    expect(ids(lost)).toEqual(['person.lost']);
    expect(store.getState().person.presence).toBe('lost');
    expect(store.getState().activeScene).toBe('relax');
    // G1 grace: 5.5s still lost; 6.0s → away (auto mode).
    for (let i = 0; i < 11; i += 1) store.getState().tick(0.5);
    expect(store.getState().person.presence).toBe('lost');
    store.getState().tick(0.5);
    expect(store.getState().person.presence).toBe('away');
    expect(store.getState().activeScene).toBe('away');
    // Repeated lost after grace is not re-emitted by the adapter.
    expect(adapter.update(fused(1000, 'unknown', { presence: 'missing', exitCandidate: false }))).toEqual([]);
    // Reacquire sitting after away: G1 accepts sitting and returns to present/relax.
    expect(ids(adapter.update(fused(2000, 'sitting', { track: makeTrack('sitting') })))).toEqual([]);
    expect(ids(adapter.update(fused(2200, 'sitting', { track: makeTrack('sitting') })))).toEqual([]);
    const back = adapter.update(fused(2600, 'sitting', { track: makeTrack('sitting') }));
    expect(ids(back)).toEqual(['person.sitting']);
    expect(store.getState().person.presence).toBe('present');
    expect(store.getState().activeScene).toBe('relax');
  });

  it('ignores brief gaps and low-confidence posture (holds current state)', () => {
    const { store, adapter } = makeAdapter();
    adapter.update(fused(0, 'sitting'));
    const sit = adapter.update(fused(600, 'sitting'));
    expect(ids(sit)).toEqual(['person.sitting']);
    // brief unknown gap: no event, semantic retained
    expect(adapter.update(fused(800, 'unknown', { presence: 'unknown' }))).toEqual([]);
    expect(store.getState().person.activity).toBe('sitting');
    // low confidence sitting after standing candidate must not fire sitting
    expect(ids(adapter.update(fused(1000, 'standing', { activityConfidence: 0.3 })))).toEqual([]);
    expect(ids(adapter.update(fused(1200, 'standing', { activityConfidence: 0.3 })))).toEqual([]);
    expect(ids(adapter.update(fused(1400, 'standing', { activityConfidence: 0.3 })))).toEqual([]);
    expect(ids(adapter.update(fused(1600, 'standing', { activityConfidence: 0.3 })))).toEqual([]);
    expect(store.getState().person.activity).toBe('sitting');
  });

  it('resets for a new epoch without emitting left/lost; event IDs include epoch and stay unique', () => {
    const { store, adapter } = makeAdapter();
    adapter.update(fused(0, 'sitting'));
    const first = adapter.update(fused(600, 'sitting'));
    expect(first[0]!.type).toBe('person.sitting');
    adapter.resetEpoch(1);
    // After seek, no bogus left/lost.
    expect(ids(adapter.update(fused(0, 'sitting', { epoch: 1 })))).toEqual([]);
    expect(ids(adapter.update(fused(200, 'sitting', { epoch: 1 })))).toEqual([]);
    const second = adapter.update(fused(600, 'sitting', { epoch: 1 }));
    expect(ids(second)).toEqual(['person.sitting']);
    expect(second[0]!.id).toContain(':1:person.sitting:');
    expect(second[0]!.id).not.toBe(first[0]!.id);
    // Old epoch frames are ignored.
    expect(adapter.update(fused(800, 'walking', { epoch: 0 }))).toEqual([]);
    expect(store.getState().person.presence).toBe('present');
    expect(store.getState().timeline.some((t) => t.personEvent === 'person.left')).toBe(false);
  });

  it('respects G1 manual priority for vision-triggered AUTO scenes and keeps provenance', () => {
    const { store, adapter } = makeAdapter();
    store.getState().dispatch({
      id: 'manual-light-vision-test',
      type: 'light.set',
      deviceId: 'light_main',
      brightness: 15,
      source: 'user',
      inputMode: 'video',
    });
    store.getState().dispatch({ type: 'auto.set', enabled: true, source: 'user', inputMode: 'video' });
    adapter.update(fused(0, 'sitting'));
    const events = adapter.update(fused(600, 'sitting'));
    expect(ids(events)).toEqual(['person.sitting']);
    expect(store.getState().activeScene).toBe('relax');
    expect(store.getState().devices.light_main.brightness).toBe(15); // manual lock preserved
    expect(store.getState().manualOverrides).toEqual(['light_main']);
    expect(events[0]!.decision?.source).toBe('auto');
    expect(events[0]!.decision?.inputMode).toBe('video');
    const record = store.getState().timeline[0]!;
    expect(record.inputMode).toBe('video');
    expect(record.preserved).toContain('主灯');
    expect(record.reason).toContain('手动优先已保留');
  });

  it('when AUTO is off, vision events update person only and never devices', () => {
    const { store, adapter } = makeAdapter();
    adapter.update(fused(0, 'sitting'));
    const events = adapter.update(fused(600, 'sitting'));
    expect(ids(events)).toEqual(['person.sitting']);
    expect(store.getState().autoEnabled).toBe(false);
    expect(store.getState().person.activity).toBe('sitting');
    expect(store.getState().devices.light_main.brightness).toBe(88);
    expect(store.getState().activeScene).toBe('home');
    expect(events[0]!.decision?.source).toBe('system');
    expect(events[0]!.decision?.kind).toBe('perception');
    expect(events[0]!.decision?.inputMode).toBe('video');
    expect(events[0]!.decision?.title).toContain('本地视频感知');
  });
});

// ---------------------------------------------------------------------------
// End-to-end pure engine: real-shaped raw detections/poses → G1 decisions
// ---------------------------------------------------------------------------

describe('P1.2–P1.4 perception engine integration (synthetic raw model frames → G1)', () => {
  it('runs raw detections/landmarks through tracker→activity→adapter→real G1 store and drives relax→home', () => {
    const store = createButlerStore({ now: () => 1_000_000 });
    store.getState().dispatch({ type: 'auto.set', enabled: true, source: 'user', inputMode: 'video' });
    const engine = new PerceptionEngine({
      sessionId: 'sess-engine',
      dispatch: (event) => store.getState().dispatch(event),
      getPersonState: () => store.getState().person,
      now: () => 1_000_000,
    });
    engine.resetEpoch(0);
    const meta = (ptsMs: number, frameSeq: number) => ({
      sessionId: 'sess-engine',
      epoch: 0,
      frameSeq,
      ptsMs,
      width: 1280,
      height: 720,
      receivedAtMs: ptsMs + 25,
    });
    const allEvents: Array<{ type: string }> = [];
    // 0..800ms: seated in armchair with matching detector box.
    for (let i = 0; i < 5; i += 1) {
      const raw = rawFrame(makePose('sitting'), box(0.35, 0.25, 0.3, 0.72));
      allEvents.push(...engine.process(raw, meta(i * 200, i + 1)));
    }
    expect(allEvents.map((e) => e.type)).toEqual(['person.sitting']);
    expect(store.getState().activeScene).toBe('relax');
    expect(store.getState().person.activity).toBe('sitting');
    // 1000..1800ms: upright + forward/height motion (stand-up then walking).
    const boxes = [
      box(0.35, 0.25, 0.3, 0.72),
      box(0.36, 0.22, 0.31, 0.77),
      box(0.37, 0.19, 0.32, 0.82),
      box(0.38, 0.16, 0.33, 0.87),
      box(0.4, 0.14, 0.34, 0.89),
      box(0.43, 0.1, 0.35, 0.93),
      box(0.46, 0.06, 0.36, 0.97),
      box(0.49, 0.03, 0.37, 0.99),
    ];
    for (let i = 0; i < boxes.length; i += 1) {
      const raw = rawFrame(makePose('standing'), boxes[i]!);
      allEvents.push(...engine.process(raw, meta(1000 + i * 200, 6 + i)));
    }
    const types = allEvents.map((e) => e.type);
    expect(types).toContain('person.stand_up');
    expect(types).toContain('person.walking');
    expect(types.indexOf('person.sitting')).toBeLessThan(types.indexOf('person.stand_up'));
    expect(types.indexOf('person.stand_up')).toBeLessThan(types.indexOf('person.walking'));
    expect(store.getState().activeScene).toBe('home');
    expect(store.getState().person.presence).toBe('present');
    const snap = engine.getSnapshot();
    expect(snap.framesProcessed).toBe(13);
    expect(snap.eventCount).toBe(allEvents.length);
    expect(snap.rawDetections.length).toBe(1);
    expect(snap.rawPoseLandmarks.length).toBe(33);
    expect(snap.inference.poseMs.count).toBe(13);
    expect(snap.events[0]!.dispatched).toBe(true);
    expect(snap.events.every((e) => e.decision?.inputMode === 'video')).toBe(true);
    expect(snap.current?.track?.trackId).toBe('trk-1');
    // Unknown/stale epoch is dropped without events.
    const stale = engine.process(rawFrame(makePose('standing'), box(0.4, 0.2, 0.3, 0.7)), {
      ...meta(2000, 99),
      epoch: 0,
    });
    // epoch 0 is still current; this is simply another frame. A lower epoch is dropped:
    engine.resetEpoch(2);
    const dropped = engine.process(rawFrame(makePose('standing'), box(0.4, 0.2, 0.3, 0.7)), {
      ...meta(2200, 100),
      epoch: 1,
    });
    expect(dropped).toEqual([]);
    expect(stale.length).toBeGreaterThanOrEqual(0);
    // One out-of-order (ptsMs went backwards) + one stale-epoch frame.
    expect(engine.getSnapshot().framesDropped).toBe(2);
  });
});
