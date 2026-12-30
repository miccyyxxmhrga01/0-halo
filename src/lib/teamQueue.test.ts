import { expect, it, vi } from 'vitest';
import { runDrafts } from './teamQueue';

it('bounds simultaneous drafts, serializes identical sessions and saves a time slot', async () => {
  vi.useFakeTimers();
  try {
    const benchmark = async (parallel: boolean) => {
      const start = Date.now();
      const active = new Set<string>();
      const lanes = ['a', 'a', 'b', 'c'];
      let peak = 0;
      const pending = runDrafts(lanes, async i => {
        expect(active.has(lanes[i])).toBe(false);
        active.add(lanes[i]);
        peak = Math.max(peak, active.size);
        await new Promise(resolve => setTimeout(resolve, 100));
        active.delete(lanes[i]);
      }, () => false, parallel);
      await vi.runAllTimersAsync();
      await pending;
      return [Date.now() - start, peak];
    };
    expect(await benchmark(false)).toEqual([400, 1]);
    expect(await benchmark(true)).toEqual([200, 2]);
  } finally { vi.useRealTimers(); }
});

it('does not dequeue more workers after stop', async () => {
  let stopped = false;
  const seen: number[] = [];
  await runDrafts(['a','b','c'], async i => {
    seen.push(i);
    await Promise.resolve();
    stopped = true;
  }, () => stopped, true);
  expect(seen).toEqual([0,1]);
});
