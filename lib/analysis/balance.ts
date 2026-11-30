/**
 * Automatic CDC STEADI 4-Stage Balance Test (front view).
 *
 * CDC form: "If the patient can hold a position for 10 seconds without moving
 * their feet or needing support, go on to the next position. If not, STOP
 * the test." "An older adult who cannot hold the tandem stand for at least
 * 10 seconds is at increased risk of falling." Arms may move; feet may not.
 *
 * Front view geometry (normalized so it works at any distance):
 *   lateral = horizontal ankle separation / hip width
 *   lift    = vertical ankle difference / shank length
 * Feet side by side ~0.3-0.5, semi-tandem ~0.15-0.3, tandem ~0-0.15 hip widths;
 * standing on one foot lifts one ankle well above the other.
 * Stance checks are approximate; if the stance isn't recognized within a
 * grace period the hold starts anyway and is marked unverified.
 *
 * Movement is measured from the feet RELATIVE TO EACH OTHER (the gap between
 * them, in shank lengths), never from where they sit in the picture, so the
 * person holding the phone can move a little without ending a hold.
 */
import { OneEuroFilter } from "../signal/oneEuro";
import { LM, type Landmark, type LandmarkStream } from "../signal/types";
import { BALANCE } from "../signal/thresholds";

export type Stage = 1 | 2 | 3 | 4;
export const HOLD_S = 10;
const STANCE_STABLE_MS = 800;
const STANCE_GRACE_MS = 15_000;
const { settledRel: SETTLED_REL, settledMs: SETTLED_MS, changedRel: CHANGED_REL, oneFootLift: ONE_FOOT_LIFT } = BALANCE;
const { moveRel: MOVE_REL, moveMs: MOVE_MS, refMs: REF_MS, winMs: WIN_MS, footVis: FOOT_VIS, settleMs: SETTLE_MS, lostMs: LOST_MS, downLift: DOWN_LIFT, scaleWindow: SCALE_WINDOW } = BALANCE;

export interface FrontFeat {
  t: number;
  laVis: number;
  raVis: number;
  la: { x: number; y: number }; // left ankle px (smoothed)
  ra: { x: number; y: number };
  hipMidX: number;
  hipW: number;
  shank: number;
  lateral: number;
  lift: number;
  /** which ankle is higher (lifted) */
  lifted: "left" | "right";
  /**
   * Feet by POSITION, not by MediaPipe's left/right label (which can swap):
   * a = left-most in the image, b = right-most; planted = lower foot, up = higher foot.
   */
  a: { x: number; y: number; vis: number };
  b: { x: number; y: number; vis: number };
  planted: { x: number; y: number; vis: number };
  up: { x: number; y: number; vis: number };
}

function usable(p: Landmark | undefined) {
  return !!p && (p.visibility ?? 0) >= 0.3 && p.x > -0.02 && p.x < 1.02 && p.y > -0.02 && p.y < 1.02;
}

export class FrontFeatures {
  private f = {
    lax: new OneEuroFilter({ minCutoff: 1, beta: 0.005, dCutoff: 1 }),
    lay: new OneEuroFilter({ minCutoff: 1, beta: 0.005, dCutoff: 1 }),
    rax: new OneEuroFilter({ minCutoff: 1, beta: 0.005, dCutoff: 1 }),
    ray: new OneEuroFilter({ minCutoff: 1, beta: 0.005, dCutoff: 1 }),
    hx: new OneEuroFilter({ minCutoff: 1, beta: 0.005, dCutoff: 1 }),
  };
  private shanks: number[] = [];
  private hipWs: number[] = [];
  constructor(private w: number, private h: number) {}

