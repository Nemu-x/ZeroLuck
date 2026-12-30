import { href } from '../app/router';
import { Icon } from './icons';

/** The top of a table: what is played, and the way out in words. */
export function TableBar({ title, text, exit }: { title: string; text?: string; exit: string }) {
  return (
    <header className="table-bar">
      <a className="exit" href={href.home}>
        <Icon name="back" />
        {exit}
      </a>
      <div>
        <h1>{title}</h1>
        {text && <p>{text}</p>}
      </div>
    </header>
  );
}
