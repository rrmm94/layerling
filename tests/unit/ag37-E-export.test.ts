// @vitest-environment jsdom
// Antigravity round 37, points 13 and 17: the 3MF filament list for a single numbered colour and past 32 colours,
// and the DXF loop cleaner keeping the tip of a spike.
import { act, createElement } from "react";
import { createRoot, type Root } from "react-dom/client";
import { afterEach, describe, expect, it } from "vitest";
import { TopActionPanel } from "@/components/workplane/TopActionPanel";
import { cleanDxfLoop } from "@/lib/dxfExport";

(globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true;

let root: Root | null = null;

afterEach(() => {
  if (root) {
    act(() => root!.unmount());
    root = null;
  }
  document.body.innerHTML = "";
});

function renderExportPanel(exportColors: string[], exportFilaments?: Record<string, number>) {
  const host = document.createElement("div");
  document.body.appendChild(host);
  root = createRoot(host);
  act(() => {
    root!.render(
      createElement(TopActionPanel, {
        panel: "export",
        projectName: "Test",
        shapeCount: 1,
        scopeLabel: "total",
        estimateShapes: [],
        onEstimatePrint: async () => ({ volumeMm3: 0, surfaceAreaMm2: 0 }),
        onClose: () => {},
        onExport: () => {},
        onExportLyl: () => {},
        onExportStep: () => {},
        onExportDrawing: () => {},
        drawingExporting: false,
        onExportImage: () => {},
        sharedProjectsEnabled: false,
        lylExporting: false,
        stepExporting: false,
        onImportFiles: () => {},
        onPickFile: () => {},
        onPickProjectFile: () => {},
        onPickInsertProjectFile: () => {},
        onInsertDesignFile: () => {},
        onPickReferenceImage: () => {},
        workspaceHistoryLimit: 50,
        attachments: [],
        attachmentsLocked: false,
        onAttachmentsChange: () => {},
        onAttachmentDownload: () => {},
        onAttachmentView: () => {},
        onAttachmentNotice: () => {},
        exportColors,
        exportFilaments,
        onSetExportFilament: () => {},
        onReplaceExportColor: () => {},
      }),
    );
  });
  const threeMf = Array.from(host.querySelectorAll<HTMLButtonElement>(".export-format-slider button")).find((button) => button.textContent === "3MF");
  expect(threeMf).toBeTruthy();
  act(() => threeMf!.click());
  return host;
}

describe("3MF filament list (round 37, point 13)", () => {
  it("shows a single colour that goes in under a number of its own, with the unused numbers before it", () => {
    const host = renderExportPanel(["#FF0000"], { "#FF0000": 3 });
    const rows = host.querySelectorAll(".export-color-list li");
    expect(rows).toHaveLength(3);
    expect(host.querySelectorAll(".export-color-unused")).toHaveLength(2);
    expect(host.querySelector(".export-color-renumber")).toBeTruthy();
    // Nothing to combine with one colour.
    expect(host.querySelector(".export-color-combine")).toBeNull();
  });

  it("leaves a single colour without a number of its own as it was: no list", () => {
    const host = renderExportPanel(["#FF0000"]);
    expect(host.querySelector(".export-colors-section")).toBeNull();
  });

  it("shows the number of a colour past 32 as it is instead of a select that cannot hold it", () => {
    const colors = Array.from({ length: 34 }, (_, index) => `#${(index * 7 + 16).toString(16).padStart(2, "0")}0000`.toUpperCase());
    const host = renderExportPanel(colors);
    const rows = Array.from(host.querySelectorAll(".export-color-list li"));
    expect(rows).toHaveLength(34);
    expect(rows[31]!.querySelector("select")?.value).toBe("32");
    expect(rows[32]!.querySelector("select")).toBeNull();
    expect(rows[32]!.querySelector(".export-color-number")?.textContent).toBe("33");
    expect(rows[33]!.querySelector(".export-color-number")?.textContent).toBe("34");
  });
});

describe("cleanDxfLoop (round 37, point 17)", () => {
  it("keeps the tip of a spike that runs out and back along one line", () => {
    const loop = cleanDxfLoop([[0, 0], [10, 0], [10, 10], [20, 10], [10, 10], [0, 10]]);
    expect(loop.map(({ x, y }) => [x, y])).toEqual([[0, 0], [10, 0], [10, 10], [20, 10], [0, 10]]);
  });

  it("still drops a corner that lies between its neighbours on a straight side", () => {
    const loop = cleanDxfLoop([[0, 0], [5, 0], [10, 0], [10, 10], [0, 10]]);
    expect(loop.map(({ x, y }) => [x, y])).toEqual([[0, 0], [10, 0], [10, 10], [0, 10]]);
  });
});
