import { type Invite, inviteUrl } from '@zeroluck/network/invite';
import { type ReactNode, useEffect, useMemo, useRef, useState, useSyncExternalStore } from 'react';
import { encode } from 'uqr';
import { useGame } from '../app/game';
import { useT } from '../app/i18n';
import { href, navigate, roomRoute } from '../app/router';
import { rooms } from '../app/services';
import type { OnlineGame } from '../online/game';
import { type Problem, problemOf } from '../online/problems';
import { useOnlineGame } from '../online/useOnlineGame';
import { reloadFresh } from '../pwa/app';
import { isApp } from '../pwa/install';
import { GameArt } from '../ui/GameArt';
import { Message, Page } from '../ui/Page';
import { OnlineTable } from './OnlineTable';

/** Without WebRTC the match goes through relays. */
const supported = () => Boolean(globalThis.crypto?.subtle);

/** Everything between opening an invite link and the end of the match. */
export default function RoomScreen({ invite }: { invite: Invite }) {
  const { game, t } = useGame();
  // Whoever made this room or played in it has already agreed to connect.
  const [agreed, setAgreed] = useState(() => rooms.get(invite.roomId) !== null);
  const usable = supported();
  const { opening, takeOver } = useOnlineGame(game, invite, usable && agreed);

  if (!usable) {
    return (
      <Page back={href.home}>
        <Message title={t('room.unsupported')} text={t('room.unsupported.text')} />
      </Page>
    );
  }
  if (!agreed) return <Join onJoin={() => setAgreed(true)} />;
  switch (opening.step) {
    case 'opening':
      return <Waiting title={t('room.connecting')} />;
    case 'elsewhere':
      return (
        <Page back={href.home}>
          <Message title={t('room.elsewhere')} text={t('room.elsewhere.text')}>
            <button type="button" className="button primary" onClick={takeOver}>
              {t('room.here')}
            </button>
          </Message>
        </Page>
      );
    case 'outdated':
      return (
        <Page back={href.home}>
          <Message title={t('game.otherRules')} text={t('game.otherRules.text')}>
            <a className="button primary" href={href.setup(game.id)}>
              {t('game.new')}
            </a>
          </Message>
        </Page>
      );
    case 'broken':
      return (
        <Page back={href.home}>
          <Message title={t('problem.transport')} text={t('problem.transport.text')}>
            <ReloadButton />
          </Message>
        </Page>
      );
    case 'open':
      return <Match online={opening.game} invite={invite} />;
  }
}

function ReloadButton() {
  const t = useT();
  return (
    <button type="button" className="button primary" onClick={() => void reloadFresh()}>
      {t('app.reload')}
    </button>
  );
}

function Join({ onJoin }: { onJoin: () => void }) {
  const { game, name, t } = useGame();
  return (
    <Page back={href.home} className="setup">
      <GameArt id={game.id} />
      <div className="room">
        <p className="lead">{name}</p>
        <h1>{t('room.join')}</h1>
        <p>{t('room.ip')}</p>
        <div className="row">
          <button type="button" className="button primary large" onClick={onJoin}>
            {t('room.join.action')}
          </button>
          <a className="text-link" href={href.rules(game.id)}>
            {t('setup.readRules')}
          </a>
        </div>
        {!isApp() && <InApp />}
      </div>
    </Page>
  );
}

/** For those who have the app: a phone may open the link in the browser all the same. */
function InApp() {
  const t = useT();
  const field = useRef<HTMLInputElement>(null);
  const [copied, setCopied] = useState<boolean | null>(null);
  const copy = async () => {
    try {
      await navigator.clipboard.writeText(location.href);
      setCopied(true);
    } catch {
      setCopied(false);
    }
  };
  useEffect(() => field.current?.select(), [copied]);
  return (
    <div className="in-app">
      <h2>{t('join.app')}</h2>
      {copied === null ? (
        <button type="button" className="button" onClick={() => void copy()}>
          {t('join.app.action')}
        </button>
      ) : (
        <ol role="status">
          <li>{t(copied ? 'join.app.copied' : 'join.app.copy')}</li>
          <li>{t('join.app.open')}</li>
          <li>{t('join.app.press')}</li>
        </ol>
      )}
      {copied === false && (
        <input ref={field} className="link-field" readOnly value={location.href} aria-label={t('room.link')} />
      )}
    </div>
  );
}

function Waiting({ title, text, children }: { title: string; text?: string; children?: ReactNode }) {
  return (
    <Page back={href.home}>
      <div className="message">
        <h1 className="thinking">{title}</h1>
        <div role="status">{text && <p>{text}</p>}</div>
        <div className="row">{children}</div>
      </div>
    </Page>
  );
}

