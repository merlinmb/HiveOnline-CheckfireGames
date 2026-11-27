import type { Color, Hand, PlayerRef } from '../types';
import type { BotLevel } from '../../shared/difficulty';
import { levelLabel } from '../../shared/difficulty';
import { BugIcon } from './BugIcon';
import { HandSummary } from './HandRack';
import { PlayerAvatar } from './PlayerAvatar';
import { Badge } from './Ui';

export function StatusDot({ active }: { active: boolean }) {
  return <span className={`turn-dot ${active ? 'is-active' : ''}`} aria-hidden="true" />;
}

export function PlayerCard({
  player,
  color,
  isYou,
  active,
  queenPlaced,
  hand,
  winner,
  botLevel,
  rating = null,
  rated = false,
  waitingLabel = 'Waiting for a challenger',
}: {
  player: PlayerRef | null;
  /** The seat's rating, when the page knows it (your own). */
  rating?: number | null;
  /** Whether the match counts for rating. */
  rated?: boolean;
  color: Color;
  isYou: boolean;
  active: boolean;
  queenPlaced: boolean;
  hand: Hand | null;
  winner?: boolean;
  /** Difficulty the computer is seated at, when this seat is the bot. */
  botLevel?: BotLevel | null;
  waitingLabel?: string;
}) {
  return (
    <div className={`player-card player-card-${color} ${active ? 'is-active' : ''} ${winner ? 'is-winner' : ''}`}>
      <div className="player-card-top">
        <span className={`color-chip color-chip-${color}`} />
        <span className="player-color-label">{color === 'white' ? 'Ivory' : 'Onyx'}</span>
        {isYou ? <Badge tone="gold">You</Badge> : null}
        {player?.isBot ? <Badge tone="blue">Computer</Badge> : null}
        {player?.isBot && botLevel ? (
          <Badge tone="gold">{levelLabel(botLevel)}</Badge>
        ) : null}
        {player?.isGuest ? <Badge tone="muted">Guest</Badge> : null}
        {active ? (
          <span className="to-move">
            <StatusDot active />
            To move
          </span>
        ) : null}
      </div>

      <div className="player-card-main">
        {player ? (
          <>
            <PlayerAvatar
              name={player.username}
              size={44}
              isGuest={player.isGuest}
              isBot={player.isBot}
            />
            <div className="player-identity">
              <div className="player-name">{player.username}</div>
              <div className="player-meta">
                {player.isBot ? (
                  <>
                    <span className="rating-value">BugSwarm AI</span>
                    <span className="meta-sep">·</span>
                    <span>unrated</span>
                  </>
                ) : (
                  <>
                    {rating != null ? (
                      <>
                        <span className="rating-value">{Math.round(rating)}</span>
                        <span className="meta-sep">·</span>
                      </>
                    ) : null}
                    <span>{rated ? 'Rated game' : 'Unrated game'}</span>
                  </>
                )}
              </div>
            </div>
          </>
        ) : (
          <>
            <span className="avatar avatar-empty" aria-hidden="true">
              ?
            </span>
            <div className="player-identity">
              <div className="player-name muted">{waitingLabel}</div>
              <div className="player-meta">Invite a friend with the table code</div>
            </div>
          </>
        )}
      </div>

      <div className="player-card-foot">
        <span className={`queen-status ${queenPlaced ? 'is-placed' : 'is-waiting'}`}>
          <BugIcon bug="queen" size={16} />
          {queenPlaced ? 'Queen placed' : 'Queen in hand'}
        </span>
        {hand ? <HandSummary hand={hand} color={color} /> : null}
      </div>
    </div>
  );
}
