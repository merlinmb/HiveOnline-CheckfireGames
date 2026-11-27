import { useEffect, useState } from 'react';
import { Link } from 'react-router-dom';
import { api, ApiError } from '../api';
import { useAuth } from '../auth';
import { BugIcon } from '../components/BugIcon';
import { PlayerAvatar } from '../components/PlayerAvatar';
import { Badge, EmptyState, Spinner } from '../components/Ui';
import type { LeaderboardEntry } from '../types';

function rankMedal(rank: number): string {
  // 11th/12th/13th are the exception to the 1st/2nd/3rd pattern.
  const lastTwo = rank % 100;
  if (lastTwo >= 11 && lastTwo <= 13) return `${rank}th`;
  switch (rank % 10) {
    case 1:
      return `${rank}st`;
    case 2:
      return `${rank}nd`;
    case 3:
      return `${rank}rd`;
    default:
      return `${rank}th`;
  }
}

const shown = (rating: number | null) => (rating == null ? '—' : String(Math.round(rating)));

// The API ladder (GET /api/bugswarm/leaderboard): Glicko-2, top 50, no test
// or deleted accounts. It needs a signed-in player.
export default function Leaderboard() {
  const { user } = useAuth();
  const [entries, setEntries] = useState<LeaderboardEntry[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    if (!user) {
      setLoading(false);
      return;
    }
    let active = true;
    api
      .leaderboard()
      .then((result) => {
        if (active) setEntries(result);
      })
      .catch((caught: unknown) => {
        if (!active) return;
        setError(caught instanceof ApiError ? caught.message : 'Could not load the leaderboard.');
      })
      .finally(() => {
        if (active) setLoading(false);
      });
    return () => {
      active = false;
    };
  }, [user?.id]);

  const me = user ? entries.find((entry) => entry.id === user.id) ?? null : null;
  const podium = entries.slice(0, 3);
  const rest = entries.slice(3);
  const topRating = entries[0]?.rating ?? null;

  return (
    <div className="page leaderboard-page">
      <header className="page-head leaderboard-head">
        <div>
          <div className="eyebrow">The ladder</div>
          <h1>Who owns the swarm?</h1>
          <p>
            Every game against a player moves the needle once both of you have moved. Ratings use
            Glicko-2 and start at 1500; the top of this table is earned one surround at a time.
          </p>
        </div>
        <div className="lobby-head-stats">
          <div className="head-stat">
            <span className="head-stat-value">{entries.length}</span>
            <span className="head-stat-label">rated players</span>
          </div>
          <div className="head-stat">
            <span className="head-stat-value">{shown(topRating)}</span>
            <span className="head-stat-label">top rating</span>
          </div>
          {me?.rank ? (
            <div className="head-stat">
              <span className="head-stat-value">#{me.rank}</span>
              <span className="head-stat-label">your rank</span>
            </div>
          ) : null}
        </div>
      </header>

      {!user ? null : loading ? (
        <div className="panel">
          <Spinner label="Counting the swarm…" />
        </div>
      ) : error ? (
        <div className="form-error">{error}</div>
      ) : entries.length === 0 ? (
        <div className="panel leaderboard-empty">
          <EmptyState title="The ladder is empty" icon={<BugIcon bug="queen" size={52} />}>
            No rated games have been completed yet. Open a table, finish a game against a player,
            and you could be the first name on this board.
          </EmptyState>
          <div className="button-row centered">
            <Link to="/lobby" className="btn btn-primary">
              Open the first table
            </Link>
          </div>
        </div>
      ) : (
        <>
          <div className="podium-grid">
            {podium.map((entry) => (
              <article
                className={`podium-card podium-${entry.rank} ${entry.id === user.id ? 'is-you' : ''}`}
                key={entry.id}
              >
                <div className="podium-rank">{rankMedal(entry.rank ?? 0)}</div>
                <div className="podium-avatar">
                  <PlayerAvatar name={entry.username} size={entry.rank === 1 ? 68 : 56} />
                  {entry.rank === 1 ? (
                    <span className="podium-crown">
                      <BugIcon bug="queen" size={22} />
                    </span>
                  ) : null}
                </div>
                <h3>{entry.username}</h3>
                <div className="podium-rating">{shown(entry.rating)}</div>
                <div className="podium-meta">
                  <span>{entry.games} rated</span>
                  <span>·</span>
                  <span>± {shown(entry.ratingRd)}</span>
                </div>
                {entry.id === user.id ? <Badge tone="gold">You</Badge> : null}
              </article>
            ))}
          </div>

          <section className="panel ladder-panel">
            <div className="ladder-head">
              <div>
                <h2>The top 50</h2>
                <p>Ratings update as soon as a rated game finishes.</p>
              </div>
              <span className="ladder-legend">
                <span className="legend-dot" /> provisional for the first 5 games
              </span>
            </div>

            <div className="ladder-table" role="table" aria-label="Leaderboard">
              <div className="ladder-row ladder-header" role="row">
                <span role="columnheader">Rank</span>
                <span role="columnheader">Player</span>
                <span role="columnheader" className="ladder-num">
                  Rating
                </span>
                <span role="columnheader" className="ladder-num ladder-hide-sm">
                  Games
                </span>
                <span role="columnheader" className="ladder-num ladder-hide-sm">
                  ±
                </span>
                <span role="columnheader" className="ladder-num ladder-hide-xs">
                  Status
                </span>
              </div>

              {rest.map((entry) => (
                <div className={`ladder-row ${entry.id === user.id ? 'is-you' : ''}`} role="row" key={entry.id}>
                  <span className="ladder-rank" role="cell">
                    {entry.rank}
                  </span>
                  <span className="ladder-player" role="cell">
                    <PlayerAvatar name={entry.username} size={32} />
                    <span className="ladder-name">{entry.username}</span>
                    {entry.id === user.id ? <Badge tone="gold">You</Badge> : null}
                  </span>
                  <span className="ladder-rating" role="cell">
                    {shown(entry.rating)}
                  </span>
                  <span className="ladder-num ladder-hide-sm" role="cell">
                    {entry.games}
                  </span>
                  <span className="ladder-num ladder-hide-sm" role="cell">
                    {shown(entry.ratingRd)}
                  </span>
                  <span className="ladder-num ladder-hide-xs" role="cell">
                    {entry.provisional ? 'Provisional' : 'Established'}
                  </span>
                </div>
              ))}

              {podium.length > 0 ? (
                <div className="ladder-row ladder-podium-note">
                  <span className="ladder-rank">★</span>
                  <span className="ladder-player">
                    <span className="ladder-name">
                      {podium.map((entry) => entry.username).join(' · ')} lead the swarm
                    </span>
                  </span>
                  <span />
                  <span />
                  <span />
                </div>
              ) : null}
            </div>
          </section>
        </>
      )}

      {user ? (
        <section className="panel your-standing">
          <div className="your-standing-left">
            <PlayerAvatar name={user.username} size={52} />
            <div>
              <div className="eyebrow">Your standing</div>
              <h2>{user.username}</h2>
              <p>
                {me?.rank
                  ? `Ranked #${me.rank} of ${entries.length} with ${me.games} rated games played.`
                  : user.rankedGames > 0
                    ? 'Rated, but not in the top 50 yet.'
                    : 'Finish a game against a player to get a rating.'}
              </p>
            </div>
          </div>
          <div className="your-standing-stats">
            <div>
              <span>Rating</span>
              <strong>{shown(me?.rating ?? user.rating)}</strong>
            </div>
            <div>
              <span>Rated games</span>
              <strong>{me?.games ?? user.rankedGames}</strong>
            </div>
            <div>
              <span>±</span>
              <strong>{shown(me?.ratingRd ?? user.ratingRd)}</strong>
            </div>
          </div>
          <div className="button-row">
            <Link to="/lobby" className="btn btn-primary btn-sm">
              Play a rated game
            </Link>
          </div>
        </section>
      ) : (
        <section className="panel your-standing guest-standing">
          <div className="your-standing-left">
            <span className="guest-standing-icon">
              <BugIcon bug="ant" size={40} />
            </span>
            <div>
              <div className="eyebrow">Sign in to see the ladder</div>
              <h2>Play a rated game</h2>
              <p>Sign in with your e-mail to see the ladder, earn a rating and a place on it.</p>
            </div>
          </div>
          <div className="button-row">
            <Link to="/register" className="btn btn-primary btn-sm">
              Create account
            </Link>
            <Link to="/login" className="btn btn-ghost btn-sm">
              Sign in
            </Link>
          </div>
        </section>
      )}
    </div>
  );
}
