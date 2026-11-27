import { useEffect, useState, type ReactNode } from 'react';
import { Link, useNavigate } from 'react-router-dom';
import { api, ApiError } from '../api';
import { useAuth } from '../auth';
import { BugIcon } from '../components/BugIcon';
import { PlayerAvatar } from '../components/PlayerAvatar';
import { Badge, EmptyState, Spinner } from '../components/Ui';
import { formatDate, formatRelative } from '../lib/format';
import { useTheme } from '../theme';
import { useToast } from '../toast';
import type { Color, GameSummary, LeaderboardEntry } from '../types';

function myColor(game: GameSummary, userId: string): Color | null {
  if (game.players.white?.id === userId) return 'white';
  if (game.players.black?.id === userId) return 'black';
  return null;
}

function AccountRow({ label, children }: { label: string; children: ReactNode }) {
  return (
    <div className="account-row">
      <span>{label}</span>
      <strong>{children}</strong>
    </div>
  );
}

const shown = (rating: number | null) => (rating == null ? '—' : String(Math.round(rating)));

// The display name is the player's Checkfire Games name (unique, shared with
// chess). The API checks it first (GET /api/me/display-name) and offers free
// alternatives when it is taken.
function NameEditor({ current, onSaved }: { current: string; onSaved: () => Promise<unknown> }) {
  const { toast } = useToast();
  const [name, setName] = useState(current);
  const [busy, setBusy] = useState(false);
  const [problem, setProblem] = useState<string | null>(null);
  const [suggestions, setSuggestions] = useState<string[]>([]);

  const save = async (wanted: string) => {
    const clean = wanted.trim();
    if (!clean || clean === current) return;
    setBusy(true);
    setProblem(null);
    setSuggestions([]);
    try {
      const check = await api.checkDisplayName(clean);
      if (!check.available) {
        setProblem(check.reason === 'not_allowed' ? 'That name is not allowed.' : 'That name is taken.');
        setSuggestions(check.suggestions ?? []);
        return;
      }
      await api.setDisplayName(clean);
      await onSaved();
      toast('Name updated.', 'success');
    } catch (caught) {
      setProblem(caught instanceof ApiError ? caught.message : 'Could not change the name.');
    } finally {
      setBusy(false);
    }
  };

  return (
    <form
      className="code-form"
      onSubmit={(event) => {
        event.preventDefault();
        void save(name);
      }}
    >
      <input value={name} onChange={(event) => setName(event.target.value)} maxLength={40} aria-label="Display name" />
      <button type="submit" className="btn btn-primary btn-sm" disabled={busy || !name.trim() || name.trim() === current}>
        {busy ? 'Saving…' : 'Save'}
      </button>
      {problem ? <span className="field-hint">{problem}</span> : null}
      {suggestions.length ? (
        <span className="field-hint">
          Free:{' '}
          {suggestions.map((s) => (
            <button type="button" className="link-button" key={s} onClick={() => setName(s)}>
              {s}
            </button>
          ))}
        </span>
      ) : null}
    </form>
  );
}

