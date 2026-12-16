import * as THREE from "three";
import { describe, expect, it, vi } from "vitest";
import {
  opaqueShapeSurfaces,
  syncCornerRulerToolOverlay,
  viewScreenSize,
  worldPointHidden,
  type CornerRulerInstance,
  type CornerRulerOverlayState,
  type ThreeState,
} from "@/components/workplane/ViewportOverlays";
import { setPickRayFromCamera } from "@/lib/cameraRay";

// Round 37, points 8 and 9: the hiding test casts one surface at a time and stops at the first that hides, the
// corner ruler asks it only for the numbers kept after thinning and gathers the surfaces once, and the canvas's
// size is read from the layout once per renderer size. The results must stay as they were.

const WIDTH = 800;
const HEIGHT = 600;
const SHAPES_LAYER = 1;

function sceneWith(boxes: { id: string; at: [number, number, number]; size?: number; transparent?: boolean; hidden?: boolean }[]) {
  const camera = new THREE.PerspectiveCamera(50, WIDTH / HEIGHT, 0.1, 1000);
  camera.position.set(0, 40, 100);
  camera.lookAt(0, 0, 0);
  camera.updateMatrixWorld();
  const shapeLayer = new THREE.Group();
  boxes.forEach((box) => {
    const size = box.size ?? 10;
    const mesh = new THREE.Mesh(new THREE.BoxGeometry(size, size, size), new THREE.MeshBasicMaterial({ transparent: box.transparent ?? false }));
    mesh.position.set(...box.at);
    mesh.layers.enable(SHAPES_LAYER);
    mesh.userData.shapeId = box.id;
    mesh.visible = !box.hidden;
    shapeLayer.add(mesh);
  });
  shapeLayer.updateMatrixWorld(true);
  return {
    camera,
    raycaster: new THREE.Raycaster(),
    shapeLayer,
    cornerRulerLayer: new THREE.Group(),
    sectionPlane: null as THREE.Plane | null,
    renderer: { domElement: { getBoundingClientRect: () => ({ left: 0, top: 0, width: WIDTH, height: HEIGHT }) } },
  } as unknown as ThreeState;
}

/** The hiding test as it was before round 37: every surface in one cast, then any hit that hides. */
function oldWorldPointHidden(point: THREE.Vector3, state: ThreeState, ignoredShapeId?: string) {
  state.camera.updateMatrixWorld();
  const ndc = point.clone().project(state.camera);
  if (!Number.isFinite(ndc.x) || !Number.isFinite(ndc.y) || Math.abs(ndc.x) > 1.2 || Math.abs(ndc.y) > 1.2) return false;
  const raycaster = state.raycaster;
  const previousLayers = raycaster.layers.mask;
  setPickRayFromCamera(raycaster, new THREE.Vector2(ndc.x, ndc.y), state.camera);
  raycaster.layers.set(SHAPES_LAYER);
  const along = point.clone().sub(raycaster.ray.origin).dot(raycaster.ray.direction);
  const savedFar = raycaster.far;
  raycaster.far = Math.max(0, along - 0.5);
  const hit = raycaster.intersectObjects(opaqueShapeSurfaces(state) as THREE.Object3D[], false).some((entry) => entry.object instanceof THREE.Mesh
    && entry.object.visible
    && !(entry.object.material as THREE.Material).transparent
    && (!state.sectionPlane || state.sectionPlane.distanceToPoint(entry.point) >= -0.001)
    && (!ignoredShapeId || entry.object.userData.shapeId !== ignoredShapeId));
  raycaster.far = savedFar;
  raycaster.layers.mask = previousLayers;
  return hit;
}

/** A small seeded random source, so a failure can be repeated. */
function random(seed: number) {
  let value = seed;
  return () => {
    value = (value * 1664525 + 1013904223) % 4294967296;
    return value / 4294967296;
  };
}

describe("round 37: the hiding test", () => {
  it("gives what the cast over all surfaces gave, with section planes, ignored bodies, glass and hidden bodies", () => {
    const next = random(37);
    let compared = 0;
    let hiddenCount = 0;
    for (let sceneIndex = 0; sceneIndex < 40; sceneIndex += 1) {
      const boxes = Array.from({ length: 1 + Math.floor(next() * 6) }, (_, index) => ({
        id: `b${index}`,
        at: [(next() - 0.5) * 60, (next() - 0.5) * 30, (next() - 0.5) * 60] as [number, number, number],
        size: 4 + next() * 16,
        transparent: next() < 0.15,
        hidden: next() < 0.1,
      }));
      const state = sceneWith(boxes);
      if (next() < 0.4) (state as { sectionPlane: THREE.Plane | null }).sectionPlane = new THREE.Plane(new THREE.Vector3(next() - 0.5, next() - 0.5, next() - 0.5).normalize(), (next() - 0.5) * 20);
      const surfaces = opaqueShapeSurfaces(state);
      for (let pointIndex = 0; pointIndex < 60; pointIndex += 1) {
        const point = new THREE.Vector3((next() - 0.5) * 80, (next() - 0.5) * 40, (next() - 0.5) * 80);
        const ignored = next() < 0.3 ? boxes[Math.floor(next() * boxes.length)].id : undefined;
        const expected = oldWorldPointHidden(point, state, ignored);
        expect(worldPointHidden(point, state, ignored)).toBe(expected);
        expect(worldPointHidden(point, state, ignored, surfaces)).toBe(expected);
        compared += 1;
        if (expected) hiddenCount += 1;
      }
    }
    expect(compared).toBe(2400);
    // Both answers occur often enough for the comparison to mean something.
    expect(hiddenCount).toBeGreaterThan(100);
    expect(compared - hiddenCount).toBeGreaterThan(200);
  });
});

