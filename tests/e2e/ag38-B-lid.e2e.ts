import { describe, expect, it } from "vitest";
import Module from "manifold-3d";
import { lidForSolid, normalizeLidOptions, sliderSlotDrop } from "@/lib/lidTool";

type Solid = { delete?: () => void };
type Kernel = Awaited<ReturnType<typeof Module>>;
type Body = ReturnType<Kernel["Manifold"]["cube"]>;

const SCENE_TO_UP = [1, 0, 0, 0, 0, 0, 1, 0, 0, -1, 0, 0, 0, 0, 0, 1];
const WIDTH = 80;
const DEPTH = 60;
const HEIGHT = 40;
const WALL = 2;

async function kernelReady() {
  const kernel = await Module();
  kernel.setup();
  return kernel;
}

function openBox(kernel: Kernel, keep: <T extends Solid>(value: T) => T) {
  const { Manifold } = kernel;
  const outer = keep(keep(Manifold.cube([WIDTH, DEPTH, HEIGHT], true)).translate([0, 0, HEIGHT / 2]));
  const inner = keep(keep(Manifold.cube([WIDTH - 2 * WALL, DEPTH - 2 * WALL, HEIGHT], true)).translate([0, 0, WALL + HEIGHT / 2]));
  return keep(keep(outer.subtract(inner)).rotate([-90, 0, 0]));
}

