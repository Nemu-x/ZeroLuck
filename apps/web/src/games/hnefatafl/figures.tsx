/**
 * The pieces from above, within a radius of 40. Outline tells them apart before
 * colour does: attackers are square stones on their corner, the others are round,
 * and the king is the large one with the crown.
 */

export function Attacker() {
  return (
    <g className="tafl-attacker">
      <path className="piece-shadow" d="M3-31L38 4L3 39L-32 4Z" />
      <path className="face" d="M0-37L37 0L0 37L-37 0Z" />
      <path className="facet" d="M0-37V-12L12 0H37ZM0 37V12L-12 0H-37Z" />
      <path className="brass" d="M0-12L12 0L0 12L-12 0Z" />
    </g>
  );
}

export function Defender() {
  return (
    <g className="tafl-defender">
      <circle className="piece-shadow" cx="3" cy="4" r="31" />
      <circle className="face" r="30" />
      <circle className="groove-ring" r="19" />
      <circle className="knob" r="8" />
    </g>
  );
}

export function King() {
  return (
    <g className="tafl-king">
      <circle className="piece-shadow" cx="3" cy="4" r="40" />
      <circle className="face" r="39" />
      <circle className="rim" r="33" />
      <path className="crown" d="M-21 15L-25-12L-11-1L0-20L11-1L25-12L21 15Z" />
      <circle className="gem" cy="7" r="4.5" />
    </g>
  );
}
