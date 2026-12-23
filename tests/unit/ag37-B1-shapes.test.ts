import { describe, expect, it } from "vitest";
import { MIN_PULLEY_WALL, pulleyMeasures } from "@/lib/pulleyGeometry";
import { normalizeScrewHoleShaft } from "@/lib/screwHoleGeometry";
import { tubeProfileRadii } from "@/lib/tubeProfile";
import type { WorkplaneShape } from "@/types/layerling";

describe("Antigravity round 37, shapes", () => {
  it("widens the hub round a single bearing seat cut through without a shoulder (point 2)", () => {
    const rope = pulleyMeasures({ kind: "pulley", pulleyGroove: "round", pulleyDiameter: 24, pulleyRopeDiameter: 4, pulleyFlange: 1.5, pulleyHubHeight: 0.5, pulleyHubDiameter: 12, pulleyBearing: "608", pulleyBearingCount: 1 } as WorkplaneShape);
    const gt2 = pulleyMeasures({ kind: "pulley", pulleyGroove: "gt2", teeth: 45, pulleyBeltWidth: 7.2, pulleyFlange: 0, pulleyHubHeight: 0.5, pulleyHubDiameter: 12, pulleyBearing: "608", pulleyBearingCount: 1 } as WorkplaneShape);
    for (const measures of [rope, gt2]) {
      if (measures.bearingFit !== "ok") continue;
      expect(measures.bearing).not.toBeNull();
      if (measures.bearing && !measures.bearing.hasShoulder && measures.hubHeight > 0) {
        expect(measures.hubRadius).toBeGreaterThanOrEqual(measures.bearing.seatRadius + MIN_PULLEY_WALL - 1e-9);
      }
    }
    // The GT2 case: no shoulder (7.7 mm body for a 7 mm bearing), and the hub now takes the seat.
    expect(gt2.bearingFit).toBe("ok");
    expect(gt2.bearing?.hasShoulder).toBe(false);
    expect(gt2.hubRadius).toBeGreaterThan(gt2.bearing!.seatRadius);
  });

  it("keeps a pulley whose bearing has a shoulder as it was (point 2)", () => {
    const measures = pulleyMeasures({ kind: "pulley", pulleyGroove: "gt2", teeth: 45, pulleyBeltWidth: 7.2, pulleyFlange: 1, pulleyHubHeight: 0.5, pulleyHubDiameter: 12, pulleyBearing: "608", pulleyBearingCount: 1 } as WorkplaneShape);
    expect(measures.bearing?.hasShoulder).toBe(true);
    expect(measures.hubRadius).toBeCloseTo(Math.max(6, measures.bearing!.throughRadius + MIN_PULLEY_WALL), 9);
  });

  it("keeps the opening of a tiny profiled tube inside its wall (point 19)", () => {
    const fit = (profile: "round" | "square" | "hexagon" | "octagon", inner: "round" | "square" | "hexagon" | "octagon", size: number, sides: number) => {
      const radii = tubeProfileRadii(profile, inner, size, 0.2, sides);
      const count = Math.max(12, Math.round(sides));
      const room = inner === profile ? radii.outer : profile === "round" ? (size / 2) * Math.cos(Math.PI / count) : size / 2;
      return { inner: radii.inner!, room };
    };
    for (const profile of ["round", "square", "hexagon", "octagon"] as const) {
      for (const inner of ["round", "square", "hexagon", "octagon"] as const) {
        for (const size of [0.2, 0.21, 0.25]) {
          const { inner: r, room } = fit(profile, inner, size, 12);
          expect(r, `${profile}/${inner} ${size}`).toBeLessThan(room);
        }
      }
    }
    // A normal tube is unchanged.
    expect(tubeProfileRadii("round", "square", 10, 1, 32).inner).toBeCloseTo(5 * Math.cos(Math.PI / 32) - 1, 9);
  });

  it("keeps a screw hole's shaft narrower than a tiny head (point 27.4)", () => {
    for (const head of [0.02, 0.05, 0.08, 0.1, 0.104]) {
      expect(normalizeScrewHoleShaft(3.4, head)).toBeLessThan(head);
    }
    expect(normalizeScrewHoleShaft(3.4, 6)).toBe(3.4);
    expect(normalizeScrewHoleShaft(0.01, 6)).toBe(0.1);
  });
});
