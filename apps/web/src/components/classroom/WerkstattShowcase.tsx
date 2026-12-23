"use client";
import { useEffect, useRef, useState } from "react";
import type * as THREE_NS from "three";

/**
 * Die Animation auf der Anmeldeseite: Teile fliegen auf dem Raster zusammen, wie man sie in layerling
 * zusammensetzt. Drei Modelle im Wechsel; beim Stifthalter werden Zylinder zu Löchern und beim Gruppieren
 * ausgeschnitten. three.js wird erst hier nachgeladen, damit die Anmeldung selbst schnell da ist.
 */

type Three = typeof THREE_NS;
type Part = {
  mesh: THREE_NS.Mesh;
  target: THREE_NS.Vector3;
  targetRotation: THREE_NS.Euler;
  from: THREE_NS.Vector3;
  spin: number;
  start: number;
  hole?: boolean;
};
type Model = {
  caption: string[];
  group: THREE_NS.Group;
  parts: Part[];
  /** Ab dieser Zeit die zweite Beschriftung und, beim Stifthalter, das Ausschneiden. */
  switchAt: number;
  onSwitch?: () => void;
  reset?: () => void;
};

const FLIGHT = 0.7;
const MODEL_TIME = 8.2;
const LEAVE = 0.6;
const COLORS = {
  coral: 0xff5a47,
  amber: 0xff9e2c,
  sun: 0xffc93c,
  mint: 0x2fbf71,
  aqua: 0x16c0d4,
  violet: 0x8a5bf0,
  orange: 0xf26b2a,
  white: 0xf2f5f7,
  navy: 0x1d2833,
};

const easeOutBack = (t: number) => {
  const c1 = 1.5;
  const c3 = c1 + 1;
  return 1 + c3 * Math.pow(t - 1, 3) + c1 * Math.pow(t - 1, 2);
};
const easeInOut = (t: number) => (t < 0.5 ? 2 * t * t : 1 - Math.pow(-2 * t + 2, 2) / 2);
const clamp01 = (t: number) => Math.min(1, Math.max(0, t));

function roundedRect(T: Three, w: number, d: number, r: number) {
  const s = new T.Shape();
  const x = -w / 2;
  const y = -d / 2;
  s.moveTo(x + r, y);
  s.lineTo(x + w - r, y);
  s.quadraticCurveTo(x + w, y, x + w, y + r);
  s.lineTo(x + w, y + d - r);
  s.quadraticCurveTo(x + w, y + d, x + w - r, y + d);
  s.lineTo(x + r, y + d);
  s.quadraticCurveTo(x, y + d, x, y + d - r);
  s.lineTo(x, y + r);
  s.quadraticCurveTo(x, y, x + r, y);
  return s;
}

/** Ein Körper aus einem Grundriss, mit leicht gebrochenen Kanten, der auf y = 0 steht. */
function extrudeUp(T: Three, shape: THREE_NS.Shape, height: number) {
  const bevel = Math.min(0.08, height / 6);
  const g = new T.ExtrudeGeometry(shape, { depth: height - 2 * bevel, bevelEnabled: true, bevelSize: bevel, bevelThickness: bevel, bevelSegments: 3, curveSegments: 40 });
  g.rotateX(-Math.PI / 2);
  g.translate(0, bevel, 0);
  return g;
}

function stripes(T: Three) {
  const c = document.createElement("canvas");
  c.width = c.height = 64;
  const g = c.getContext("2d");
  if (g) {
    g.fillStyle = "#c9d2d9";
    g.fillRect(0, 0, 64, 64);
    g.strokeStyle = "#8d99a3";
    g.lineWidth = 10;
    for (let i = -64; i < 128; i += 22) {
      g.beginPath();
      g.moveTo(i, 0);
      g.lineTo(i + 64, 64);
      g.stroke();
    }
  }
  const tex = new T.CanvasTexture(c);
  tex.wrapS = tex.wrapT = T.RepeatWrapping;
  tex.repeat.set(2, 2);
  tex.colorSpace = T.SRGBColorSpace;
  return tex;
}

