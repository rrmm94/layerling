import { describe, expect, it } from "vitest";
import { sketchProfileWithArc } from "@/lib/sketchArc";
import { applySketchCorners } from "@/lib/sketchFilletChamfer";
import { changesLockedOutline } from "@/lib/sketchLock";
import { resizeSketchPoints, resizeSketchPointsToSize, type SelectionBounds } from "@/lib/sketchSelectionResize";
import type { SketchPoint, SketchProfile } from "@/types/layerling";

function boundsOf(points: SketchPoint[]): SelectionBounds {
  const xs = points.map((point) => point.x);
  const zs = points.map((point) => point.z);
  const minX = Math.min(...xs);
  const maxX = Math.max(...xs);
  const minZ = Math.min(...zs);
  const maxZ = Math.max(...zs);
  return { minX, maxX, minZ, maxZ, width: maxX - minX, depth: maxZ - minZ, cx: (minX + maxX) / 2, cz: (minZ + maxZ) / 2 };
}

describe("round 38 M18: a three-point arc at a locked corner", () => {
  it("leaves the locked point alone and starts the arc at a point of its own", () => {
    const profile: SketchProfile = {
      points: [{ id: "a", x: -10, z: 0, locked: true }, { id: "b", x: 10, z: 0 }],
      segments: [{ id: "ab", startId: "a", endId: "b", kind: "line" }],
    };
    const result = sketchProfileWithArc(profile, { x: -10, z: 0, pointId: "a" }, { x: 0, z: -10 }, { x: 10, z: 0, pointId: "b" })!;
    expect(result).not.toBeNull();
    expect(changesLockedOutline(profile, result.profile)).toBe(false);
    const a = result.profile.points.find((point) => point.id === "a")!;
    expect(a.handleIn).toBeUndefined();
    expect(a.handleOut).toBeUndefined();
    // A new point sits where the locked one is.
    expect(result.profile.points.some((point) => point.id !== "a" && Math.hypot(point.x + 10, point.z) < 1e-9)).toBe(true);
  });

  it("still joins a free end as before", () => {
    const profile: SketchProfile = {
      points: [{ id: "a", x: -10, z: 0 }, { id: "b", x: 10, z: 0 }],
      segments: [{ id: "ab", startId: "a", endId: "b", kind: "line" }],
    };
    const result = sketchProfileWithArc(profile, { x: -10, z: 0, pointId: "a" }, { x: 0, z: -10 }, { x: 10, z: 0, pointId: "b" })!;
    expect(result.profile.points).toHaveLength(3);
  });
});

describe("round 38 M19: corners treated together skip a locked corner", () => {
  const square = (): SketchProfile => ({
    points: [
      { id: "p1", x: 0, z: 0, mode: "corner", locked: true },
      { id: "p2", x: 20, z: 0, mode: "corner" },
      { id: "p3", x: 20, z: 20, mode: "corner" },
      { id: "p4", x: 0, z: 20, mode: "corner" },
    ],
    segments: [
      { id: "s1", startId: "p1", endId: "p2", kind: "line" },
      { id: "s2", startId: "p2", endId: "p3", kind: "line" },
      { id: "s3", startId: "p3", endId: "p4", kind: "line" },
      { id: "s4", startId: "p4", endId: "p1", kind: "line" },
    ],
  });
  let counter = 0;
  const idFactory = (prefix: string) => `${prefix}-${++counter}`;

  it("rounds the free corners and counts the locked one as skipped", () => {
    const profile = square();
    const result = applySketchCorners(profile, ["p1", "p2", "p3", "p4"], "fillet", 3, idFactory)!;
    expect(result.applied).toBe(3);
    expect(result.skipped).toBe(1);
    expect(changesLockedOutline(profile, result.profile)).toBe(false);
  });

  it("does nothing when only the locked corner is chosen", () => {
    expect(applySketchCorners(square(), ["p1"], "chamfer", 3, idFactory)).toBeNull();
  });
});

describe("round 38 N23: shrinking an almost flat selection with kept proportions", () => {
  // 20 mm tall, 0.0005 mm wide: more than FLAT, less than TINY.
  const points = (): SketchPoint[] => [
    { id: "a", x: 3, z: 0 },
    { id: "b", x: 3.0005, z: 20 },
  ];

  it("follows the corner handle down to half the size", () => {
    const source = points();
    const bounds = boundsOf(source);
    const next = resizeSketchPoints(source, bounds, "se", { x: bounds.maxX, z: 10 }, true);
    expect(next[1].z).toBeCloseTo(10, 6);
    expect(next[0].z).toBeCloseTo(0, 9);
  });

  it("takes a smaller typed height", () => {
    const source = points();
    const next = resizeSketchPointsToSize(source, boundsOf(source), "z", 5, true);
    expect(next[1].z - next[0].z).toBeCloseTo(5, 6);
  });

  it("still grows as before", () => {
    const source = points();
    const bounds = boundsOf(source);
    const next = resizeSketchPoints(source, bounds, "se", { x: bounds.maxX, z: 40 }, true);
    expect(next[1].z).toBeCloseTo(40, 6);
  });
});
