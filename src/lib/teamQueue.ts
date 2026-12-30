// Only explicitly independent drafts enter this queue. A lane names one session
// family (including the model when a provider supports independent sessions).
export async function runDrafts(
  lanes: string[],
  dispatch: (index: number) => Promise<void>,
  stopped: () => boolean,
  parallel: boolean,
) {
  const waiting = lanes.map((_, i) => i);
  const occupied = new Set<string>();
  const consume = async () => {
    while (!stopped()) {
      const next = waiting.findIndex(i => !occupied.has(lanes[i]));
      if (next < 0) return;
      const [i] = waiting.splice(next, 1);
      occupied.add(lanes[i]);
      try { await dispatch(i); }
      finally { occupied.delete(lanes[i]); }
    }
  };
  await Promise.all(Array.from({ length: parallel ? 2 : 1 }, consume));
}
