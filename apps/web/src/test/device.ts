import type { MatchState } from '@zeroluck/network';
import { type InMemoryHub, InMemoryTransport } from '@zeroluck/network/memory';
import type { GameRecord, Room } from '@zeroluck/storage';
import { expect, vi } from 'vitest';
import { OnlineGame } from '../online/game';
import type { TableState } from '../play/controller';
import type { Game } from '../play/definition';

const open = new Set<OnlineGame>();
export async function closeAll(): Promise<void> {
  await Promise.all([...open].map((game) => game.stop()));
  open.clear();
}

let ids = 0;
/** One device: what it saved, what it archived and what it heard. */
export class Device {
  room: Room | null;
  readonly archived: GameRecord[] = [];
  readonly events: string[] = [];
  game!: OnlineGame;
  line!: InMemoryTransport;

  constructor(
    readonly definition: Game,
    readonly hub: InMemoryHub,
    readonly name: string,
    readonly hosting: Room['hosting'] = null,
  ) {
    this.room = null;
  }

  async enter(): Promise<void> {
    const blank: Room = {
      v: 1,
      roomId: 'r',
      secret: 's',
      gameId: this.definition.id,
      hosting: this.hosting,
      session: null,
      game: null,
      round: 0,
      archived: false,
      updatedAt: 0,
    };
    this.line = new InMemoryTransport(this.hub, `${this.name}${++ids}`);
    // Through JSON, as the browser would keep it.
    const room = JSON.parse(JSON.stringify(this.room ?? blank)) as Room;
    this.game = OnlineGame.open(this.definition, room, this.line, {
      rooms: { save: (saved) => (this.room = saved), remove: () => (this.room = null) },
      archive: async (record) => void this.archived.push(record),
      newId: () => `id${++ids}`,
      onEvent: (event) => this.events.push(event),
    });
    open.add(this.game);
    await this.game.start();
  }

  /** The page is gone without a goodbye. */
  crash(): void {
    this.line.drop();
    open.delete(this.game);
    void this.game.stop();
  }

  get match(): MatchState {
    return this.game.getState().match;
  }
  get table(): TableState {
    const { table } = this.game.getState();
    if (!table) throw new Error('not paired');
    return table;
  }
}

export const settled = (...devices: Device[]) =>
  vi.waitFor(() => {
    for (const { match } of devices) expect(match.status).toBe('playing');
    expect(new Set(devices.map((d) => d.match.moves.join())).size).toBe(1);
  }, 5_000);
