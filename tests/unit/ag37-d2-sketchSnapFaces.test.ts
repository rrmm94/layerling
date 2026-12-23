import * as THREE from "three";
import { describe, expect, it } from "vitest";
import type { ThreeState } from "@/components/workplane/ViewportOverlays";
import { syncCadFaceLayer } from "@/components/workplane/viewportShapeObjects";
import type { CadFacePick } from "@/lib/cadFacePick";
import { snappedSelectionMove } from "@/lib/sketchSnapPoints";

type Plane = { x: number; z: number };

/** snappedSelectionMove as it was before round 37, for comparison. */
function before(origins: readonly Plane[], delta: Plane, targets: readonly Plane[], reach: number) {
  let best: { delta: Plane; target: Plane } | null = null;
  let bestDistance = reach;
  for (const origin of origins) {
    const movedX = origin.x + delta.x;
    const movedZ = origin.z + delta.z;
    for (const target of targets) {
      const distance = Math.hypot(target.x - movedX, target.z - movedZ);
      if (distance <= reach && (best === null || distance < bestDistance)) {
        best = { delta: { x: target.x - origin.x, z: target.z - origin.z }, target };
        bestDistance = distance;
      }
    }
  }
  return best;
}

function random(seed: number) {
  let value = seed;
  return () => {
    value = (value * 1103515245 + 12345) % 2147483648;
    return value / 2147483648;
  };
}

describe("AG round 37 D2: sketch snapping and picked faces", () => {
  it("a moved selection snaps exactly as before when far targets are skipped along the axes", () => {
    const next = random(37);
    for (let trial = 0; trial < 400; trial += 1) {
      const origins = Array.from({ length: 1 + Math.floor(next() * 8) }, () => ({ x: next() * 40 - 20, z: next() * 40 - 20 }));
      const targets = Array.from({ length: Math.floor(next() * 60) }, () => ({ x: next() * 80 - 40, z: next() * 80 - 40 }));
      // Targets right on the edge of the reach along one axis, where the skip must not cut them off.
      targets.push({ x: origins[0]!.x + 1.5, z: origins[0]!.z }, { x: origins[0]!.x, z: origins[0]!.z - 1.5 });
      const delta = { x: next() * 10 - 5, z: next() * 10 - 5 };
      expect(snappedSelectionMove(origins, delta, targets, 1.5)).toEqual(before(origins, delta, targets, 1.5));
    }
    expect(snappedSelectionMove([{ x: 0, z: 0 }], { x: 0, z: 0 }, [{ x: 1.5, z: 0 }], 1.5)?.target).toEqual({ x: 1.5, z: 0 });
    expect(snappedSelectionMove([{ x: 0, z: 0 }], { x: 0, z: 0 }, [{ x: Number.NaN, z: 0 }], 1.5)).toBeNull();
  });

  it("the chosen faces stay drawn while only the face under the pointer changes", () => {
    // Four triangles, one face each.
    const positions = new Float32Array(Array.from({ length: 12 * 3 }, (_, index) => index));
    const indices = new Uint32Array(Array.from({ length: 12 }, (_, index) => index));
    const triangleFaces = new Int32Array([0, 1, 2, 3]);
    const pick: CadFacePick = { shapeId: "a", positions, indices, triangleFaces, selectedFaceIds: [1, 2] };
    const state = { scene: new THREE.Scene(), sectionPlane: null, needsRender: false } as unknown as ThreeState;
    syncCadFaceLayer(state, pick, "light", null);
    const layer = state.cadFaceLayer!;
    const selected = layer.children[0] as THREE.Mesh;
    expect(layer.children).toHaveLength(1);
    expect(selected.geometry.getAttribute("position").count).toBe(6);
    syncCadFaceLayer(state, pick, "light", 3);
    expect(layer.children).toHaveLength(2);
    expect(layer.children).toContain(selected);
    syncCadFaceLayer(state, pick, "light", 0);
    expect(layer.children).toHaveLength(2);
    expect(layer.children).toContain(selected);
    // A hovered face that is chosen already gets no second highlight.
    syncCadFaceLayer(state, pick, "light", 2);
    expect(layer.children).toEqual([selected]);
    // Another choice, another theme or a section plane draws them anew.
    syncCadFaceLayer(state, { ...pick, selectedFaceIds: [1] }, "light", null);
    expect(layer.children).not.toContain(selected);
    const one = layer.children[0] as THREE.Mesh;
    expect(one.geometry.getAttribute("position").count).toBe(3);
    syncCadFaceLayer(state, { ...pick, selectedFaceIds: [1] }, "dark", null);
    expect(layer.children[0]).not.toBe(one);
    const dark = layer.children[0];
    state.sectionPlane = new THREE.Plane(new THREE.Vector3(0, 0, 1), 0);
    syncCadFaceLayer(state, { ...pick, selectedFaceIds: [1] }, "dark", null);
    expect(layer.children[0]).not.toBe(dark);
    expect(((layer.children[0] as THREE.Mesh).material as THREE.Material).clippingPlanes).toEqual([state.sectionPlane]);
    // Nothing chosen and nothing under the pointer: the layer is hidden.
    syncCadFaceLayer(state, { ...pick, selectedFaceIds: [] }, "dark", null);
    expect(layer.children).toHaveLength(0);
    expect(layer.visible).toBe(false);
  });
});