  push(t: number, lms: Landmark[] | null): FrontFeat | null {
    if (!lms) return null;
    const need = [LM.leftHip, LM.rightHip, LM.leftKnee, LM.rightKnee, LM.leftAnkle, LM.rightAnkle];
    if (!need.every((i) => usable(lms[i]))) return null;
    const W = this.w, H = this.h, s = t / 1000;
    const px = (i: number) => ({ x: lms[i].x * W, y: lms[i].y * H });
    const lk = px(LM.leftKnee), rk = px(LM.rightKnee);
    const la0 = px(LM.leftAnkle), ra0 = px(LM.rightAnkle);
    const lh = px(LM.leftHip), rh = px(LM.rightHip);

    const med = (arr: number[], v: number) => {
      arr.push(v);
      if (arr.length > SCALE_WINDOW) arr.shift();
      const so = [...arr].sort((a, b) => a - b);
      return so[Math.floor(so.length / 2)];
    };
    const shank = med(this.shanks, (Math.hypot(lk.x - la0.x, lk.y - la0.y) + Math.hypot(rk.x - ra0.x, rk.y - ra0.y)) / 2);
    const hipW = med(this.hipWs, Math.abs(lh.x - rh.x));
    if (shank < BALANCE.minShankPx || hipW < BALANCE.minHipWPx) return null;

    const la = { x: this.f.lax.filter(la0.x, s), y: this.f.lay.filter(la0.y, s) };
    const ra = { x: this.f.rax.filter(ra0.x, s), y: this.f.ray.filter(ra0.y, s) };
    const hipMidX = this.f.hx.filter((lh.x + rh.x) / 2, s);
    const L = { ...la, vis: lms[LM.leftAnkle].visibility ?? 0 };
    const R = { ...ra, vis: lms[LM.rightAnkle].visibility ?? 0 };
    const [a, b] = L.x <= R.x ? [L, R] : [R, L];
    const [planted, up] = L.y >= R.y ? [L, R] : [R, L];
    return {
      t,
      a,
      b,
      planted,
      up,
      laVis: L.vis,
      raVis: R.vis,
      la,
      ra,
      hipMidX,
      hipW,
      shank,
      lateral: Math.abs(la.x - ra.x) / hipW,
      lift: Math.abs(la.y - ra.y) / shank,
      lifted: la.y < ra.y ? "left" : "right",
    };
  }
}

/** Does this frame look like the stance for this stage? (approximate) */
export function stanceMatches(stage: Stage, f: FrontFeat): boolean {
  const oneFoot = f.lift > ONE_FOOT_LIFT;
  if (stage === 4) return oneFoot;
  if (oneFoot) return false;
  if (stage === 1) return f.lateral >= 0.2;
  if (stage === 2) return f.lateral < 0.4;
  return f.lateral < 0.25; // tandem: feet in line
}

export type StageStatus = "idle" | "waitStance" | "holding" | "held" | "failed" | "lost";

export interface StageResult {
  stage: Stage;
  heldS: number;
  completed: boolean;
  stanceVerified: boolean;
  /** SD of hip-center sideways position during the hold, in hip widths. */
  sway: number | null;
}

/** Non-camera inputs, ordered relative to the frames already seen by the live detector. */
export type BalanceInput = { t: number; afterFrames: number } & (
  | { type: "stageStart"; stage: Stage }
  | { type: "tick" }
);

export function replayBalance(stream: LandmarkStream, inputs: BalanceInput[]): StageResult[] {
  const features = new FrontFeatures(stream.videoWidth, stream.videoHeight);
  const detector = new BalanceDetector();
  let next = 0;
  for (let i = 0; i <= stream.frames.length; i++) {
    while (inputs[next]?.afterFrames === i) {
      const input = inputs[next++];
      if (input.type === "stageStart") detector.startStage(input.stage, input.t);
      else detector.push(null, input.t);
    }
    const frame = stream.frames[i];
    if (frame) detector.push(features.push(frame.t, frame.landmarks), frame.t);
  }
  return detector.results;
}

export class BalanceDetector {
  stage: Stage = 1;
  status: StageStatus = "idle";
  private stageStartT = 0;
  private stableSince: number | null = null;
  private holdStartT = 0;
  private stanceVerified = false;
  private ref: ReturnType<typeof medianFeet> | null = null;
  private refFrames: FrontFeat[] = [];
  private recent: FrontFeat[] = [];
  private movedSince: number | null = null;
  private swayXs: number[] = [];
  private lastFeatT = 0;
  /** The previous position's foot gap, to see that they changed position. */
  private prevGap: { gapX: number; gapY: number } | null = null;
  /**
   * The previous position's ankle height difference (shank lengths). A phone held
   * above the feet sees the nearer foot lower in the picture (tandem: ~0.2), which
   * must not look like a lifted foot in position 4.
   */
  private prevLift = 0;
  private settleRestarts = 0;
  private stanceFrames: FrontFeat[] = [];
  heldS = 0;
  readonly results: StageResult[] = [];
  /** Stage start / hold start times, saved with the recording for replay. */
  readonly events: { t: number; type: "stageStart" | "holdStart" | "stageEnd"; stage: Stage }[] = [];

  startStage(stage: Stage, t: number) {
    this.stage = stage;
    this.status = "waitStance";
    this.stageStartT = t;
    this.stableSince = null;
    this.stanceFrames = [];
    this.ref = null;
    this.refFrames = [];
    this.recent = [];
    this.movedSince = null;
    this.swayXs = [];
    this.heldS = 0;
    this.settleRestarts = 0;
    this.lastFeatT = t;
    this.events.push({ t, type: "stageStart", stage });
  }

