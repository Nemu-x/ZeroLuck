import type { BoardProps, RaumschachMove, RaumschachView } from '@zeroluck/engine';

export type { RaumschachMove, RaumschachView } from '@zeroluck/engine';

export type RaumschachBoardProps = BoardProps<RaumschachView, RaumschachMove>;