function buildModels(T: Three): Model[] {
  const mat = (color: number) => new T.MeshStandardMaterial({ color, roughness: 0.45, metalness: 0.02 });
  const holeMaterial = new T.MeshStandardMaterial({ map: stripes(T), transparent: true, opacity: 0.8, roughness: 0.8, depthWrite: false });
  const models: Model[] = [];

  const add = (group: THREE_NS.Group, parts: Part[], geometry: THREE_NS.BufferGeometry, material: THREE_NS.Material, target: [number, number, number], start: number, options: { rotation?: [number, number, number]; from?: [number, number, number]; spin?: number; hole?: boolean } = {}) => {
    const mesh = new T.Mesh(geometry, material);
    mesh.castShadow = !options.hole;
    mesh.receiveShadow = true;
    group.add(mesh);
    const t = new T.Vector3(...target);
    const from = options.from ? new T.Vector3(...options.from) : new T.Vector3(target[0] * 1.6, target[1] + 5, target[2] * 1.6);
    parts.push({ mesh, target: t, targetRotation: new T.Euler(...(options.rotation ?? [0, 0, 0])), from, spin: options.spin ?? 1.2, start, hole: options.hole });
    return mesh;
  };

  // Rakete: Grundformen setzen und stapeln
  {
    const group = new T.Group();
    const parts: Part[] = [];
    const fin = new T.Shape();
    fin.moveTo(0, 0);
    fin.lineTo(1.1, 0);
    fin.lineTo(0, 1.6);
    fin.closePath();
    const finGeometry = new T.ExtrudeGeometry(fin, { depth: 0.16, bevelEnabled: true, bevelSize: 0.04, bevelThickness: 0.04, bevelSegments: 2 });
    finGeometry.translate(0.55, 0, -0.08);
    add(group, parts, new T.CylinderGeometry(0.72, 0.72, 2.7, 48), mat(COLORS.white), [0, 1.65, 0], 0.15, { from: [0, 6, 0] });
    for (let i = 0; i < 3; i++) {
      const a = (i / 3) * Math.PI * 2 + Math.PI / 2;
      add(group, parts, finGeometry, mat(COLORS.mint), [0, 0, 0], 0.75 + i * 0.28, { rotation: [0, a, 0], from: [Math.cos(a) * 5, 1.5, -Math.sin(a) * 5] });
    }
    add(group, parts, new T.ConeGeometry(0.72, 1.3, 48), mat(COLORS.coral), [0, 3.65, 0], 1.7, { from: [0, 8, 0] });
    add(group, parts, new T.TorusGeometry(0.32, 0.09, 16, 40), mat(COLORS.aqua), [0, 2.3, 0.7], 2.2, { from: [0, 2.3, 5] });
    add(group, parts, new T.CylinderGeometry(0.26, 0.26, 0.08, 32), mat(COLORS.sun), [0, 2.3, 0.68], 2.45, { rotation: [Math.PI / 2, 0, 0], from: [0, 2.3, 5] });
    add(group, parts, new T.CylinderGeometry(0.5, 0.36, 0.35, 32), mat(COLORS.violet), [0, 0.12, 0], 2.75, { from: [0, -3, 0] });
    models.push({ caption: ["Grundformen auf das Raster setzen", "Stapeln und ausrichten"], group, parts, switchAt: 1.6 });
  }

  // Stifthalter: Zylinder als Loch, dann gruppieren
  {
    const group = new T.Group();
    const parts: Part[] = [];
    const holes: [number, number, number][] = [
      [-0.75, -0.55, 0.62],
      [0.85, -0.6, 0.45],
      [0.15, 0.85, 0.5],
    ];
    const outline = () => roundedRect(T, 3.6, 3.2, 0.45);
    const solid = add(group, parts, extrudeUp(T, outline(), 2.6), mat(COLORS.orange), [0, 0, 0], 0.15, { from: [0, 6, 0], spin: 0.6 });
    const holeMeshes = holes.map(([x, z, r], i) => add(group, parts, new T.CylinderGeometry(r, r, 3.8, 48), holeMaterial, [x, 1.95, z], 1.0 + i * 0.45, { from: [x * 2, 7, z * 2], hole: true }));
    const cutShape = outline();
    for (const [x, z, r] of holes) {
      const hole = new T.Path();
      hole.absarc(x, -z, r, 0, Math.PI * 2, true);
      cutShape.holes.push(hole);
    }
    const cut = new T.Group();
    const frame = new T.Mesh(extrudeUp(T, cutShape, 2.6), mat(COLORS.orange));
    frame.castShadow = true;
    frame.receiveShadow = true;
    cut.add(frame);
    cut.visible = false;
    group.add(cut);
    models.push({
      caption: ["Zylinder als Loch markieren", "Gruppieren schneidet die Löcher aus"],
      group,
      parts,
      switchAt: 3.6,
      onSwitch: () => {
        solid.visible = false;
        cut.visible = true;
        for (const m of holeMeshes) m.visible = false;
      },
      reset: () => {
        solid.visible = true;
        cut.visible = false;
        for (const m of holeMeshes) m.visible = true;
      },
    });
    // Beim Abräumen fliegt der ausgeschnittene Halter mit.
    parts.push({ mesh: cut as unknown as THREE_NS.Mesh, target: new T.Vector3(), targetRotation: new T.Euler(), from: new T.Vector3(0, 6, 0), spin: 0, start: -1 });
  }

  // Roboter: Teile verschieben und drehen
  {
    const group = new T.Group();
    const parts: Part[] = [];
    const box = (w: number, h: number, d: number) => {
      const g = extrudeUp(T, roundedRect(T, w, d, Math.min(w, d) * 0.18), h);
      g.translate(0, -h / 2, 0);
      return g;
    };
    add(group, parts, box(2.9, 0.75, 1.7), mat(COLORS.violet), [0, 0.375, 0], 0.15, { from: [-6, 0.375, 0], spin: 0 });
    add(group, parts, box(2.2, 1.7, 1.4), mat(COLORS.orange), [0, 1.6, 0], 0.6, { from: [0, 7, 0] });
    add(group, parts, box(1.6, 1.1, 1.25), mat(COLORS.sun), [0, 3.0, 0], 1.1, { from: [0, 8, 0], spin: 2.5 });
    for (const x of [-0.36, 0.36]) add(group, parts, new T.CylinderGeometry(0.2, 0.2, 0.16, 32), mat(COLORS.navy), [x, 3.08, 0.68], 1.6 + (x > 0 ? 0.15 : 0), { rotation: [Math.PI / 2, 0, 0], from: [x, 3.08, 5] });
    add(group, parts, new T.CylinderGeometry(0.06, 0.06, 0.6, 16), mat(COLORS.white), [0, 3.85, 0], 2.0, { from: [0, 8, 0] });
    add(group, parts, new T.SphereGeometry(0.17, 24, 16), mat(COLORS.coral), [0, 4.2, 0], 2.15, { from: [0, 9, 0] });
    for (const x of [-1.38, 1.38]) add(group, parts, box(0.42, 1.35, 0.42), mat(COLORS.mint), [x, 1.75, 0], 2.4 + (x > 0 ? 0.2 : 0), { rotation: [0, 0, x > 0 ? -0.25 : 0.25], from: [x * 4, 1.75, 0], spin: 0.8 });
    models.push({ caption: ["Teile verschieben und drehen", "Fertig zum Drucken"], group, parts, switchAt: 3.6 });
  }
  return models;
}

