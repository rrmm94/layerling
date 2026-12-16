import manifoldModule, { type ManifoldToplevel } from "manifold-3d";
import { beforeAll, describe, expect, it } from "vitest";
import { FACE_TOOL_POCKET_BITE } from "@/lib/faceTool";
import { faceToolPlan, sketchBodyFrame } from "@/lib/faceToolFrame";
import { exportMeshesToObj } from "@/lib/objExport";
import { normalizeTagBack } from "@/lib/tagBack";
import type { SketchProfile, WorkplaneShape } from "@/types/layerling";

function loop(prefix: string, corners: Array<[number, number]>): SketchProfile {
  const ids = corners.map((_, index) => `${prefix}${index}`);
  return {
    points: corners.map(([x, z], index) => ({ id: ids[index], x, z })),
    segments: ids.map((id, index) => ({ id: `${prefix}s${index}`, kind: "line" as const, startId: id, endId: ids[(index + 1) % ids.length] })),
  };
}

const square = loop("a", [[0, 0], [20, 0], [20, 10], [0, 10]]);
const opening = loop("h", [[8, 3], [8, 7], [12, 7], [12, 3]]);
const ring: SketchProfile = { points: [...square.points, ...opening.points], segments: [...square.segments, ...opening.segments] };

function body(overrides: Partial<WorkplaneShape> = {}): WorkplaneShape {
  return {
    id: "s", name: "Sketch extrusion", kind: "mesh", color: "#d41721", x: 30, z: 40, elevation: 0, size: 20,
    width: 20, depth: 10, height: 6, rotation: 0, locked: false, hidden: false,
    sketchProfile: square, sketchOperation: "extrude",
    ...overrides,
  } as WorkplaneShape;
}

const top = {
  workplane: { origin: { x: 30, y: 6, z: 40 }, normal: { x: 0, y: 1, z: 0 }, xAxis: { x: 1, y: 0, z: 0 }, zAxis: { x: 0, y: 0, z: 1 } },
  outline: { loops: [[{ u: -10, v: -5 }, { u: 10, v: -5 }, { u: 10, v: 5 }, { u: -10, v: 5 }]] },
  thickness: 6,
};

const span = (profile: SketchProfile, pick: (x: number) => boolean) => {
  const xs = profile.points.map((point) => point.x).filter(pick);
  return Math.max(...xs) - Math.min(...xs);
};

describe("face tool on a sketch body's top (Antigravity round 37, point 11)", () => {
  let runtime: ManifoldToplevel;
  beforeAll(async () => {
    runtime = await manifoldModule();
    runtime.setup();
  });

  it("grows a pocket that is not set in by the bite on a straight-sided sketch, openings shrunk, in the sketch's own frame", () => {
    const plan = faceToolPlan(runtime, body({ sketchProfile: ring }), top, { direction: "in", inset: 0, radius: 0, depth: 3 })!;
    expect(plan.profile.inset).toBeUndefined();
    expect(span(plan.profile, (x) => x < 5 || x > 15)).toBeCloseTo(20 + 2 * FACE_TOOL_POCKET_BITE, 6);
    expect(span(plan.profile, (x) => x > 5 && x < 15)).toBeCloseTo(4 - 2 * FACE_TOOL_POCKET_BITE, 6);
    // Still on the cap: it starts at the depth asked for.
    expect(plan.workplane.origin.y).toBeCloseTo(3, 9);
  });

  it("keeps the exact outline for a body going out and for a pocket that is set in", () => {
    const out = faceToolPlan(runtime, body(), top, { direction: "out", inset: 0, radius: 0, depth: 3 })!;
    expect(out.profile.points.map((point) => [point.x, point.z])).toEqual([[0, 0], [20, 0], [20, 10], [0, 10]]);
    const setIn = faceToolPlan(runtime, body(), top, { direction: "in", inset: 2, radius: 0, depth: 3 })!;
    expect(setIn.profile.inset).toEqual({ distance: 2, radius: 0 });
  });

  it("leaves a curved sketch's pocket on its exact outline", () => {
    const curved: SketchProfile = {
      ...square,
      points: square.points.map((point, index) => (index === 1 ? { ...point, handleOut: { x: 24, z: 3 } } : index === 2 ? { ...point, handleIn: { x: 24, z: 7 } } : point)),
      segments: square.segments.map((segment, index) => (index === 1 ? { ...segment, kind: "bezier" as const } : segment)),
    };
    const plan = faceToolPlan(runtime, body({ sketchProfile: curved }), top, { direction: "in", inset: 0, radius: 0, depth: 3 });
    expect(plan?.profile.points.length).toBe(4);
  });

  it("leaves a tag layer laid in flush or with back text to the face's triangles", () => {
    expect(sketchBodyFrame(body({ sketchProfile: { ...square, flush: { depth: 0.6, height: 0.6, layers: [] } as unknown as SketchProfile["flush"] } }))).toBeNull();
    expect(sketchBodyFrame(body({ sketchProfile: { ...square, back: { text: "AB", size: 4, depth: 0.6 } } }))).toBeNull();
    expect(sketchBodyFrame(body({ sketchProfile: { ...square, backFill: true } }))).toBeNull();
  });

  it("counts a silhouette by its outer outline: an island in its opening is no second area", () => {
    const island = loop("i", [[9, 4], [9, 6], [11, 6], [11, 4]]);
    const withIsland: SketchProfile = { points: [...ring.points, ...island.points], segments: [...ring.segments, ...island.segments] };
    expect(sketchBodyFrame(body({ sketchProfile: withIsland }))).toBeNull();
    expect(sketchBodyFrame(body({ sketchProfile: { ...withIsland, silhouette: true } }))).not.toBeNull();
    // Its pocket has no opening: the body has none either.
    const plan = faceToolPlan(runtime, body({ sketchProfile: { ...withIsland, silhouette: true } }), top, { direction: "in", inset: 0, radius: 0, depth: 3 })!;
    expect(plan.profile.points.length).toBe(4);
  });
});

describe("smaller export and tag fixes (Antigravity round 37, points 27.2, 27.3)", () => {
  it("writes a body name with a line break in it on one line", () => {
    const text = exportMeshesToObj([{ name: "Box\r\nv 1 2 3", vertices: [[0, 0, 0], [1, 0, 0], [0, 1, 0]], faces: [[0, 1, 2]] }]);
    expect(text).toContain("o Box v 1 2 3\n");
    expect(text.split("\n").filter((line) => line.startsWith("v ")).length).toBe(3);
    expect(exportMeshesToObj([{ name: " \n ", vertices: [[0, 0, 0], [1, 0, 0], [0, 1, 0]], faces: [[0, 1, 2]] }])).toContain("o shape\n");
  });

  it("keeps a back text's smaller fitted size only below the size it is given, as bounded", () => {
    expect(normalizeTagBack({ text: "AB", size: 25, depth: 0.8, fitted: 22 })).toMatchObject({ size: 20 });
    expect(normalizeTagBack({ text: "AB", size: 25, depth: 0.8, fitted: 22 })?.fitted).toBeUndefined();
    expect(normalizeTagBack({ text: "AB", size: 25, depth: 0.8, fitted: 12 })?.fitted).toBe(12);
  });
});
