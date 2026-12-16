import { promises as fs } from "node:fs";
import os from "node:os";
import path from "node:path";
import { afterEach, beforeEach, describe, expect, it } from "vitest";
import { GET, POST } from "@/app/api/shared-projects/route";
import { editorHistoryEntry } from "@/lib/editorHistory";
import { exportLylProject, importLylProject } from "@/lib/lylProject";
import { DEFAULT_SNAP_GRID, DEFAULT_WORKPLANE_WORKSPACE } from "@/lib/workplaneSettings";
import type { WorkplaneShape } from "@/types/layerling";

// Antigravity round 37, point 21: a copy whose name differs only in case, and a pulley's settings checked on reading.

const SHARED_PROJECTS_ENV = "LAYERLING_SHARED_PROJECTS_DIR";

describe("duplicating under the same name in another case (point 21.1)", () => {
  let root = "";
  let previous: string | undefined;

  beforeEach(async () => {
    previous = process.env[SHARED_PROJECTS_ENV];
    root = await fs.mkdtemp(path.join(os.tmpdir(), "layerling-ag37-copy-"));
    process.env[SHARED_PROJECTS_ENV] = root;
  });

  afterEach(async () => {
    if (previous === undefined) delete process.env[SHARED_PROJECTS_ENV];
    else process.env[SHARED_PROJECTS_ENV] = previous;
    await fs.rm(root, { recursive: true, force: true });
  });

  it("says the name is taken where the file system ignores case, and copies where it minds it", async () => {
    await fs.writeFile(path.join(root, "box.lyl"), "the original");
    const listing = await (await GET(new Request("http://localhost/api/shared-projects"))).json() as { projects: Array<{ fileName: string; revision: string }> };
    const project = listing.projects.find((candidate) => candidate.fileName === "box.lyl")!;
    const headers = new Headers({ Origin: "http://localhost", "If-Match": `"${project.revision}"` });
    const response = await POST(new Request(`http://localhost/api/shared-projects?${new URLSearchParams({ fileName: "box.lyl", copyTo: "Box" })}`, { method: "POST", headers }));
    const ignoresCase = await fs.stat(path.join(root, "BOX.LYL")).then(() => true, () => false);
    const payload = await response.json() as { error?: string };
    if (ignoresCase) {
      expect(response.status).toBe(409);
      expect(payload.error).toBe("A project of that name is already in that folder");
    } else {
      expect(response.status).toBe(201);
    }
    expect(await fs.readFile(path.join(root, "box.lyl"), "utf8")).toBe("the original");
    // No lock is left behind.
    expect((await fs.readdir(root)).filter((name) => name.endsWith(".lock"))).toEqual([]);
  });
});

describe("a pulley's settings on reading a design (point 21.2)", () => {
  const pulley = (patch: Record<string, unknown> = {}) => ({
    id: "p", name: "Pulley", kind: "pulley", color: "#888888", x: 0, z: 0, size: 20, width: 20, depth: 20, height: 10, rotation: 0,
    teeth: 20, pulleyGroove: "round", pulleyRopeDiameter: 4, pulleyBearing: "608", pulleyBearingCount: 1, pulleyThrustRing: false, ...patch,
  }) as unknown as WorkplaneShape;
  const save = (shapes: WorkplaneShape[]) => exportLylProject({
    projectId: "p", projectName: "Pulley", createdAt: 1_700_000_000_000, modifiedAt: 1_700_000_100_000, shapes,
    history: [editorHistoryEntry(shapes, [])], historyIndex: 0, assets: [], workspace: DEFAULT_WORKPLANE_WORKSPACE, snapGrid: DEFAULT_SNAP_GRID, placementElevation: 0,
  });

  it("opens a pulley with sound settings, and with a groove or bearing it does not know (read as the default when built)", async () => {
    const restored = await importLylProject(await save([pulley()]));
    expect(restored.shapes.find((shape) => shape.id === "p")?.pulleyRopeDiameter).toBe(4);
    await expect(importLylProject(await save([pulley({ pulleyBearing: "6002" })]))).resolves.toBeTruthy();
  });

  it("refuses settings of the wrong type", async () => {
    await expect(importLylProject(await save([pulley({ pulleyRopeDiameter: "4" })]))).rejects.toThrow("pulleyRopeDiameter must be a finite number");
    await expect(importLylProject(await save([pulley({ pulleyHubDiameter: {} })]))).rejects.toThrow("pulleyHubDiameter must be a finite number");
    await expect(importLylProject(await save([pulley({ pulleyThrustRing: "yes" })]))).rejects.toThrow("pulleyThrustRing must be a boolean");
    await expect(importLylProject(await save([pulley({ pulleyGroove: 3 })]))).rejects.toThrow("pulleyGroove must be a name");
  });
});

describe("the server picture's errors in the user's language (point 28.2)", () => {
  it("are read as the thumbnail could not be saved", async () => {
    const { localizedError } = await import("@/lib/userErrors");
    const { setLanguage, t } = await import("@/lib/i18n");
    await setLanguage("de", false);
    try {
      for (const text of ["Could not capture the current project preview", "Could not prepare the shared project thumbnail"]) {
        expect(localizedError(text)).toBe(t("error.thumbnailSave"));
      }
    } finally {
      await setLanguage("en", false);
    }
  });
});
