import { beforeAll, describe, expect, it, vi } from "vitest";
import { fileURLToPath } from "node:url";
import { dirname, join } from "node:path";
import type { WorkplaneShape } from "@/types/layerling";

vi.mock("@/lib/brepKernel", async () => {
  const brep = await import("brepjs");
  const { OcctKernel } = await import("occt-wasm");
  const wasm = join(dirname(fileURLToPath(import.meta.resolve("occt-wasm"))), "occt-wasm.wasm");
  let ready: Promise<typeof brep> | null = null;
  let raw: Awaited<ReturnType<typeof OcctKernel.init>> | null = null;
  return {
    occtKernel: () => raw,
    dropOcctKernel: () => undefined,
    loadBrepWithOcct: () =>
      (ready ??= (async () => {
        const kernel = await OcctKernel.init({ wasm });
        raw = kernel;
        brep.registerKernel("occt-wasm", brep.OcctWasmAdapter.fromKernel(kernel));
        return brep;
      })()),
  };
});

let brep: typeof import("brepjs");
let exportShapesToStep: typeof import("@/lib/stepExport").exportShapesToStep;

beforeAll(async () => {
  brep = await import("brepjs");
  ({ exportShapesToStep } = await import("@/lib/stepExport"));
  const { loadBrepWithOcct } = await import("@/lib/brepKernel");
  await loadBrepWithOcct();
});

function shape(overrides: Partial<WorkplaneShape>): WorkplaneShape {
  return { id: Math.random().toString(36).slice(2), name: "Shape", kind: "box", color: "#0098c7", x: 0, z: 0, size: 10, width: 10, depth: 10, height: 10, rotation: 0, ...overrides } as WorkplaneShape;
}

/*
 * Round 37, point 12: a hole that takes a body away whole left an empty entry in the STEP file and was counted.
 */
describe("a body cut away whole leaves the STEP export (real OCCT kernel)", () => {
  it("refuses an export whose only body a hole takes away whole", async () => {
    const box = shape({ name: "Box" });
    const hole = shape({ name: "Hole", hole: true, width: 20, depth: 20, height: 20, elevation: -5 });
    await expect(exportShapesToStep([box, hole])).rejects.toThrow();
  });

  it("counts only the bodies left", async () => {
    const box = shape({ name: "Gone" });
    const kept = shape({ name: "Kept", x: 40 });
    const hole = shape({ name: "Hole", hole: true, width: 20, depth: 20, height: 20, elevation: -5 });
    const { blob, exportedCount } = await exportShapesToStep([box, kept, hole]);
    expect(exportedCount).toBe(1);
    const back = await brep.importSTEP(blob);
    if (!back.ok) throw new Error("the STEP file does not read back");
    expect(brep.measureVolume(back.value)).toMatchObject({ ok: true });
    const volume = brep.measureVolume(back.value);
    if (volume.ok) expect(volume.value).toBeCloseTo(1000, 0);
  });
});
