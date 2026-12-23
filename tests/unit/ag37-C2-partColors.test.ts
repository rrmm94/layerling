import { describe, expect, it } from "vitest";
import { resolvedExportColor } from "@/lib/editorBooleans";
import type { WorkplaneShape } from "@/types/layerling";

/*
 * Round 37, point 27.1: a Multicolor group whose parts share one colour written in two cases (#ff0000 and #FF0000)
 * went to the file in the group's own colour, which the view hides behind its parts.
 */
function part(color: string, x: number): WorkplaneShape {
  return { id: `p${x}`, name: "Part", kind: "box", color, x, z: 0, size: 10, width: 10, depth: 10, height: 10, rotation: 0 } as WorkplaneShape;
}

describe("the colours of a group's parts compare as the file writers do", () => {
  it("gives a group of #ff0000 and #FF0000 parts their one colour, as first spelled", () => {
    const group = { ...part("#00ff00", 0), id: "g", kind: "group", multicolor: true, groupedShapes: [part("#ff0000", 0), part("#FF0000", 20)] } as WorkplaneShape;
    expect(resolvedExportColor(group)).toBe("#ff0000");
  });

  it("still gives the group's own colour when its parts differ", () => {
    const group = { ...part("#00ff00", 0), id: "g", kind: "group", multicolor: true, groupedShapes: [part("#ff0000", 0), part("#0000ff", 20)] } as WorkplaneShape;
    expect(resolvedExportColor(group)).toBe("#00ff00");
  });
});
