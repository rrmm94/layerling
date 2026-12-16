import { beforeAll, describe, expect, it } from "vitest";
import { fileURLToPath } from "node:url";
import { dirname, join } from "node:path";
import { OcctKernel } from "occt-wasm";
import { stepMatrixMirrors } from "@/lib/stepAssemblyImport";

/*
 * A mirrored instance in a STEP assembly (a left part placed as the mirror of the right, Antigravity round 38 H9): the
 * kernel's `located` puts the mirror on as a location and keeps the faces as they were, so the body reads inside out
 * (negative volume, triangles wound the wrong way round). `transform` rebuilds it the right way out.
 */

let kernel: Awaited<ReturnType<typeof OcctKernel.init>>;

beforeAll(async () => {
  const wasm = join(dirname(fileURLToPath(import.meta.resolve("occt-wasm"))), "occt-wasm.wasm");
  kernel = await OcctKernel.init({ wasm });
});

/** The signed volume of a triangle mesh (positive when its triangles are wound outward). */
function meshVolume(mesh: { positions: ArrayLike<number>; indices: ArrayLike<number> }) {
  let volume = 0;
  const p = mesh.positions;
  for (let index = 0; index < mesh.indices.length; index += 3) {
    const a = mesh.indices[index] * 3, b = mesh.indices[index + 1] * 3, c = mesh.indices[index + 2] * 3;
    volume += p[a] * (p[b + 1] * p[c + 2] - p[b + 2] * p[c + 1]) - p[a + 1] * (p[b] * p[c + 2] - p[b + 2] * p[c]) + p[a + 2] * (p[b] * p[c + 1] - p[b + 1] * p[c]);
  }
  return volume / 6;
}

const MIRROR_X = [-1, 0, 0, 5, 0, 1, 0, 0, 0, 0, 1, 0];

describe("mirrored STEP instance", () => {
  it("located keeps the faces inside out, transform does not", () => {
    const box = kernel.makeBox(10, 20, 30);
    const located = kernel.located(box, MIRROR_X);
    const transformed = kernel.transform(box, MIRROR_X);
    expect(kernel.getVolume(located)).toBeLessThan(0);
    expect(meshVolume(kernel.tessellate(located))).toBeLessThan(0);
    expect(kernel.getVolume(transformed)).toBeCloseTo(6000, 3);
    expect(meshVolume(kernel.tessellate(transformed))).toBeCloseTo(6000, 1);
  });

  it("tells a mirroring placement from a turn", () => {
    expect(stepMatrixMirrors(MIRROR_X)).toBe(true);
    expect(stepMatrixMirrors([1, 0, 0, 0, 0, 0, 1, 0, 0, -1, 0, 0])).toBe(false);
    expect(stepMatrixMirrors([1, 0, 0, 0, 0, 1, 0, 0, 0, 0, 1, 0])).toBe(false);
    expect(stepMatrixMirrors([1, 0, 0, 0, 0, 1, 0, 0, 0, 0, -1, 0])).toBe(true);
  });
});
