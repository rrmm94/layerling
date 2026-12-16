/**
 * Name und Zusatz in der Kopfzeile von Anmeldung und Kursverwaltung, passend zur Website der Werkstatt
 * (https://3d-druck.kleine-huster.de). Beim Bauen überschreibbar mit NEXT_PUBLIC_SCHOOL_TITLE und
 * NEXT_PUBLIC_SCHOOL_SUBTITLE.
 */
export const SCHOOL_BRAND = {
  title: process.env.NEXT_PUBLIC_SCHOOL_TITLE || "3D-Druck Werkstatt",
  subtitle: process.env.NEXT_PUBLIC_SCHOOL_SUBTITLE || "Friedensschule Osnabrück · CAD mit layerling",
};
