/**
 * Strict per-user concurrency semaphore capping in-flight Context.dev API calls
 * to at most `maxConcurrent` (default: 2) per account uid.
 */
export class PerUserSemaphore {
  private readonly states = new Map<
    string,
    { inFlight: number; queue: Array<() => void> }
  >();
  private readonly maxPerUserObserved = new Map<string, number>();

  constructor(public readonly maxConcurrent: number = 2) {
    if (maxConcurrent < 1) {
      throw new Error('maxConcurrent must be >= 1');
    }
  }

  async run<T>(uid: string, fn: () => Promise<T>): Promise<T> {
    let state = this.states.get(uid);
    if (!state) {
      state = { inFlight: 0, queue: [] };
      this.states.set(uid, state);
    }

    if (state.inFlight >= this.maxConcurrent) {
      await new Promise<void>((resolve) => {
        state!.queue.push(resolve);
      });
    }

    state.inFlight += 1;
    const prevMax = this.maxPerUserObserved.get(uid) ?? 0;
    if (state.inFlight > prevMax) {
      this.maxPerUserObserved.set(uid, state.inFlight);
    }

    try {
      return await fn();
    } finally {
      state.inFlight -= 1;
      const next = state.queue.shift();
      if (next) {
        next();
      } else if (state.inFlight === 0) {
        this.states.delete(uid);
      }
    }
  }

  getInFlight(uid: string): number {
    return this.states.get(uid)?.inFlight ?? 0;
  }

  getMaxObserved(uid: string): number {
    return this.maxPerUserObserved.get(uid) ?? 0;
  }
}