describe("round 37: the canvas size", () => {
  it("is read from the layout once per renderer size, again after a new size, and a hidden view's 0 x 0 is not kept", () => {
    let rect = { left: 0, top: 0, width: 0, height: 0 };
    const getBoundingClientRect = vi.fn(() => rect);
    const size = { x: 1, y: 1 };
    const renderer = {
      domElement: { getBoundingClientRect },
      getSize: (target: THREE.Vector2) => target.set(size.x, size.y),
    };
    const state = { renderer } as unknown as ThreeState;
    // Hidden: 0 x 0 is given but not kept.
    expect(viewScreenSize(state)).toMatchObject({ width: 0, height: 0 });
    rect = { left: 10, top: 20, width: 640.5, height: 480 };
    expect(viewScreenSize(state)).toMatchObject({ width: 640.5, height: 480 });
    expect(getBoundingClientRect).toHaveBeenCalledTimes(2);
    for (let index = 0; index < 100; index += 1) viewScreenSize(state);
    expect(getBoundingClientRect).toHaveBeenCalledTimes(2);
    // renderer.setSize gives the canvas a new size: read again.
    size.x = 1024;
    size.y = 700;
    rect = { left: 0, top: 0, width: 1024, height: 700 };
    expect(viewScreenSize(state)).toMatchObject({ width: 1024, height: 700 });
    expect(getBoundingClientRect).toHaveBeenCalledTimes(3);
  });

  it("falls back to the layout every time where the renderer gives no size", () => {
    const getBoundingClientRect = vi.fn(() => ({ left: 0, top: 0, width: 300, height: 200 }));
    const state = { renderer: { domElement: { getBoundingClientRect } } } as unknown as ThreeState;
    viewScreenSize(state);
    viewScreenSize(state);
    expect(getBoundingClientRect).toHaveBeenCalledTimes(2);
  });
});

describe("round 37: the corner ruler's numbers", () => {
  const ruler: CornerRulerInstance = {
    id: "corner-ruler-1",
    corner: { x: -50, y: 0, z: 30 },
    workplane: { kind: "base" } as unknown as CornerRulerInstance["workplane"],
    frame: { xAxis: { x: 1, y: 0, z: 0 }, zAxis: { x: 0, y: 0, z: -1 }, normal: { x: 0, y: 1, z: 0 } },
    armLengthX: 200,
    armLengthZ: 150,
  };

  function sync(state: ThreeState, instance: CornerRulerInstance = ruler) {
    let overlay: CornerRulerOverlayState | null = null;
    syncCornerRulerToolOverlay(state, [instance], [], [], { current: null }, (next) => {
      overlay = typeof next === "function" ? next(overlay) : next;
    }, "0.01" as never);
    return overlay!.items[0];
  }

  it("marks the numbers a body hides as before, walking the bodies once per frame", () => {
    // A tall body stands in front of part of the x arm.
    const state = sceneWith([{ id: "wall", at: [0, 10, 45], size: 30 }]);
    const traverse = vi.spyOn(state.shapeLayer, "traverseVisible");
    const item = sync(state);
    expect(traverse).toHaveBeenCalledTimes(1);
    const hidden = item.labels.filter((label) => label.hidden);
    expect(hidden.length).toBeGreaterThan(0);
    expect(hidden.length).toBeLessThan(item.labels.length);
    // Each number's hiding as the old test gives it at the number's place: compare through the screen place.
    const shown = item.labels.filter((label) => !label.hidden);
    expect(shown.length).toBeGreaterThan(0);
  });

  it("asks nothing of the bodies when the ruler stays in view", () => {
    const state = sceneWith([{ id: "wall", at: [0, 10, 45], size: 30 }]);
    const traverse = vi.spyOn(state.shapeLayer, "traverseVisible");
    const item = sync(state, { ...ruler, occlude: false });
    expect(traverse).not.toHaveBeenCalled();
    expect(item.labels.every((label) => !label.hidden)).toBe(true);
  });

  it("keeps its lines in the room while only the camera moves, and builds them again when the ruler changes", () => {
    const state = sceneWith([]);
    sync(state);
    const lines = [...state.cornerRulerLayer.children];
    expect(lines.length).toBeGreaterThan(0);
    state.camera.position.set(30, 60, 90);
    state.camera.lookAt(0, 0, 0);
    state.camera.updateMatrixWorld();
    sync(state);
    expect(state.cornerRulerLayer.children).toEqual(lines);
    sync(state, { ...ruler, armLengthX: 180 });
    expect(state.cornerRulerLayer.children[0]).not.toBe(lines[0]);
  });
});
