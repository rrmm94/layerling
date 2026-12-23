import type { ReactNode } from "react";
import { ClassroomShell } from "@/components/classroom/ClassroomShell";

/**
 * Der Klassenraum liegt um die Seite: Er klärt erst, wer angemeldet ist, und zeigt dann Anmeldung, Kursverwaltung
 * oder den Arbeitsbereich. So bleibt page.tsx so nah wie möglich am Original von layerling.
 */
export default function Template({ children }: { children: ReactNode }) {
  return <ClassroomShell>{children}</ClassroomShell>;
}
