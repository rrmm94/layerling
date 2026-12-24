// @vitest-environment jsdom
import { beforeEach, describe, expect, it, vi } from "vitest";

/** Every login reloads the page, so each account starts with fresh modules and only localStorage is left. */
async function open(role: "admin" | "student", student: string | null) {
  vi.resetModules();
  const client = await import("@/lib/classroom/client");
  const { prepareClassroomEditor } = await import("@/lib/classroom/editorSetup");
  const mode = await import("@/lib/simpleMode");
  const profile = await import("@/lib/editorProfile");
  client.setClassroomWorkspace(student);
  prepareClassroomEditor(role);
  mode.setServerSimpleMode("on"); // what the start page does with LAYERLING_SIMPLE_MODE=true
  return { ...mode, shows: (id: string) => profile.profileToolVisible(profile.getEditorProfile(), id, false) };
}

describe("classroom editor setup", () => {
  beforeEach(() => window.localStorage.clear());

  it("starts simple, leaves the switch to the children and keeps the import", async () => {
    const ben = await open("student", "ben");
    expect(ben.getSimpleMode()).toBe(true);
    expect(ben.isSimpleModeFixed()).toBe(false);
    for (const id of ["import", "array", "offset"]) expect(ben.shows(id), id).toBe(true);
    expect(ben.shows("holePattern")).toBe(false);
    expect(ben.shows("loft")).toBe(false);
  });

  it("keeps the choice per account on a shared device", async () => {
    const ben = await open("student", "ben");
    ben.setSimpleMode(false);
    expect(ben.getSimpleMode()).toBe(false);
    expect((await open("student", "tim")).getSimpleMode()).toBe(true);
    expect((await open("admin", "ben")).getSimpleMode()).toBe(true);
    expect((await open("student", "ben")).getSimpleMode()).toBe(false);
  });
});
