/** What Chromium browsers tell about the battery. Others do not, and then nothing is assumed. */
interface Battery extends EventTarget {
  readonly charging: boolean;
  readonly level: number;
}
type WithBattery = Navigator & { getBattery?: () => Promise<Battery> };

/** Where phones and laptops start to warn as well. */
const LOW = 0.2;

const source = typeof navigator === 'undefined' ? null : (navigator as WithBattery);
export const canTellBattery = typeof source?.getBattery === 'function';

const listeners = new Set<() => void>();
let low = false;
let asked = false;

async function ask(): Promise<void> {
  try {
    const battery = await source?.getBattery?.();
    if (!battery) return;
    const look = () => {
      const next = !battery.charging && battery.level <= LOW;
      if (next === low) return;
      low = next;
      for (const listener of listeners) listener();
    };
    battery.addEventListener('levelchange', look);
    battery.addEventListener('chargingchange', look);
    look();
  } catch {
    // The browser may refuse. The switch in the settings remains.
  }
}

/** The device runs on a battery that is nearly empty. False until the browser has said so. */
export const isBatteryLow = (): boolean => low;

export function watchBattery(listener: () => void): () => void {
  if (!asked) {
    asked = true;
    void ask();
  }
  listeners.add(listener);
  return () => listeners.delete(listener);
}