/** Antigravity round 38, points H4, H5 and N22 (lid tool). */
describe("round 38: slider rail, stacking foot on a turned cap, bolt keeper", () => {
  it("H4: the slider's slot stays where it was up to a play of 0.3 mm and moves down beyond, keeping 0.3 mm over it", () => {
    expect(sliderSlotDrop(0.15)).toBe(0);
    expect(sliderSlotDrop(0.3)).toBe(0);
    expect(sliderSlotDrop(0.5)).toBeCloseTo(0.4, 9);
    for (const g of [0.15, 0.3, 0.4, 0.45, 0.5]) {
      // Over the slot's deepest point: half the rail, less the slot's reach, plus the drop.
      expect(4.5 - (1.8 + g) - (1.8 + g) + sliderSlotDrop(g)).toBeGreaterThanOrEqual(0.3 - 1e-9);
    }
  });

  for (const g of [0.3, 0.5]) {
    it(`H4: at a play of ${g} mm the rail's top over the slot is whole, and the slider still locks and slides`, async () => {
      const kernel = await kernelReady();
      const created: Solid[] = [];
      const keep = <T extends Solid>(value: T) => (created.push(value), value);
      try {
        const box = openBox(kernel, keep);
        const options = normalizeLidOptions({ type: "plug", latches: 1, latchStyle: "slider", sliderPlay: g });
        expect(options.sliderPlay).toBe(g);
        const result = lidForSolid(kernel, box, options);
        if ("error" in result) throw new Error(JSON.stringify(result.error));
        const up = (solid: Body) => keep(solid.transform(SCENE_TO_UP as never));
        const rail = up(result.latch!.body);
        const railBox = rail.boundingBox();
        const zR1 = HEIGHT - 7 - g;
        // A slab 0.25 mm thick under the rail's top, over the slot's deepest point (1.7 mm or less out from the wall).
        const deepOut = 4 - (1.8 + g);
        const slab = keep(keep(kernel.Manifold.cube([railBox.max[0] - railBox.min[0] - 8, 0.3, 0.24])).translate([railBox.min[0] + 3, -DEPTH / 2 - deepOut - 0.15, zR1 - 0.25]));
        const common = keep(rail.intersect(slab));
        expect(common.volume()).toBeCloseTo(slab.volume(), 3);
        // The slider in its rail where it locks.
        const body = keep(up(box).add(rail));
        const turned = keep(up(result.lid).rotate([180, 0, 0]));
        const lidBox = turned.boundingBox();
        const lid = keep(turned.translate([-WIDTH / 2 - lidBox.min[0], -DEPTH / 2 - 4 - lidBox.min[1], HEIGHT + options.thickness - lidBox.max[2]]));
        const zR0 = zR1 - 9;
        const slider0 = keep(up(result.latch!.clips).rotate([-90, 0, 0]));
        const sliderBox = slider0.boundingBox();
        const slotMid = (zR0 + zR1) / 2 - sliderSlotDrop(g);
        const slider = keep(slider0.translate([-options.sliderWidth / 2 + 0.01 - sliderBox.min[0], -DEPTH / 2 - 4 - g - 3 - sliderBox.min[1], slotMid - 3.6 - sliderBox.min[2]]));
        const overlap = (a: Body, b: Body) => {
          const both = a.intersect(b);
          const volume = both.volume();
          both.delete();
          return volume;
        };
        expect(overlap(slider, body)).toBeLessThan(0.01);
        expect(overlap(slider, lid)).toBeLessThan(0.01);
        expect(overlap(slider, keep(lid.translate([0, 0, 1])))).toBeGreaterThan(1);
        const open = keep(slider.translate([result.latch!.travel!, 0, 0]));
        expect(overlap(open, body)).toBeLessThan(0.01);
        expect(overlap(open, keep(lid.translate([0, 0, 1])))).toBeLessThan(0.01);
      } finally {
        Array.from(new Set(created)).forEach((value) => value.delete?.());
      }
    });
  }

  for (const type of ["screw", "bayonet"] as const) {
    it(`H5: a stackable ${type} lid's foot reaches as low as its rim, whatever depth was left from another type`, async () => {
      const kernel = await kernelReady();
      const created: Solid[] = [];
      const keep = <T extends Solid>(value: T) => (created.push(value), value);
      try {
        const { Manifold } = kernel;
        const radius = 30;
        const outer = keep(Manifold.cylinder(HEIGHT, radius, radius, 128));
        const cavity = keep(keep(Manifold.cylinder(HEIGHT, radius - WALL, radius - WALL, 128)).translate([0, 0, WALL]));
        const body = keep(keep(outer.subtract(cavity)).rotate([-90, 0, 0]));
        const heights = [4, 15].map((depth) => {
          const result = lidForSolid(kernel, body, normalizeLidOptions({ type, thickness: 2, gap: 0.2, depth, stackTop: true }));
          if ("error" in result) throw new Error(JSON.stringify(result.error));
          keep(result.lid);
          const lidBox = result.lid.boundingBox();
          return lidBox.max[1] - lidBox.min[1];
        });
        expect(heights[1]).toBeCloseTo(heights[0], 6);
      } finally {
        Array.from(new Set(created)).forEach((value) => value.delete?.());
      }
    });
  }

  // N22 did not hold: the keeper's fixed 0.4 mm hole is a teardrop pointing down, so a bolt resting low in a 0.5 mm loose
  // bore still passes; this keeps it so.
  it("N22: with a bolt play of 0.5 mm a bolt resting low in its bore passes the keeper", async () => {
    const kernel = await kernelReady();
    const created: Solid[] = [];
    const keep = <T extends Solid>(value: T) => (created.push(value), value);
    try {
      const box = openBox(kernel, keep);
      const lidVolume = (boltPlay: number) => {
        const options = normalizeLidOptions({ type: "plug", latches: 1, latchStyle: "bolt", boltPlay });
        const result = lidForSolid(kernel, box, options);
        if ("error" in result) throw new Error(JSON.stringify(result.error));
        keep(result.lid);
        return { options, lid: result.lid };
      };
      // A bolt resting on the bottom of a 0.5 mm loose bore, pushed through where the keeper is: it meets nothing.
      const { options, lid } = lidVolume(0.5);
      const g = options.boltPlay;
      const rb = options.boltDiameter / 2;
      const rt = rb + g + 1.6;
      const up = (solid: Body) => keep(solid.transform(SCENE_TO_UP as never));
      const turnedLid = keep(up(lid).rotate([180, 0, 0]));
      const lidBox = turnedLid.boundingBox();
      const ay = -DEPTH / 2 - (rt - 0.4);
      const zc = HEIGHT - g - rt;
      const placed = keep(turnedLid.translate([-WIDTH / 2 - lidBox.min[0], ay - rt - lidBox.min[1], HEIGHT + options.thickness - lidBox.max[2]]));
      const rod = keep(keep(keep(kernel.Manifold.cylinder(WIDTH * 2, rb, rb, 96)).rotate([0, 90, 0])).translate([-WIDTH, ay, zc - g + 0.02]));
      const hit = keep(rod.intersect(placed));
      expect(hit.volume()).toBeLessThan(0.01);
      // The rod does pass through the keeper: one 0.5 mm thicker on the axis runs into it.
      const thick = keep(keep(keep(kernel.Manifold.cylinder(WIDTH * 2, rb + 0.5, rb + 0.5, 96)).rotate([0, 90, 0])).translate([-WIDTH, ay, zc]));
      const thickHit = keep(thick.intersect(placed));
      expect(thickHit.volume()).toBeGreaterThan(0.1);
    } finally {
      Array.from(new Set(created)).forEach((value) => value.delete?.());
    }
  });
});
