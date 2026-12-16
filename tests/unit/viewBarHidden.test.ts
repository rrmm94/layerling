// @vitest-environment jsdom
import { act, createElement } from "react";
import { createRoot } from "react-dom/client";
import { beforeEach, describe, expect, it } from "vitest";
import { ViewBarButtonsSetting } from "@/components/workplane/ViewBarButtonsSetting";
import {
  forgetViewBarHiddenCache,
  normalizeViewBarHidden,
  readViewBarHidden,
  setViewBarButtonShown,
  VIEW_BAR_BUTTONS,
  VIEW_BAR_HIDDEN_STORAGE_KEY,
  writeViewBarHidden,
} from "@/lib/viewBarHidden";
import { MESSAGES_EN } from "@/lib/messages.en";

(globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true;

beforeEach(() => {
  window.localStorage.clear();
  forgetViewBarHiddenCache();
});

describe("buttons taken out of the view bar (Discussion #2645)", () => {
  it("keeps only known ids, once each", () => {
    expect(normalizeViewBarHidden(["home", "home", "tape", "nope", 4, null])).toEqual(["home", "tape"]);
    expect(normalizeViewBarHidden("home")).toEqual([]);
  });

  it("stores and restores the choice, and forgets it when nothing is hidden", () => {
    setViewBarButtonShown("section", false);
    setViewBarButtonShown("note", false);
    expect(JSON.parse(window.localStorage.getItem(VIEW_BAR_HIDDEN_STORAGE_KEY) ?? "[]")).toEqual(["note", "section"]);
    forgetViewBarHiddenCache();
    expect([...readViewBarHidden()]).toEqual(["note", "section"]);
    setViewBarButtonShown("section", true);
    writeViewBarHidden([]);
    expect(window.localStorage.getItem(VIEW_BAR_HIDDEN_STORAGE_KEY)).toBeNull();
  });

  it("has a label text for every button", () => {
    const texts = MESSAGES_EN as Record<string, string>;
    for (const button of VIEW_BAR_BUTTONS) expect(texts[button.label], button.id).toBeTruthy();
  });

  it("lists every button with a tick that takes it out and brings it back", () => {
    const host = document.createElement("div");
    document.body.appendChild(host);
    const root = createRoot(host);
    act(() => root.render(createElement(ViewBarButtonsSetting)));
    const boxes = host.querySelectorAll<HTMLInputElement>('input[type="checkbox"]');
    expect(boxes.length).toBe(VIEW_BAR_BUTTONS.length);
    act(() => boxes[0].click());
    expect([...readViewBarHidden()]).toEqual([VIEW_BAR_BUTTONS[0].id]);
    expect(host.querySelectorAll<HTMLInputElement>('input[type="checkbox"]')[0].checked).toBe(false);
    act(() => boxes[0].click());
    expect(readViewBarHidden().size).toBe(0);
    act(() => root.unmount());
    host.remove();
  });
});