export function WerkstattShowcase() {
  const hostRef = useRef<HTMLDivElement>(null);
  const cursorRef = useRef<HTMLDivElement>(null);
  const rippleRef = useRef<HTMLDivElement>(null);
  const [caption, setCaption] = useState("");
  const [failed, setFailed] = useState(false);

  useEffect(() => {
    const host = hostRef.current;
    if (!host) return;
    let disposed = false;
    let cleanup = () => {};
    import("three")
      .then((T) => {
        if (disposed) return;
        const reduced = window.matchMedia("(prefers-reduced-motion: reduce)").matches;
        let renderer: THREE_NS.WebGLRenderer;
        try {
          renderer = new T.WebGLRenderer({ antialias: true, alpha: true, powerPreference: "low-power" });
        } catch {
          setFailed(true);
          return;
        }
        renderer.setPixelRatio(Math.min(window.devicePixelRatio || 1, 2));
        renderer.outputColorSpace = T.SRGBColorSpace;
        renderer.toneMapping = T.ACESFilmicToneMapping;
        renderer.toneMappingExposure = 1.05;
        renderer.shadowMap.enabled = true;
        renderer.shadowMap.type = T.PCFSoftShadowMap;
        renderer.domElement.setAttribute("aria-hidden", "true");
        host.prepend(renderer.domElement);

        const scene = new T.Scene();
        scene.fog = new T.Fog(COLORS.navy, 16, 34);
        const camera = new T.PerspectiveCamera(30, 1, 0.1, 100);
        camera.position.set(9.5, 8, 11.8);
        const lookAt = new T.Vector3(0, 1.7, 0);
        camera.lookAt(lookAt);

        scene.add(new T.HemisphereLight(0xffffff, 0x26333f, 1.6));
        const sun = new T.DirectionalLight(0xffffff, 2.2);
        sun.position.set(5, 11, 6);
        sun.castShadow = true;
        sun.shadow.mapSize.set(1024, 1024);
        sun.shadow.camera.left = sun.shadow.camera.bottom = -6;
        sun.shadow.camera.right = sun.shadow.camera.top = 6;
        sun.shadow.radius = 4;
        scene.add(sun);
        const rim = new T.DirectionalLight(0xffb48a, 0.7);
        rim.position.set(-6, 4, -5);
        scene.add(rim);

        const grid = new T.GridHelper(40, 40, 0x62737f, 0x46555f);
        (grid.material as THREE_NS.Material).transparent = true;
        (grid.material as THREE_NS.Material).opacity = 0.9;
        scene.add(grid);
        const fine = new T.GridHelper(40, 160, 0x2f3d48, 0x2f3d48);
        fine.position.y = -0.002;
        scene.add(fine);
        const ground = new T.Mesh(new T.PlaneGeometry(40, 40), new T.ShadowMaterial({ opacity: 0.32 }));
        ground.rotation.x = -Math.PI / 2;
        ground.receiveShadow = true;
        scene.add(ground);

        const models = buildModels(T);
        const turntable = new T.Group();
        scene.add(turntable);
        for (const m of models) {
          m.group.visible = false;
          // Die Vorderseite (+z) schaut zur Kamera.
          m.group.rotation.y = Math.atan2(9.5, 11.8);
          turntable.add(m.group);
        }

        const resize = () => {
          const { clientWidth: w, clientHeight: h } = host;
          if (!w || !h) return;
          renderer.setSize(w, h, false);
          camera.aspect = w / h;
          // Schmale Flächen (Telefon) etwas weiter weg, damit das Modell ganz zu sehen ist.
          const distance = w / h < 1 ? 1.35 : 1;
          camera.position.set(9.5 * distance, 8 * distance, 11.8 * distance);
          camera.lookAt(lookAt);
          camera.updateProjectionMatrix();
        };
        resize();
        const observer = new ResizeObserver(resize);
        observer.observe(host);

        const projected = new T.Vector3();
        const placeCursor = (world: THREE_NS.Vector3, visible: boolean) => {
          const cursor = cursorRef.current;
          if (!cursor) return;
          projected.copy(world).project(camera);
          const x = (projected.x * 0.5 + 0.5) * host.clientWidth;
          const y = (-projected.y * 0.5 + 0.5) * host.clientHeight;
          cursor.style.transform = `translate(${x}px, ${y}px)`;
          cursor.style.opacity = visible ? "1" : "0";
        };
        const ripple = (world: THREE_NS.Vector3) => {
          const r = rippleRef.current;
          if (!r) return;
          projected.copy(world).project(camera);
          const x = (projected.x * 0.5 + 0.5) * host.clientWidth;
          const y = (-projected.y * 0.5 + 0.5) * host.clientHeight;
          r.style.left = `${x}px`;
          r.style.top = `${y}px`;
          r.classList.remove("is-on");
          void r.offsetWidth;
          r.classList.add("is-on");
        };

        let current = -1;
        let modelStart = 0;
        let clock = 0;
        let last = performance.now();
        let shownCaption = "";
        let switched = false;
        const landed = new Set<Part>();
        const worldTarget = new T.Vector3();
        const cursorAt = new T.Vector3(0, 1.5, 0);

        const showModel = (index: number) => {
          for (const m of models) m.group.visible = false;
          const m = models[index];
          m.reset?.();
          m.group.visible = true;
          switched = false;
          landed.clear();
        };

        const pose = (m: Model, t: number) => {
          const leaving = clamp01((t - (MODEL_TIME - LEAVE)) / LEAVE);
          for (const part of m.parts) {
            if (part.start < 0) {
              // Der ausgeschnittene Halter: nur beim Abräumen bewegt.
              part.mesh.position.set(0, -easeInOut(leaving) * 0.3, 0);
              part.mesh.scale.setScalar(1 - easeInOut(leaving));
              continue;
            }
            const k = clamp01((t - part.start) / FLIGHT);
            const e = easeOutBack(k);
            part.mesh.position.lerpVectors(part.from, part.target, e);
            const spin = (1 - e) * part.spin;
            part.mesh.rotation.set(part.targetRotation.x + spin * 0.6, part.targetRotation.y + spin, part.targetRotation.z - spin * 0.4);
            const leaveScale = 1 - easeInOut(leaving);
            part.mesh.scale.setScalar(Math.max(0.001, Math.min(1, k * 3) * leaveScale));
            if (k > 0) part.mesh.position.y -= easeInOut(leaving) * 0.3;
            if (k >= 1 && !landed.has(part)) {
              landed.add(part);
              if (!reduced) ripple(part.mesh.getWorldPosition(worldTarget));
            }
          }
        };

        // Wer keine Bewegung möchte, sieht die fertige Rakete.
        if (reduced) {
          showModel(0);
          pose(models[0], 5);
          setCaption(models[0].caption[1]);
          renderer.render(scene, camera);
        }

        let frame = 0;
        let running = !reduced;
        const tick = (now: number) => {
          frame = requestAnimationFrame(tick);
          const dt = Math.min(0.05, (now - last) / 1000);
          last = now;
          clock += dt;
          if (current < 0 || clock - modelStart > MODEL_TIME) {
            current = (current + 1) % models.length;
            modelStart = clock;
            showModel(current);
          }
          const m = models[current];
          const t = clock - modelStart;
          if (!switched && t >= m.switchAt) {
            switched = true;
            m.onSwitch?.();
          }
          const text = m.caption[t >= m.switchAt ? 1 : 0];
          if (text !== shownCaption) {
            shownCaption = text;
            setCaption(text);
          }
          pose(m, t);
          turntable.rotation.y = -0.25 + Math.sin(clock * 0.3) * 0.3 + t * 0.05;

          // Der Zeiger fährt dahin, wo das nächste Teil landet.
          const next = m.parts.find((p) => p.start >= 0 && t < p.start + FLIGHT * 0.9);
          if (next) {
            next.mesh.updateMatrixWorld();
            worldTarget.copy(next.target);
            turntable.localToWorld(worldTarget);
            cursorAt.lerp(worldTarget, 1 - Math.pow(0.002, dt));
          }
          placeCursor(cursorAt, Boolean(next) && t < MODEL_TIME - LEAVE);
          renderer.render(scene, camera);
        };
        const start = () => {
          if (running || reduced) return;
          running = true;
          last = performance.now();
          frame = requestAnimationFrame(tick);
        };
        const stop = () => {
          running = false;
          cancelAnimationFrame(frame);
        };
        if (!reduced) frame = requestAnimationFrame(tick);
        const visibility = new IntersectionObserver(([entry]) => (entry.isIntersecting && !document.hidden ? start() : stop()));
        visibility.observe(host);
        const onHidden = () => (document.hidden ? stop() : start());
        document.addEventListener("visibilitychange", onHidden);

        cleanup = () => {
          stop();
          observer.disconnect();
          visibility.disconnect();
          document.removeEventListener("visibilitychange", onHidden);
          scene.traverse((o) => {
            const mesh = o as THREE_NS.Mesh;
            mesh.geometry?.dispose();
            const material = mesh.material as THREE_NS.Material | THREE_NS.Material[] | undefined;
            if (Array.isArray(material)) material.forEach((x) => x.dispose());
            else material?.dispose();
          });
          renderer.dispose();
          renderer.domElement.remove();
        };
      })
      .catch(() => setFailed(true));
    return () => {
      disposed = true;
      cleanup();
    };
  }, []);

  return (
    <div className="school-showcase" ref={hostRef} aria-hidden="true">
      {!failed && (
        <>
          <div className="school-showcase-cursor" ref={cursorRef}>
            <svg width="22" height="22" viewBox="0 0 24 24"><path d="M4 2l15 9.5-6.4 1.3 3.9 7.3-2.9 1.5-3.9-7.4L4 18z" fill="#fff" stroke="#1d2833" strokeWidth="1.5" strokeLinejoin="round" /></svg>
          </div>
          <div className="school-showcase-ripple" ref={rippleRef} />
          {caption && <div className="school-showcase-caption" key={caption}>{caption}</div>}
        </>
      )}
    </div>
  );
}
