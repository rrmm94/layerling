import { describe, expect, it } from "vitest";
import {
  editorHistoryEntry,
  historyPlateChange,
  historyPlateLayoutChange,
  historyWithPlateChangesFolded,
  normalizeHistoryPlateChange,
  platesAcrossHistory,
  withHistoryPlateChange,
  workspaceAcrossHistory,
  type EditorHistoryEntry,
} from "@/lib/editorHistory";
import { plateCenterX, plateCenterZ, shapesAfterPlateResize } from "@/lib/buildPlates";
import { DEFAULT_WORKPLANE_WORKSPACE } from "@/lib/workplaneSettings";
import type { WorkplaneShape, WorkplaneWorkspaceSettings } from "@/types/layerling";

// Antigravity round 37, point 15: a step that puts the plates in other rows or makes them another size moves the bodies
// on the later plates; Undo has to put the rows and the size back with them, or the bodies land beside the plates.

function box(id: string, x: number, z = 0): WorkplaneShape {
  return {
    id, name: "box", kind: "box", color: "#12a4cc", x, z, elevation: 0, size: 20, width: 20, depth: 20, height: 20,
    rotation: 0, rotationX: 0, rotationZ: 0, locked: false, hidden: false,
  };
}

const three: WorkplaneWorkspaceSettings = { ...DEFAULT_WORKPLANE_WORKSPACE, plates: ["", "", ""] };
const twoPerRow: WorkplaneWorkspaceSettings = { ...three, platesPerRow: 2 };

describe("plate layout in the history (Antigravity round 37)", () => {
  it("a change of rows is a plate change of its own, kept with its layouts", () => {
    const change = historyPlateLayoutChange(three, twoPerRow);
    expect(change).toEqual({
      before: ["", "", ""],
      after: ["", "", ""],
      layoutBefore: { width: three.width, depth: three.depth },
      layoutAfter: { width: three.width, depth: three.depth, perRow: 2 },
    });
    // Stored and read back (a .lyl file, the project store).
    expect(normalizeHistoryPlateChange(JSON.parse(JSON.stringify(change)))).toEqual(change);
    // The same layout twice and the same names: no change.
    expect(historyPlateLayoutChange(three, { ...three })).toBeUndefined();
    // Bad layouts are dropped; the names alone decide then.
    expect(normalizeHistoryPlateChange({ before: [], after: [], layoutBefore: { width: -1, depth: 2 }, layoutAfter: { width: 3, depth: 2 } })).toBeUndefined();
  });

  it("Undo of the step puts the rows back, and the body lies on plate 3 again", () => {
    const body = box("b", plateCenterX(three, 2), plateCenterZ(three, 2));
    const moved = shapesAfterPlateResize(three, twoPerRow, [body]);
    // Third plate now stands in the second row.
    expect(moved[0].x).toBeCloseTo(plateCenterX(twoPerRow, 2));
    expect(moved[0].z).toBeCloseTo(plateCenterZ(twoPerRow, 2));
    const entries: EditorHistoryEntry[] = [
      editorHistoryEntry([body], []),
      withHistoryPlateChange(editorHistoryEntry(moved, []), historyPlateLayoutChange(three, twoPerRow)),
    ];
    const back = workspaceAcrossHistory(entries, 1, 0, twoPerRow);
    expect(back.platesPerRow).toBeUndefined();
    // The body of state 0 lies on the third plate of the workspace Undo gives back.
    expect(plateCenterX(back, 2)).toBeCloseTo(entries[0].shapes[0].x);
    expect(plateCenterZ(back, 2)).toBeCloseTo(entries[0].shapes[0].z);
    const again = workspaceAcrossHistory(entries, 0, 1, back);
    expect(again.platesPerRow).toBe(2);
    expect(platesAcrossHistory(entries, 1, 0, twoPerRow.plates).layout).toEqual({ width: three.width, depth: three.depth });
  });

  it("another plate size goes back too", () => {
    const larger = { ...three, width: three.width + 100, depth: three.depth + 50 };
    const entries: EditorHistoryEntry[] = [
      editorHistoryEntry([], []),
      withHistoryPlateChange(editorHistoryEntry([box("a", 0)], []), historyPlateLayoutChange(three, larger)),
    ];
    const back = workspaceAcrossHistory(entries, 1, 0, larger);
    expect([back.width, back.depth]).toEqual([three.width, three.depth]);
  });

  it("steps that only rename plates leave the layout alone", () => {
    const entries: EditorHistoryEntry[] = [
      editorHistoryEntry([], []),
      withHistoryPlateChange(editorHistoryEntry([box("a", 0)], []), historyPlateChange(["", ""], ["", "", ""])),
    ];
    const back = workspaceAcrossHistory(entries, 1, 0, twoPerRow);
    expect(back.plates).toEqual(["", ""]);
    expect(back.platesPerRow).toBe(2);
    expect(back.width).toBe(twoPerRow.width);
  });

  it("deleting the step from the history carries its layout to the next step", () => {
    const entries: EditorHistoryEntry[] = [
      editorHistoryEntry([], []),
      withHistoryPlateChange(editorHistoryEntry([box("a", 0)], []), historyPlateLayoutChange(three, twoPerRow)),
      editorHistoryEntry([box("a", 5)], []),
    ];
    const folded = historyWithPlateChangesFolded(entries, [1]);
    expect(folded[2].plateChange?.layoutBefore).toEqual({ width: three.width, depth: three.depth });
    expect(folded[2].plateChange?.layoutAfter?.perRow).toBe(2);
  });
});
