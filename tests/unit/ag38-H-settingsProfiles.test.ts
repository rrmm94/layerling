// @vitest-environment jsdom
import { act, createElement } from "react";
import { createRoot } from "react-dom/client";
import { afterEach, describe, expect, it } from "vitest";
import { WorkspaceProfiles } from "@/components/workplane/WorkspaceProfiles";
import { sectionSvgDocument, type SectionLoop } from "@/lib/sectionSvg";
import { buildSettingsFile, parseSettingsFile, settingsFileText, type BrowserSettings } from "@/lib/settingsFile";
import { DEFAULT_SNAP_GRID, DEFAULT_WORKPLANE_WORKSPACE, normalizeWorkspaceSettings } from "@/lib/workplaneSettings";
import { readWorkspaceProfiles, WORKSPACE_PROFILES_STORAGE_KEY, writeWorkspaceProfiles, type WorkspaceProfile } from "@/lib/workspaceProfiles";

(globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true;

afterEach(() => {
  document.body.innerHTML = "";
  window.localStorage.clear();
});

const profile = (name: string): WorkspaceProfile => ({ name, workspace: normalizeWorkspaceSettings(undefined), snap: DEFAULT_SNAP_GRID });

describe("Antigravity round 38, M10: the profile list follows an import in the same window", () => {
  it("shows the imported profiles and Remove keeps them", async () => {
    writeWorkspaceProfiles([profile("Alt")], window.localStorage);
    const host = document.createElement("div");
    document.body.append(host);
    const root = createRoot(host);
    await act(async () => {
      root.render(createElement(WorkspaceProfiles, {
        workspace: normalizeWorkspaceSettings(undefined),
        snap: DEFAULT_SNAP_GRID,
        suggestedName: null,
        onWorkspaceChange: () => undefined,
        onSnapChange: () => undefined,
      }));
    });
    // "Import settings" writes the file's profiles while the window is open.
    await act(async () => {
      writeWorkspaceProfiles([profile("Alt"), profile("Neu")], window.localStorage);
    });
    const select = host.querySelector("select")!;
    expect(Array.from(select.options).map((option) => option.value)).toEqual(["", "Alt", "Neu"]);
    await act(async () => {
      const setter = Object.getOwnPropertyDescriptor(HTMLSelectElement.prototype, "value")!.set!;
      setter.call(select, "Alt");
      select.dispatchEvent(new Event("change", { bubbles: true }));
    });
    await act(async () => {
      host.querySelector<HTMLButtonElement>(".workspace-profiles-remove")!.click();
    });
    expect(readWorkspaceProfiles(window.localStorage).map((entry) => entry.name)).toEqual(["Neu"]);
    await act(async () => root.unmount());
  });

  it("writing profiles tells the window", () => {
    let told = 0;
    const listener = () => { told += 1; };
    window.addEventListener("layerling:workspace-profiles-changed", listener);
    writeWorkspaceProfiles([profile("A")], window.localStorage);
    writeWorkspaceProfiles([], window.localStorage);
    window.removeEventListener("layerling:workspace-profiles-changed", listener);
    expect(told).toBe(2);
    expect(window.localStorage.getItem(WORKSPACE_PROFILES_STORAGE_KEY)).toBeNull();
  });
});

describe("Antigravity round 38, N25: the section SVG drops control characters", () => {
  it("leaves no character XML 1.0 refuses, and escapes the apostrophe", () => {
    const loops: SectionLoop[] = [{ points: [{ u: 0, v: 0 }, { u: 10, v: 0 }, { u: 10, v: 10 }, { u: 0, v: 10 }], closed: true } as SectionLoop];
    const svg = sectionSvgDocument([{ name: "Teil\u0001A's", color: "#000", loops }], "z", 0, "Ent\u000bwurf")!.svg;
    expect(svg).not.toMatch(/[\u0000-\u0008\u000b\u000c\u000e-\u001f]/);
    expect(svg).toContain("<title>TeilA&apos;s</title>");
    expect(svg).toContain("<title>Entwurf</title>");
  });
});

describe("Antigravity round 38, N26: settings file and inch format", () => {
  it("leaves the plates per row out of a settings file, written and read", () => {
    const workspace = { ...normalizeWorkspaceSettings(undefined), platesPerRow: 3 };
    const file = buildSettingsFile(workspace, DEFAULT_SNAP_GRID, {} as BrowserSettings, new Date(0));
    expect(file.workspace.platesPerRow).toBeUndefined();
    const raw = JSON.parse(settingsFileText(file));
    raw.workspace.platesPerRow = 4;
    expect(parseSettingsFile(JSON.stringify(raw))!.workspace.platesPerRow).toBeUndefined();
  });

  it("takes the fallback's inch format when the value has none", () => {
    const fallback = { ...DEFAULT_WORKPLANE_WORKSPACE, inchFormat: "decimal" as const };
    expect(normalizeWorkspaceSettings({}, fallback).inchFormat).toBe("decimal");
    expect(normalizeWorkspaceSettings({ inchFormat: "fraction" }, fallback).inchFormat).toBe("fraction");
    expect(normalizeWorkspaceSettings({ inchFormat: "weird" }, fallback).inchFormat).toBe("decimal");
    expect(normalizeWorkspaceSettings(undefined).inchFormat).toBe("fraction");
  });
});
