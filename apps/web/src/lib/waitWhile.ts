/**
 * Waits while `pending()` says so, checking every `stepMs`, for at most `maxMs`. Returns "done" once it no longer is,
 * "stopped" as soon as `stopped()` says the caller is gone (the editor closed meanwhile), and "timedOut" when the time ran
 * out. Made for the AI bridge, which waits for a resized sketch body to be built again before its next command
 * (Discussion #2591); `sleep` and `now` can be replaced in tests.
 */
export type WaitWhileOutcome = "done" | "stopped" | "timedOut";

export async function waitWhile(
  pending: () => boolean,
  options: {
    maxMs: number;
    stepMs?: number;
    stopped?: () => boolean;
    sleep?: (ms: number) => Promise<void>;
    now?: () => number;
  },
): Promise<WaitWhileOutcome> {
  const stepMs = options.stepMs ?? 100;
  const stopped = options.stopped ?? (() => false);
  const sleep = options.sleep ?? ((ms: number) => new Promise<void>((resolve) => setTimeout(resolve, ms)));
  const now = options.now ?? (() => Date.now());
  const until = now() + Math.max(0, options.maxMs);
  for (;;) {
    if (stopped()) return "stopped";
    if (!pending()) return "done";
    if (now() >= until) return "timedOut";
    await sleep(stepMs);
  }
}
