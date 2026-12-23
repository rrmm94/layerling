import { join } from "node:path";
import { pathToFileURL } from "node:url";
import { describe, expect, it, vi } from "vitest";
import type { OcctKernel } from "occt-wasm";
import type { CadModifierMeshPart, CadModifierWorkerRequest, CadModifierWorkerResponse } from "@/lib/cadModifierTypes";
import { cadModifierThreadForShape } from "@/lib/cadProfileExtrusion";
import { thread } from "./helpers/threadHarness";

/*
 * Antigravity round 37, point 5: an exact try in the edge tool's prepare that fails (here a thread whose body does
 * not match the shape) let its handles stay in the kernel until the tool closed, about 500 for a thread. The part then
 * goes its mesh way and the session holds as many handles as with the mesh alone.
 * (Point 4, the sketch worker writing its BREP before meshing, is not run here: the sketch worker loads its kernel by
 * a URL import; measured on the kernel: a cylinder's BREP 1 079 bytes bare, 31 048 after meshing.)
 */

const { occtDir, kernels } = await vi.hoisted(async () => {
  const path = await import("node:path");
  const url = await import("node:url");
  return { occtDir: path.dirname(url.fileURLToPath(import.meta.resolve("occt-wasm"))), kernels: [] as OcctKernel[] };
});

vi.mock("@/lib/cadModifierRuntime", async (importOriginal) => ({
  ...(await importOriginal<typeof import("@/lib/cadModifierRuntime")>()),
  CAD_MODIFIER_RUNTIME_BASE: pathToFileURL(occtDir).href,
}));
vi.mock("occt-wasm", async (importOriginal) => {
  const original = await importOriginal<typeof import("occt-wasm")>();
  const init = original.OcctKernel.init.bind(original.OcctKernel);
  original.OcctKernel.init = (async (options: object) => {
    const made = await init({ ...options, wasm: join(occtDir, "occt-wasm.wasm") });
    kernels.push(made);
    return made;
  }) as typeof original.OcctKernel.init;
  return original;
});

type Self = { postMessage: (message: unknown) => void; onmessage: ((event: { data: CadModifierWorkerRequest }) => Promise<void>) | null };
const replies: CadModifierWorkerResponse[] = [];
const self: Self = { postMessage: (message) => replies.push(message as CadModifierWorkerResponse), onmessage: null };
(globalThis as unknown as { self: Self }).self = self;

let requestId = 0;
async function ask(request: Record<string, unknown>) {
  requestId += 1;
  const id = requestId;
  replies.length = 0;
  await self.onmessage!({ data: { ...request, requestId: id } as unknown as CadModifierWorkerRequest });
  const reply = replies.find((entry) => (entry as { requestId?: number }).requestId === id);
  if (!reply) throw new Error("no reply");
  return reply;
}

async function worker() {
  vi.stubGlobal("WebAssembly", WebAssembly);
  await import("@/workers/cadModifier.worker");
  await ask({ type: "dispose" });
  return kernels[kernels.length - 1];
}

/** A closed box mesh, 10 mm each way: the fallback the part carries. */
function boxMesh() {
  const corners = [[0, 0, 0], [10, 0, 0], [10, 10, 0], [0, 10, 0], [0, 0, 10], [10, 0, 10], [10, 10, 10], [0, 10, 10]];
  const faces = [[0, 2, 1], [0, 3, 2], [4, 5, 6], [4, 6, 7], [0, 1, 5], [0, 5, 4], [1, 2, 6], [1, 6, 5], [2, 3, 7], [2, 7, 6], [3, 0, 4], [3, 4, 7]];
  return { positions: new Float32Array(corners.flat()), indices: new Uint32Array(faces.flat()) };
}

describe("the edge tool's prepare after a failed exact try", () => {
  it("holds no more handles than the mesh way alone", async () => {
    const cad = await worker();
    const meshOnly: CadModifierMeshPart = { ...boxMesh(), hole: false };
    const ready = await ask({ type: "prepare", parts: [meshOnly], sharpAngle: 30 });
    expect(ready.type).toBe("ready");
    const meshCount = cad.shapeCount;

    const threadPart = cadModifierThreadForShape(thread({ threadDiameter: 10, threadPitch: 1.5, height: 20 }))!;
    // A body that cannot match: the thread is built, compared and thrown away.
    const failing: CadModifierMeshPart = { ...boxMesh(), hole: false, thread: { ...threadPart, expected: { bounds: [0, 0, 0, 1, 1, 1], volume: 1 } } };
    const again = await ask({ type: "prepare", parts: [failing], sharpAngle: 30 });
    expect(again.type).toBe("ready");
    expect(cad.shapeCount).toBe(meshCount);
    await ask({ type: "dispose" });
    expect(cad.shapeCount).toBe(0);
  }, 120_000);
});
