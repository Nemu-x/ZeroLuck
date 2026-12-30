/**
 * The two animals, seen from the front and drawn within a radius of 40. They differ
 * in outline first: the goat is narrow with swept horns, the tiger wide and round.
 */

export function Goat() {
  return (
    <g className="goat">
      <ellipse className="piece-shadow" cx="0" cy="33" rx="21" ry="6" />
      {/* Horns, thick at the root and swept back to a tip. */}
      <path className="horn" d="M-5-15C-9-31-22-37-34-30C-25-29-19-23-17-9ZM5-15C9-31 22-37 34-30C25-29 19-23 17-9Z" />
      <path className="ear" d="M-15-7C-24-10-32-6-36 2C-28 6-20 5-14 1ZM15-7C24-10 32-6 36 2C28 6 20 5 14 1Z" />
      <path className="beard" d="M-7 24L0 40L7 24Z" />
      <path className="coat" d="M0-20C11-20 19-13 18-2C17 8 11 15 9 24C7 30-7 30-9 24C-11 15-17 8-18-2C-19-13-11-20 0-20Z" />
      <path className="tuft" d="M-6-20L0-7L6-20Z" />
      <circle className="eye" cx="-9" cy="0" r="2.8" />
      <circle className="eye" cx="9" cy="0" r="2.8" />
      <path className="ink" d="M-4 20L0 23L4 20M0 23V26" />
    </g>
  );
}

export function Tiger() {
  return (
    <g className="tiger">
      <ellipse className="piece-shadow" cx="0" cy="33" rx="32" ry="7" />
      <circle className="coat" cx="-26" cy="-23" r="12" />
      <circle className="coat" cx="26" cy="-23" r="12" />
      <circle className="pit" cx="-26" cy="-23" r="5" />
      <circle className="pit" cx="26" cy="-23" r="5" />
      <path className="coat" d="M0-33C23-33 37-19 38-1C39 13 32 20 26 27C19 35 9 37 0 37C-9 37-19 35-26 27C-32 20-39 13-38-1C-37-19-23-33 0-33Z" />
      <path className="muzzle" d="M0 8C9 4 20 9 20 19C20 29 10 33 0 33C-10 33-20 29-20 19C-20 9-9 4 0 8Z" />
      <path
        className="stripes"
        d="M-4-33L0-15L4-33ZM-17-29L-9-17L-10-31ZM17-29L9-17L10-31ZM-38-5L-23 0L-38 5ZM38-5L23 0L38 5ZM-35 14L-23 13L-30 22ZM35 14L23 13L30 22Z"
      />
      <path className="eye" d="M-22-5C-18-11-11-10-8-3C-13-1-18-1-22-5ZM22-5C18-11 11-10 8-3C13-1 18-1 22-5Z" />
      <path className="nose" d="M-7 9H7L0 17Z" />
      <path className="ink" d="M0 17V22M-9 21C-7 27-1 27 0 22C1 27 7 27 9 21" />
    </g>
  );
}
