import type { Messages } from '@zeroluck/localization';
import { en as nineEn, ru as nineRu } from '../morris/texts';

/** Only what differs from Nine Men's Morris. */
export const en = {
  ...nineEn,
  'turn.move.text': 'One step along a line, diagonals included',
  'result.full': 'All 24 points are taken, so nobody can move',
  'room.invite.message': 'Let’s play Twelve Men’s Morris',
  'rules.goal.text':
    'Leave your opponent with two pieces, or with no legal move. Each side has twelve pieces and Ivory starts.',
  'rules.nine': 'If you know Nine Men’s Morris',
  'rules.nine.text':
    'Three things change. Four diagonals join the corners of the squares, each side has twelve pieces instead of nine, and the game can end in a draw because the board is full. Everything else stays the same.',
  'rules.mill.text':
    'Three of your pieces in a row along a line form a mill, and the diagonals count like any other line. Each time you close a mill, take one opposing piece off the board.',
  'rules.several': 'Several mills at once',
  'rules.several.text':
    'Three lines meet at every corner, so one piece can close up to three mills. That still takes only one piece.',
  'rules.phases.text':
    'First, take turns placing pieces on empty points. Once your hand is empty, move one piece per turn to a neighbouring empty point along any line, diagonals included.',
  'rules.full': 'Full board',
  'rules.full.text':
    'Twenty-four pieces fit exactly on twenty-four points. If all of them are on the board after placing, nobody can move and the game is a draw. If the last piece closes a mill, the capture comes first and the game goes on.',
  'rules.draw': 'Other draws',
  'learn.placing.done': 'Twelve pieces each, one at a time. Together they could fill the whole board.',
  'learn.mill': 'Diagonal mill',
  'learn.mill.text': 'On this board the diagonals are lines too. Two of your pieces share one. Complete it.',
  'learn.mill.done': 'Three in a row is a mill, on a diagonal as well. Every mill earns you a capture.',
  'learn.several': 'Three mills at once',
  'learn.several.text':
    'Three lines meet at every corner. Find the corner that closes three mills at once, then take a piece.',
  'learn.several.done': 'Three mills, but only one capture: a turn never takes more than one piece.',
  'learn.capture.text':
    'You have closed a mill. Take a Graphite piece. A diagonal mill protects its pieces like any other.',
  'learn.moving.text':
    'All pieces are on the board, so now they move: one step along a line. Use a diagonal to close the top row.',
  'learn.moving.done': 'Corners have a diagonal step as well, so there are more ways to a mill, and more ways out.',
  'learn.double.text':
    'One piece can swing along a diagonal between two mills and close one every turn. Do it twice and capture each time.',
  'learn.flying.text':
    'You are down to three pieces, so any of them can fly to any empty point. Close a diagonal mill.',
  'learn.full': 'Full board',
  'learn.full.text':
    'Two points are free, and each side has one piece left. Do not let Graphite close a mill with the last one.',
  'learn.full.done':
    'All 24 points are taken and nobody can move: a draw. A mill with the last piece would have meant a capture, and the game would have gone on.',
} satisfies Messages;

export const ru: Record<keyof typeof en, string> = {
  ...nineRu,
  'turn.move.text': 'На один шаг вдоль линии, можно и по диагонали',
  'result.full': 'Заняты все 24 пункта, ходить некуда',
  'room.invite.message': 'Сыграем в «Мельницу на двенадцать»?',
  'rules.goal.text':
    'Оставить соперника с двумя фишками или без единого хода. У каждой стороны по двенадцать фишек, начинают светлые.',
  'rules.nine': 'Если вы знаете «Мельницу»',
  'rules.nine.text':
    'Отличий три. Углы квадратов соединены четырьмя диагоналями, фишек не девять, а двенадцать, и партия может закончиться вничью из-за заполненной доски. Всё остальное так же.',
  'rules.mill.text':
    'Три ваши фишки подряд на одной линии — это мельница, и диагонали считаются наравне с другими линиями. Закрыв мельницу, снимите с доски одну фишку соперника.',
  'rules.several': 'Несколько мельниц сразу',
  'rules.several.text':
    'В каждом углу сходятся три линии, поэтому одна фишка может закрыть до трёх мельниц. Снимают всё равно только одну фишку.',
  'rules.phases.text':
    'Сначала игроки по очереди ставят фишки на свободные пункты. Когда запас кончился, за ход передвигают одну фишку на соседний свободный пункт вдоль любой линии, в том числе по диагонали.',
  'rules.full': 'Заполненная доска',
  'rules.full.text':
    'Двадцать четыре фишки как раз занимают двадцать четыре пункта. Если после расстановки на доске стоят они все, ходить некуда и партия кончается вничью. Если последняя фишка закрыла мельницу, сначала идёт взятие, и игра продолжается.',
  'rules.draw': 'Другие ничьи',
  'learn.placing.done': 'По двенадцать фишек, по одной за ход. Вместе они могут занять всю доску.',
  'learn.mill': 'Мельница по диагонали',
  'learn.mill.text': 'На этой доске диагонали — тоже линии. На одной из них стоят две ваши фишки. Добавьте третью.',
  'learn.mill.done': 'Три в ряд — это мельница, в том числе по диагонали. Каждая мельница даёт право на взятие.',
  'learn.several': 'Три мельницы сразу',
  'learn.several.text':
    'В каждом углу сходятся три линии. Найдите угол, который закроет сразу три мельницы, и снимите фишку.',
  'learn.several.done': 'Мельниц три, а взятие одно: больше одной фишки за ход не снимают.',
  'learn.capture.text':
    'Вы закрыли мельницу. Снимите тёмную фишку. Мельница на диагонали защищает свои фишки, как и любая другая.',
  'learn.moving.text':
    'Все фишки на доске, теперь они ходят: на один шаг вдоль линии. Закройте верхний ряд ходом по диагонали.',
  'learn.moving.done': 'Из углов можно ходить и по диагонали: больше путей к мельнице и больше выходов.',
  'learn.double.text':
    'Одна фишка может ходить по диагонали между двумя мельницами и каждый раз закрывать одну из них. Сделайте так дважды и оба раза снимите фишку.',
  'learn.flying.text':
    'У вас осталось три фишки, и теперь любая может прыгнуть на любой свободный пункт. Закройте мельницу на диагонали.',
  'learn.full': 'Заполненная доска',
  'learn.full.text':
    'Свободны два пункта, и у каждой стороны осталось по одной фишке. Не дайте тёмным закрыть мельницу последней фишкой.',
  'learn.full.done':
    'Заняты все 24 пункта, ходить некуда — ничья. Если бы последняя фишка закрыла мельницу, было бы взятие, и игра продолжилась бы.',
};
