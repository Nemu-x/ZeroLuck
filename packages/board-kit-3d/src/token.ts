import { Color, Group, Vector3 } from 'three';
import { Glow, MARKS } from './glow';

/** A piece in the scene. `floor` is where it stands; `lift` and `hop` raise it from there. */
export class Token {
  readonly group = new Group();
  readonly body = new Group();
  readonly floor = new Vector3();
  readonly shade: Glow;
  lift = 0;
  hop = 0;
  /** Where `lift` is heading. */
  raised = false;

  /** `spread` is the width of the contact shadow relative to a piece 0.8 across. */
  constructor(
    turn: number,
    scale = 1,
    private readonly spread = 1,
  ) {
    this.shade = new Glow(MARKS.contact, new Color(0, 0, 0), 1, [1.3, 1.3], 'shadow');
    this.body.rotation.y = turn;
    this.group.scale.setScalar(scale);
    this.shade.set('uAlpha', 1);
    this.shade.position.y = 0.004;
    this.group.add(this.body, this.shade);
  }

  settle() {
    const height = this.lift + this.hop;
    this.group.position.copy(this.floor);
    this.body.position.y = height;
    this.shade.set('uAlpha', 0.95 / (1 + height * 5));
    this.shade.scale.setScalar(this.spread * (1 + height * 0.35));
  }

  dispose() {
    this.group.removeFromParent();
    this.shade.dispose();
  }
}
