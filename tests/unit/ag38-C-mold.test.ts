import { describe, expect, it } from "vitest";
import Module from "manifold-3d";
import { MOLD_DEFAULTS, moldForSolid, normalizeMoldOptions } from "@/lib/moldTool";

/*
 * Molds, full check round 38 (Antigravity, points H7 and H8): a die made with "assembled" left over from a two-part mold
 * put its punch and its die into the same space, and the cone keys of a core mold were as deep as the key size asked for,
 * so on a low vessel their holes went through the sleeve.
 */

type Solid = { delete?: () => void };
const kernelPromise = (async () => {
  const manifold = await Module();
  manifold.setup();
  return manifold;
})();
type Kernel = Awaited<typeof kernelPromise>;
type Body = ReturnType<Kernel["Manifold"]["cube"]>;
type Keep = <S extends Solid>(value: S) => S;

async function withKernel<T>(run: (kernel: Kernel, keep: Keep) => T) {
  const kernel = await kernelPromise;
  const created: Solid[] = [];
  const keep = <S extends Solid>(value: S) => (created.push(value), value);
  try {
    return run(kernel, keep);
  } finally {
    created.forEach((value) => value.delete?.());
  }
}

/** A master given z up, as it stands in the scene (y up). */
const scene = (body: Body, keep: Keep) => keep(body.rotate([-90, 0, 0]));

function mold(kernel: Kernel, keep: Keep, body: Body, extra: Record<string, unknown>, layout = false) {
  const options = normalizeMoldOptions({ ...MOLD_DEFAULTS, sprue: false, vents: false, prySlots: false, shrinkage: 0, ...extra });
  const result = moldForSolid(kernel, scene(body, keep), options, layout);
  if (!("parts" in result)) throw new Error(result.error);
  result.parts.forEach(({ solid }) => keep(solid));
  return result;
}

/** A low open box: 40 x 40 outside, `tall` high, a 30 x 30 hollow from the top down to a 2 mm floor. */
function lowVessel(kernel: Kernel, keep: Keep, tall: number) {
  const outer = keep(kernel.Manifold.cube([40, 40, tall]));
  const inner = keep(keep(kernel.Manifold.cube([30, 30, tall])).translate([5, 5, 2]));
  return keep(outer.subtract(inner));
}

describe("molds, full check round 38", () => {
  it("lays a die's punch and die apart even when the output is left on assembled", async () => {
    await withKernel((kernel, keep) => {
      const body = keep(kernel.Manifold.cube([30, 20, 3]));
      const result = mold(kernel, keep, body, { kind: "die", output: "assembled" }, true);
      const punch = result.parts.find((part) => part.role === "punch")!.solid;
      const die = result.parts.find((part) => part.role === "die")!.solid;
      expect(keep(punch.intersect(die)).volume()).toBeLessThan(1e-6);
    });
  });

  it("keeps the core mold's key holes inside a low sleeve", async () => {
    await withKernel((kernel, keep) => {
      const settings = { kind: "core", wall: 5, keySize: 16, keyFit: 0.2 };
      const keyed = mold(kernel, keep, lowVessel(kernel, keep, 8), settings);
      const plain = mold(kernel, keep, lowVessel(kernel, keep, 8), { ...settings, keys: false });
      expect(keyed.keys).toBeGreaterThanOrEqual(4);
      // A hole through the sleeve's end is one more handle of the part.
      keyed.parts.forEach((part, index) => expect(part.solid.genus()).toBe(plain.parts[index].solid.genus()));
    });
  });

  it("still gives a core mold with room for them its four keys", async () => {
    await withKernel((kernel, keep) => {
      const result = mold(kernel, keep, lowVessel(kernel, keep, 30), { kind: "core", wall: 5, keySize: 8, keyFit: 0.2, shellSplit: false });
      expect(result.keys).toBe(4);
    });
  });
});
