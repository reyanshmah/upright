import { ALGO, LIGHTING } from "../signal/thresholds";
import { LM, type Landmark } from "../signal/types";

type LightingSample = "ok" | "dim" | "backlit";
export type LightingStatus = "checking" | "unavailable" | LightingSample;

function foreground(pose: Landmark[] | null) {
  const torso = [LM.leftShoulder, LM.rightShoulder, LM.leftHip, LM.rightHip]
    .map((i) => pose?.[i])
    .filter((p): p is Landmark => !!p && p.visibility >= ALGO.minVisibility && p.x >= 0 && p.x <= 1 && p.y >= 0 && p.y <= 1);
  if (torso.length < 3) return { left: 0.3, right: 0.7, top: 0.3, bottom: 0.7 };
  const xs = torso.map((p) => p.x);
  const ys = torso.map((p) => p.y);
  const pad = LIGHTING.torsoPadding;
  return {
    left: Math.min(...xs) - pad,
    right: Math.max(...xs) + pad,
    top: Math.min(...ys) - pad,
    bottom: Math.max(...ys) + pad,
  };
}

export function classifyLighting({ data, width, height }: ImageData, pose: Landmark[] | null): LightingSample {
  const { left, right, top, bottom } = foreground(pose);
  let sceneLight = 0;
  let foregroundLight = 0;
  let foregroundPixels = 0;
  let brightBackgroundPixels = 0;
  for (let y = 0; y < height; y++) {
    const row = (y + 0.5) / height;
    for (let x = 0; x < width; x++) {
      const i = (y * width + x) * 4;
      const luma = 0.2126 * data[i] + 0.7152 * data[i + 1] + 0.0722 * data[i + 2];
      sceneLight += luma;
      const col = (x + 0.5) / width;
      if (col >= left && col <= right && row >= top && row <= bottom) {
        foregroundLight += luma;
        foregroundPixels++;
      } else if (luma >= LIGHTING.brightPixel) {
        brightBackgroundPixels++;
      }
    }
  }

  const pixels = width * height;
  const mean = sceneLight / pixels;
  const foregroundMean = foregroundPixels ? foregroundLight / foregroundPixels : mean;
  if (
    foregroundMean < LIGHTING.shadowMean &&
    brightBackgroundPixels >= pixels * LIGHTING.minBrightBackgroundFraction
  ) return "backlit";
  return mean < LIGHTING.dimMean ? "dim" : "ok";
}

/** Keeps only the current reading and a tiny, reusable sampling canvas. */
export class LightingCheck {
  private context: CanvasRenderingContext2D | null = null;
  private lastSample = -Infinity;
  private candidate: LightingSample | null = null;
  private sampleCount = 0;
  status: LightingStatus = "checking";

  reset() {
    this.lastSample = -Infinity;
    this.candidate = null;
    this.sampleCount = 0;
    this.status = "checking";
  }

  update(video: HTMLVideoElement, pose: Landmark[] | null, t: number) {
    if (this.status === "unavailable" || t - this.lastSample < LIGHTING.sampleMs) return;
    this.lastSample = t;
    try {
      if (!this.context) {
        const canvas = document.createElement("canvas");
        canvas.width = 48;
        canvas.height = 36;
        this.context = canvas.getContext("2d", { willReadFrequently: true });
      }
      if (!this.context) {
        this.status = "unavailable";
        return;
      }
      const { width, height } = this.context.canvas;
      this.context.drawImage(video, 0, 0, width, height);
      const sample = classifyLighting(this.context.getImageData(0, 0, width, height), pose);
      this.context.clearRect(0, 0, width, height);
      if (sample !== this.candidate) {
        this.candidate = sample;
        this.sampleCount = 0;
      }
      if (++this.sampleCount >= LIGHTING.stableSamples) this.status = sample;
    } catch {
      this.status = "unavailable";
    }
  }
}
