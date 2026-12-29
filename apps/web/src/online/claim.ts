/**
 * Two tabs on one match would fight over the seat, so only the tab that holds the
 * lock may connect. Resolves to false if another tab keeps it.
 *
 * The lock is kept until `released` settles. `onLost` is called if another tab
 * takes it over with `steal`.
 */
export function claimRoom(
  roomId: string,
  { steal, released, onLost }: { steal: boolean; released: Promise<unknown>; onLost: () => void },
): Promise<boolean> {
  const { locks } = navigator;
  if (!locks) return Promise.resolve(true);
  return new Promise((resolve) => {
    let held = false;
    // The wait covers a page that is just being left or reloaded.
    const options = steal ? { steal } : { signal: AbortSignal.timeout(3_000) };
    locks
      .request(`zeroluck-room-${roomId}`, options, () => {
        held = true;
        resolve(true);
        return released;
      })
      .catch(() => {
        if (held) onLost();
        else resolve(false);
      });
  });
}