export default function Profile() {
  const { user, logout, refresh } = useAuth();
  const { theme, setTheme } = useTheme();
  const navigate = useNavigate();
  const [games, setGames] = useState<{ active: GameSummary[]; recent: GameSummary[] } | null>(null);
  const [rank, setRank] = useState<LeaderboardEntry | null>(null);
  const [loading, setLoading] = useState(true);

  const load = async () => {
    try {
      const [own, ladder] = await Promise.all([api.myGames(), api.leaderboard()]);
      setGames(own);
      setRank(ladder.find((entry) => entry.id === user?.id) ?? null);
    } catch (error) {
      if (error instanceof ApiError && error.status === 401) navigate('/login');
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    void refresh();
    void load();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  if (!user) return null;

  const active = games?.active ?? [];
  const recent = games?.recent ?? [];

  const signOut = () => {
    logout();
    navigate('/');
  };

  return (
    <div className="page profile-page">
      <header className="profile-hero panel">
        <div className="profile-hero-main">
          <PlayerAvatar name={user.username} size={86} />
          <div className="profile-identity">
            <div className="eyebrow">Member of the swarm</div>
            <h1>{user.username}</h1>
            <div className="profile-badges">
              {user.isTest ? <Badge tone="muted">Test account</Badge> : null}
              {rank?.rank ? <Badge tone="gold">Rank #{rank.rank}</Badge> : null}
              {active.length > 0 ? <Badge tone="blue">{active.length} tables open</Badge> : null}
            </div>
            <p className="profile-sub">
              Playing since {formatDate(user.createdAt)}. Your games against players count toward
              the leaderboard.
            </p>
          </div>
        </div>

        <div className="profile-stats">
          <div className="profile-stat">
            <span>Rating</span>
            <strong>{shown(user.rating)}</strong>
            <small>{user.rating == null ? 'no rated game yet' : user.provisional ? 'provisional' : `± ${shown(user.ratingRd)}`}</small>
          </div>
          <div className="profile-stat">
            <span>Rated games</span>
            <strong>{user.rankedGames}</strong>
            <small>completed</small>
          </div>
          <div className="profile-stat">
            <span>Finished</span>
            <strong>{user.finishedMatches}</strong>
            <small>all games</small>
          </div>
          <div className="profile-stat">
            <span>Tables open</span>
            <strong>{user.openMatches}</strong>
            <small>waiting or live</small>
          </div>
        </div>
      </header>

      <div className="profile-grid">
        <div className="profile-main">
          <section className="profile-section">
            <div className="section-row">
              <div>
                <h2>Tables in progress</h2>
                <p>Games stay here until they are finished.</p>
              </div>
              <Link to="/lobby" className="text-link">
                Find a game →
              </Link>
            </div>

            {loading && !games ? (
              <div className="panel">
                <Spinner label="Loading your games…" />
              </div>
            ) : active.length === 0 ? (
              <div className="panel">
                <EmptyState title="No open tables" icon={<BugIcon bug="ant" size={44} />}>
                  Open a table or join a code from the lobby. Every game you start will appear here.
                </EmptyState>
              </div>
            ) : (
              <div className="profile-games">
                {active.map((game) => {
                  const color = myColor(game, user.id);
                  const opponent = color === 'white' ? game.players.black : game.players.white;
                  const yourTurn = game.status === 'active' && color !== null && game.turn === color;
                  return (
                    <Link to={`/g/${game.id}`} className={`profile-game-card ${yourTurn ? 'is-your-turn' : ''}`} key={game.id}>
                      <span className={`profile-game-chip color-chip color-chip-${color ?? 'white'}`} />
                      <div className="profile-game-copy">
                        <strong>{opponent ? `vs ${opponent.username}` : 'Waiting for a challenger'}</strong>
                        <span>
                          {game.status === 'waiting'
                            ? `Table open · #${game.code} · share the code`
                            : yourTurn
                              ? 'Your move — get back to the swarm'
                              : `${game.turn === 'white' ? 'Ivory' : 'Onyx'} is thinking`}
                        </span>
                      </div>
                      <div className="profile-game-meta">
                        <Badge tone={game.computer ? 'muted' : 'gold'}>{game.computer ? 'Unrated' : 'Rated'}</Badge>
                        {game.computer ? <Badge tone="blue">AI</Badge> : null}
                        {game.settings.expansions ? <Badge tone="blue">Expanded</Badge> : null}
                        <span className="profile-game-time">{formatRelative(game.updatedAt)}</span>
                      </div>
                    </Link>
                  );
                })}
              </div>
            )}
          </section>

          <section className="profile-section">
            <div className="section-row">
              <div>
                <h2>Recent results</h2>
                <p>The last few finished swarms.</p>
              </div>
              <Link to="/leaderboard" className="text-link">
                Leaderboard →
              </Link>
            </div>

            {recent.length === 0 ? (
              <div className="panel">
                <EmptyState title="No finished games yet" icon={<BugIcon bug="spider" size={44} />}>
                  Your first result will land here — win or lose.
                </EmptyState>
              </div>
            ) : (
              <div className="panel results-table">
                {recent.map((game) => {
                  const color = myColor(game, user.id);
                  const opponent = color === 'white' ? game.players.black : game.players.white;
                  const won = game.winner !== null && color === game.winner;
                  const draw = game.winner === null;
                  return (
                    <Link to={`/g/${game.id}`} className="profile-result-row" key={game.id}>
                      <span className={`result-pill ${draw ? 'is-draw' : won ? 'is-win' : 'is-loss'}`}>
                        {draw ? 'D' : won ? 'W' : 'L'}
                      </span>
                      <div className="result-copy">
                        <strong>
                          {won ? 'Victory' : draw ? 'Draw' : 'Defeat'} vs {opponent?.username ?? 'Unknown'}
                        </strong>
                        <span>
                          {game.ranked ? 'Rated' : 'Unrated'} ·{' '}
                          {game.finishReason === 'queen'
                            ? 'queen surrounded'
                            : game.finishReason === 'resign'
                              ? 'resignation'
                              : 'stalemate'}{' '}
                          · {formatRelative(game.updatedAt)}
                        </span>
                      </div>
                      <span className="result-code">#{game.code}</span>
                    </Link>
                  );
                })}
              </div>
            )}
          </section>
        </div>

        <aside className="profile-side">
          <section className="panel account-panel">
            <div className="side-panel-head">
              <h2>Account</h2>
              <Badge tone="green">Checkfire Games</Badge>
            </div>
            <div className="account-rows">
              <div className="account-row">
                <span>Display name</span>
                <NameEditor current={user.username} onSaved={refresh} />
              </div>
              <AccountRow label="E-mail">{user.email ?? 'Not set'}</AccountRow>
              <AccountRow label="Joined">{formatDate(user.createdAt)}</AccountRow>
              <div className="account-row">
                <span>Appearance</span>
                <div className="theme-choices" role="group" aria-label="Colour theme">
                  <button type="button" className={theme === 'light' ? 'is-active' : ''} onClick={() => setTheme('light')} aria-pressed={theme === 'light'}>
                    Light
                  </button>
                  <button type="button" className={theme === 'dark' ? 'is-active' : ''} onClick={() => setTheme('dark')} aria-pressed={theme === 'dark'}>
                    Dark
                  </button>
                </div>
              </div>
            </div>
            <button type="button" className="btn btn-outline btn-block" onClick={signOut}>
              Sign out
            </button>
          </section>

          <section className="panel profile-rank-panel">
            <div className="side-panel-head">
              <h2>Ranking</h2>
            </div>
            <div className="rank-display">
              <span className="rank-number">{shown(user.rating)}</span>
              <span className="rank-label">Glicko-2 rating</span>
            </div>
            <div className="rank-detail">
              <span>{rank?.rank ? `Rank #${rank.rank}` : 'Not in the top 50 yet'}</span>
              <span>
                {user.rankedGames} {user.rankedGames === 1 ? 'rated game' : 'rated games'}
              </span>
            </div>
            <Link to="/leaderboard" className="btn btn-outline btn-block">
              View the ladder
            </Link>
          </section>

          <section className="panel profile-tip">
            <BugIcon bug="beetle" size={30} />
            <div>
              <h3>Table tip</h3>
              <p>
                A beetle on top of an enemy piece can pin it out of the game. Climb early, and the
                centre becomes yours.
              </p>
            </div>
          </section>
        </aside>
      </div>
    </div>
  );
}
