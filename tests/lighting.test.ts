import { describe, expect, it } from "vitest";
import { classifyLighting } from "../lib/pose/lighting";
import type { Landmark } from "../lib/signal/types";

function image(luma: (x: number, y: number) => number): ImageData {
  const width = 40;
  const height = 30;
  const data = new Uint8ClampedArray(width * height * 4);
  for (let y = 0; y < height; y++) {
    for (let x = 0; x < width; x++) {
      const v = luma(x / width, y / height);
      data.set([v, v, v, 255], (y * width + x) * 4);
    }
  }
  return { data, width, height, colorSpace: "srgb" };
}

describe("pre-test lighting", () => {
  it("warns about dim light even before a pose is visible", () => {
    expect(classifyLighting(image(() => 35), null)).toBe("dim");
  });

  it("warns about a bright background and a shadowed torso off center", () => {
    const pose: Landmark[] = [];
    pose[11] = { x: 0.17, y: 0.38, z: 0, visibility: 0.9 };
    pose[12] = { x: 0.26, y: 0.38, z: 0, visibility: 0.9 };
    pose[23] = { x: 0.17, y: 0.64, z: 0, visibility: 0.9 };
    pose[24] = { x: 0.26, y: 0.64, z: 0, visibility: 0.9 };
    const scene = image((x) => x < 0.3 ? 50 : 235);
    expect(classifyLighting(scene, pose)).toBe("backlit");
  });

  it("accepts a well-lit foreground next to a bright window", () => {
    expect(classifyLighting(image((x) => x > 0.7 ? 240 : 115), null)).toBe("ok");
  });
});