function Match({ online, invite }: { online: OnlineGame; invite: Invite }) {
  const { game, t } = useGame();
  const { match, table } = useSyncExternalStore(online.subscribe, online.getState);
  const problem = problemOf(t, match);

  // The table replaces the page the keyboard was on.
  const paired = table !== null;
  const wasPaired = useRef(paired);
  useEffect(() => {
    if (paired && !wasPaired.current) document.getElementById('content')?.focus({ preventScroll: true });
    wasPaired.current = paired;
  }, [paired]);

  if (table) return <OnlineTable online={online} match={match} table={table} />;
  if (problem?.final) {
    return (
      <Page back={href.home}>
        <Message title={problem.title} text={problem.text}>
          {problem.name === 'version' && <ReloadButton />}
          <a className="button" href={href.setup(game.id)}>
            {t('game.new')}
          </a>
        </Message>
      </Page>
    );
  }
  if (match.role === 'host') {
    return <InviteFriend online={online} invite={invite} problem={problem} connected={match.status !== 'connecting'} />;
  }
  if (problem) {
    return (
      <Page back={href.home}>
        <Message title={problem.title} text={problem.text}>
          <button type="button" className="button primary" onClick={() => void online.retry()}>
            {t('turn.retry')}
          </button>
        </Message>
      </Page>
    );
  }
  const alone = match.status === 'waiting';
  return (
    <Waiting
      title={t(alone ? 'room.waiting' : 'room.connecting')}
      {...(alone ? { text: t('room.waitingHost.text') } : {})}
    >
      <a className="button" href={href.home}>
        {t('game.cancel')}
      </a>
    </Waiting>
  );
}

/** Drawn here, so that no service ever sees the link. Always dark on white for the camera. */
function QrCode({ text }: { text: string }) {
  const t = useT();
  const { path, size } = useMemo(() => {
    const { data, size } = encode(text, { ecc: 'M', border: 3 });
    const cells = data.flatMap((row, y) => row.flatMap((dark, x) => (dark ? `M${x} ${y}h1v1h-1z` : [])));
    return { path: cells.join(''), size };
  }, [text]);
  return (
    <svg className="qr" viewBox={`0 0 ${size} ${size}`} role="img" aria-label={t('room.qr')}>
      <path d={path} />
    </svg>
  );
}

function InviteFriend({
  online,
  invite,
  problem,
  connected,
}: {
  online: OnlineGame;
  invite: Invite;
  problem: Problem | null;
  connected: boolean;
}) {
  const { game, t } = useGame();
  const link = inviteUrl(location.origin + location.pathname, invite, roomRoute(game.id));
  const field = useRef<HTMLInputElement>(null);
  const [copied, setCopied] = useState(false);
  useEffect(() => {
    if (!copied) return;
    const timer = setTimeout(() => setCopied(false), 2_500);
    return () => clearTimeout(timer);
  }, [copied]);

  const copy = async () => {
    try {
      await navigator.clipboard.writeText(link);
      setCopied(true);
    } catch {
      // Not allowed here: leave the link selected for the person to copy.
      field.current?.select();
    }
  };
  const share = async () => {
    try {
      await navigator.share({ title: 'ZeroLuck', text: t('room.invite.message'), url: link });
    } catch {
      // Closing the share sheet is not an error.
    }
  };
  const cancel = async () => {
    await online.stop();
    rooms.remove(invite.roomId);
    navigate(href.setup(game.id), true);
  };
  const canShare = typeof navigator.share === 'function';

  return (
    <Page back={href.home} className="room-invite">
      <div className="room">
        <h1>{t('room.invite')}</h1>
        <p>{t('room.invite.text')}</p>
        <input
          ref={field}
          className="link-field"
          readOnly
          value={link}
          aria-label={t('room.link')}
          onFocus={(e) => e.target.select()}
        />
        <div className="row">
          {canShare && (
            <button type="button" className="button primary" onClick={() => void share()}>
              {t('room.share')}
            </button>
          )}
          <button type="button" className={canShare ? 'button' : 'button primary'} onClick={() => void copy()}>
            {t(copied ? 'room.copied' : 'room.copy')}
          </button>
          <button type="button" className="button quiet" onClick={() => void cancel()}>
            {t('game.cancel')}
          </button>
        </div>
        <div className="room-status">
          <div role="status">
            <h2 className={problem ? '' : 'thinking'}>
              {problem?.title ?? t(connected ? 'room.waiting' : 'room.connecting')}
            </h2>
            {problem && <p>{problem.text}</p>}
            {copied && <span className="sr-only">{t('room.copied')}</span>}
          </div>
          {problem && problem.name !== 'linkHost' && (
            <button type="button" className="button" onClick={() => void online.retry()}>
              {t('turn.retry')}
            </button>
          )}
        </div>
      </div>
      <QrCode text={link} />
    </Page>
  );
}