  push(f: FrontFeat | null, t: number): StageStatus {
    if (this.status !== "waitStance" && this.status !== "holding") return this.status;

    if (!f) {
      // Out of view: a camera problem, not a balance failure.
      if (t - this.lastFeatT > LOST_MS) this.status = "lost";
      return this.status;
    }
    this.lastFeatT = t;

    if (this.status === "waitStance") {
      const ok = this.inPosition(f, t);
      if (ok) this.stableSince ??= t;
      else this.stableSince = null;
      const stable = this.stableSince !== null && t - this.stableSince >= STANCE_STABLE_MS;
      const grace = t - this.stageStartT >= STANCE_GRACE_MS;
      if (stable || grace) {
        this.stanceVerified = stable;
        this.status = "holding";
        this.holdStartT = t;
        this.ref = null;
        this.refFrames = [];
        this.events.push({ t, type: "holdStart", stage: this.stage });
      }
      return this.status;
    }

    // Holding: feet must not move.
    this.heldS = (t - this.holdStartT) / 1000;
    // Sway = hips relative to the feet, so a moving phone doesn't count as wobble.
    this.swayXs.push((f.hipMidX - (f.a.x + f.b.x) / 2) / f.hipW);
    this.recent.push(f);
    while (this.recent.length && t - this.recent[0].t > WIN_MS) this.recent.shift();

    // Reference = median foot positions over the first 400 ms of the hold.
    if (!this.ref) {
      this.refFrames.push(f);
      if (t - this.holdStartT >= REF_MS) {
        this.ref = medianFeet(this.refFrames);
      }
      if (this.heldS >= HOLD_S) this.end(this.holdStartT + HOLD_S * 1000, true);
      return this.status;
    }

    const r = this.ref;
    const now = medianFeet(this.recent, r);
    let moved: boolean;
    if (this.stage === 4) {
      // The raised foot must not come back down (height difference between the feet).
      moved = f.a.vis >= FOOT_VIS && f.b.vis >= FOOT_VIS && now.lift < DOWN_LIFT + this.prevLift;
    } else {
      // The gap between the feet must not change: a phone that moves shifts both
      // feet together, a step changes the gap.
      const bothSeen = f.a.vis >= FOOT_VIS && f.b.vis >= FOOT_VIS;
      moved = bothSeen && Math.hypot(now.gapX - r.gapX, now.gapY - r.gapY) > MOVE_REL;
    }
    if (moved) {
      this.movedSince ??= t;
      if (t - this.movedSince >= MOVE_MS) {
        if (this.movedSince - this.holdStartT < SETTLE_MS && this.settleRestarts < BALANCE.maxSettleRestarts) {
          // Still settling into the position: restart the hold, don't fail (a few times only).
          this.settleRestarts++;
          this.holdStartT = t;
          this.heldS = 0;
          this.ref = null;
          this.refFrames = [];
          this.swayXs = [];
          this.movedSince = null;
          this.events.push({ t, type: "holdStart", stage: this.stage });
          return this.status;
        }
        this.end(this.movedSince, false);
        return this.status;
      }
    } else this.movedSince = null;

    if (this.heldS >= HOLD_S) this.end(this.holdStartT + HOLD_S * 1000, true);
    return this.status;
  }

  /**
   * Is the person in this stage's position? Works at any camera angle:
   * - position 4: one foot clearly off the floor;
   * - positions 1-3: both feet seen and settled; for 2-3, the gap between the
   *   feet changed from the previous position's (they moved a foot).
   * With no previous position to compare to, falls back to the front-view check.
   */
  private inPosition(f: FrontFeat, t: number): boolean {
    this.stanceFrames.push(f);
    while (this.stanceFrames.length && t - this.stanceFrames[0].t > SETTLED_MS) this.stanceFrames.shift();
    // Position 4: one foot clearly higher than it was in the previous position.
    if (this.stage === 4) return f.lift > ONE_FOOT_LIFT + this.prevLift;
    // No previous position to compare to (position 1, or a stage run on its own):
    // the original front-view check, which also works at 45 deg for feet side by side.
    if (!this.prevGap) return !(f.lift > ONE_FOOT_LIFT) && stanceMatches(this.stage, f);
    // Positions 2-3 are recognised by the feet having moved and settled, not by
    // their height difference: seen from above (a phone held at chest height) the
    // front foot of a tandem stance sits ~0.2 shank lower than the back foot.
    if (f.a.vis < FOOT_VIS || f.b.vis < FOOT_VIS) return false;
    // Settled = not drifting: the first and second halves of the window agree
    // (medians, so frame-to-frame jitter doesn't matter).
    const fr = this.stanceFrames;
    if (fr.length < 6 || t - fr[0].t < SETTLED_MS * 0.9) return false;
    const half = Math.floor(fr.length / 2);
    const gaps = alignedGaps(fr);
    const m1 = medianOf(gaps.slice(0, half)), m2 = medianOf(gaps.slice(half));
    if (Math.hypot(m1.gapX - m2.gapX, m1.gapY - m2.gapY) > SETTLED_REL) return false;
    const m = medianFeet(fr, this.prevGap);
    return Math.hypot(m.gapX - this.prevGap.gapX, m.gapY - this.prevGap.gapY) > CHANGED_REL;
  }

