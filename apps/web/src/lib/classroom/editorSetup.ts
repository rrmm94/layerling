import { extendEditorProfile } from "@/lib/editorProfile";
import { SIMPLE_MODE_STORAGE_KEY, setServerSimpleMode, subscribeToSimpleMode } from "@/lib/simpleMode";
import { scopedKey } from "./client";

/**
 * Werkzeuge, die im Klassenraum auch der einfache Modus zeigt: Dateien importieren (STL, 3MF, SVG, …), Muster (Reihe,
 * Kreis) und Versatz. Zusätzliche Formen stehen in SIMPLE_MODE_SHAPES (lib/simpleMode.ts).
 */
const SIMPLE_MODE_EXTRA_TOOLS = ["import", "array", "offset"];

let unsubscribe: (() => void) | null = null;

/** Kopiert die Wahl; fehlt sie, fehlt sie danach auch am Ziel. */
function copyChoice(from: string, to: string) {
  try {
    const choice = window.localStorage.getItem(from);
    if (choice) window.localStorage.setItem(to, choice);
    else window.localStorage.removeItem(to);
  } catch {
    // Ohne Speicher gilt die Vorgabe des Servers.
  }
}

/**
 * Läuft, sobald der Zugang feststeht (setClassroomWorkspace) und bevor der Editor startet. Der einfache Modus ist die
 * Vorgabe des Servers (LAYERLING_SIMPLE_MODE=true), in den Einstellungen lässt er sich ausschalten. layerling merkt
 * sich das je Browser; auf einem geteilten iPad soll die Wahl aber nur für den Zugang gelten, der sie getroffen hat.
 */
export function prepareClassroomEditor(role: "admin" | "student") {
  extendEditorProfile(Object.fromEntries(SIMPLE_MODE_EXTRA_TOOLS.map((id) => [id, { visible: true }])));
  const ownKey = role === "admin" ? `classroom.admin.${SIMPLE_MODE_STORAGE_KEY}` : scopedKey(SIMPLE_MODE_STORAGE_KEY);
  unsubscribe?.();
  copyChoice(ownKey, SIMPLE_MODE_STORAGE_KEY);
  // Liest die Wahl neu ein; die Vorgabe des Servers setzt die Startseite gleich danach.
  setServerSimpleMode(null);
  unsubscribe = subscribeToSimpleMode(() => copyChoice(SIMPLE_MODE_STORAGE_KEY, ownKey));
}
