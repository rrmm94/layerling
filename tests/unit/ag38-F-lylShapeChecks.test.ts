import { describe, expect, it } from "vitest";
import { editorHistoryEntry } from "@/lib/editorHistory";
import { exportLylProject, importLylProject } from "@/lib/lylProject";
import { DEFAULT_SNAP_GRID, DEFAULT_WORKPLANE_WORKSPACE } from "@/lib/workplaneSettings";
import type { WorkplaneShape } from "@/types/layerling";

// Antigravity round 38, point M11: a hinge's switches and names, a Hirth joint's and pulley's teeth and centre hole, checked on
// reading a design by type only (the geometry brings numbers within limits and reads unknown names as the default).

const shape = (kind: string, patch: Record<string, unknown> = {}) => ({
  id: "s", name: kind, kind, color: "#888888", x: 0, z: 0, size: 20, width: 20, depth: 20, height: 10, rotation: 0, ...patch,
}) as unknown as WorkplaneShape;

const save = (shapes: WorkplaneShape[]) => exportLylProject({
  projectId: "p", projectName: "Check", createdAt: 1_700_000_000_000, modifiedAt: 1_700_000_100_000, shapes,
  history: [editorHistoryEntry(shapes, [])], historyIndex: 0, assets: [], workspace: DEFAULT_WORKPLANE_WORKSPACE, snapGrid: DEFAULT_SNAP_GRID, placementElevation: 0,
});

const opens = async (kind: string, patch: Record<string, unknown>) => importLylProject(await save([shape(kind, patch)]));

describe("hinge settings on reading a design", () => {
  it("opens sound settings, and names it does not know (read as the default when built)", async () => {
    await expect(opens("hinge", { hingePinless: true, hingeScrewCountersink: false, hingeStyle: "snap", hingeLeafStyle: "raised", hingeScrewHead: "nut" })).resolves.toBeTruthy();
    await expect(opens("hinge", { hingeStyle: "somethingNew", hingeLeafStyle: "x", hingeScrewHead: "y" })).resolves.toBeTruthy();
  });

  it("refuses a value of the wrong type", async () => {
    await expect(opens("hinge", { hingePinless: "yes" })).rejects.toThrow("hingePinless must be true or false");
    await expect(opens("hinge", { hingeScrewCountersink: 1 })).rejects.toThrow("hingeScrewCountersink must be true or false");
    await expect(opens("hinge", { hingeStyle: 3 })).rejects.toThrow("hingeStyle must be a name");
    await expect(opens("hinge", { hingeScrewHead: {} })).rejects.toThrow("hingeScrewHead must be a name");
  });

  it("no longer checks hingePinless on a Gridfinity bin", async () => {
    await expect(opens("gridfinity", { hingePinless: "stray" })).resolves.toBeTruthy();
  });
});

describe("Hirth joint, pulley and gear centre hole on reading a design", () => {
  it("opens sound settings, null and a form it does not know", async () => {
    await expect(opens("hirth", { teeth: 24, toothSize: 2, centerHoleSize: 5, boreForm: "d", boreFlat: 4.5, boreClearance: 0.1, hirthSteepFlank: 60, hirthReverse: true })).resolves.toBeTruthy();
    await expect(opens("hirth", { teeth: 2000, hirthSteepFlank: null, boreForm: "hex" })).resolves.toBeTruthy();
    await expect(opens("pulley", { teeth: 20, centerHoleSize: 5, boreForm: "doubleD", boreFlat: null })).resolves.toBeTruthy();
  });

  it("refuses a value of the wrong type", async () => {
    await expect(opens("hirth", { teeth: "24" })).rejects.toThrow("teeth must be a finite number");
    await expect(opens("hirth", { hirthReverse: "no" })).rejects.toThrow("hirthReverse must be true or false");
    await expect(opens("pulley", { centerHoleSize: "5" })).rejects.toThrow("centerHoleSize must be a finite number");
    await expect(opens("pulley", { boreForm: 2 })).rejects.toThrow("boreForm must be a name");
    await expect(opens("gear", { teeth: 20, toothSize: 2, gearType: "spur", boreClearance: "0.1" })).rejects.toThrow("boreClearance must be a finite number");
  });
});