  private end(tEnd: number, completed: boolean) {
    const heldS = Math.max(0, Math.min(HOLD_S, (tEnd - this.holdStartT) / 1000));
    const xs = this.swayXs;
    let sway: number | null = null;
    if (xs.length >= BALANCE.minSwaySamples) {
      const m = xs.reduce((a, b) => a + b, 0) / xs.length;
      sway = Math.sqrt(xs.reduce((a, b) => a + (b - m) ** 2, 0) / xs.length);
    }
    this.heldS = heldS;
    if (this.ref) {
      this.prevGap = { gapX: this.ref.gapX, gapY: this.ref.gapY };
      this.prevLift = this.ref.lift;
    }
    this.results.push({ stage: this.stage, heldS, completed, stanceVerified: this.stanceVerified, sway });
    this.status = completed ? "held" : "failed";
    this.events.push({ t: tEnd, type: "stageEnd", stage: this.stage });
  }
}

type Gap = { gapX: number; gapY: number };

const medianNum = (xs: number[]) => {
  const s = [...xs].sort((a, b) => a - b);
  return s[Math.floor(s.length / 2)];
};

function medianOf(gaps: { x: number; y: number }[]): Gap {
  return { gapX: medianNum(gaps.map((g) => g.x)), gapY: medianNum(gaps.map((g) => g.y)) };
}

/**
 * The gap between the feet (b minus a, in each frame's own shank lengths), with
 * every frame pointing the same way. "a" is whichever foot is left-most, so when
 * the feet are nearly in line (tandem, seen from the front) a pixel of noise can
 * swap a and b and flip the gap's sign: that is the same stance, not a step.
 * Frames are turned to agree with `toward` (a known gap) or, without one, with the
 * main axis of the frames themselves.
 */
function alignedGaps(fs: FrontFeat[], toward?: Gap): { x: number; y: number }[] {
  const raw = fs.map((f) => ({ x: (f.b.x - f.a.x) / f.shank, y: (f.b.y - f.a.y) / f.shank }));
  let ax: number, ay: number;
  if (toward) {
    ax = toward.gapX;
    ay = toward.gapY;
  } else {
    const sxx = raw.reduce((a, g) => a + g.x * g.x, 0);
    const syy = raw.reduce((a, g) => a + g.y * g.y, 0);
    const sxy = raw.reduce((a, g) => a + g.x * g.y, 0);
    const th = 0.5 * Math.atan2(2 * sxy, sxx - syy);
    ax = Math.cos(th);
    ay = Math.sin(th);
    if (ax < 0 || (ax === 0 && ay < 0)) {
      ax = -ax;
      ay = -ay;
    }
  }
  return raw.map((g) => (g.x * ax + g.y * ay < 0 ? { x: -g.x, y: -g.y } : g));
}

function medianFeet(fs: FrontFeat[], toward?: Gap) {
  const pt = (pick: (f: FrontFeat) => { x: number; y: number }) => ({
    x: medianNum(fs.map((f) => pick(f).x)),
    y: medianNum(fs.map((f) => pick(f).y)),
  });
  const gap = medianOf(alignedGaps(fs, toward));
  return {
    a: pt((f) => f.a),
    b: pt((f) => f.b),
    planted: pt((f) => f.planted),
    up: pt((f) => f.up),
    // Each frame's own scale, so zooming in or out doesn't change these.
    lift: medianNum(fs.map((f) => Math.abs(f.planted.y - f.up.y) / f.shank)),
    gapX: gap.gapX,
    gapY: gap.gapY,
  };
}

/** CDC: cannot hold tandem (stage 3) for 10 s = increased fall risk. */
export function tandemHeld10(results: StageResult[]): boolean {
  return results.some((r) => r.stage === 3 && r.completed);
}
