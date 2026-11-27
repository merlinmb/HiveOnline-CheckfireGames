import { useCallback, useEffect, useState } from 'react';
import { Link, useNavigate } from 'react-router-dom';
import { api, ApiError } from '../api';
import { useAuth } from '../auth';
import { BugIcon } from '../components/BugIcon';
import { PlayerAvatar } from '../components/PlayerAvatar';
import { Badge, EmptyState, Spinner, Toggle } from '../components/Ui';
import { useToast } from '../toast';
import { formatRelative, plural } from '../lib/format';
import type { Color, GameSummary } from '../types';
import {
  BOT_LEVELS,
  levelForRating,
  levelLabel,
  type BotLevel,
  tuningFor,
  type BotDifficulty,
} from '../../shared/difficulty';

// The level the API seats for "auto": BugSwarm's Elo thresholds moved up
// by 300 for the API's Glicko-2 scale (start 1500), so a new player meets
// "skilled" (API games/bugswarm/difficulty.js).
function apiAutoLevel(rating: number | null): BotLevel {
  return rating == null ? 'skilled' : levelForRating(rating - 300);
}

function myColor(game: GameSummary, userId: string): Color | null {
  if (game.players.white?.id === userId) return 'white';
  if (game.players.black?.id === userId) return 'black';
  return null;
}

function GameSettingsBadges({ game }: { game: GameSummary }) {
  return (
    <span className="settings-badges">
      <Badge tone={game.computer ? 'muted' : 'gold'}>{game.computer ? 'Unrated' : 'Rated'}</Badge>
      {game.computer ? <Badge tone="blue">vs AI</Badge> : null}
      {game.computer && game.botLevel ? (
        <Badge tone="gold">{levelLabel(game.botLevel)}</Badge>
      ) : null}
      {game.settings.expansions ? <Badge tone="blue">Expanded</Badge> : null}
      {game.settings.tournamentOpening ? <Badge tone="green">Tournament</Badge> : null}
      {game.visibility === 'private' ? <Badge tone="muted">Private</Badge> : null}
    </span>
  );
}

function OpenTableCard({
  game,
  onJoin,
  busy,
}: {
  game: GameSummary;
  onJoin: (code: string) => void;
  busy: boolean;
}) {
  const host = game.players.white;
  return (
    <article className="table-card">
      <div className="table-card-head">
        <div className="table-host">
          <PlayerAvatar
            name={host?.username ?? 'BugSwarm'}
            size={42}
            isGuest={Boolean(host?.isGuest)}
          />
          <div className="table-host-copy">
            <strong>{host?.username ?? 'Unknown host'}</strong>
            <span>Host</span>
          </div>
        </div>
        <span className="table-code">#{game.code}</span>
      </div>

      <GameSettingsBadges game={game} />

      <div className="table-card-foot">
        <span className="table-time">
          <span className="pulse-dot" />
          Opened {formatRelative(game.createdAt)}
        </span>
        <button
          type="button"
          className="btn btn-primary btn-sm"
          onClick={() => onJoin(game.code)}
          disabled={busy}
        >
          Take a seat
        </button>
      </div>
    </article>
  );
}

function MyGameRow({ game, userId }: { game: GameSummary; userId: string }) {
  const color = myColor(game, userId);
  const opponent = color === 'white' ? game.players.black : game.players.white;
  const myTurn = color !== null && game.status === 'active' && game.turn === color;
  return (
    <Link to={`/g/${game.id}`} className={`my-game-row ${myTurn ? 'is-your-turn' : ''}`}>
      <span className={`my-game-color color-chip color-chip-${color ?? 'white'}`} />
      <div className="my-game-copy">
        <strong>
          {opponent ? opponent.username : 'Waiting for a challenger'}
          {game.computer && game.botLevel ? ` · ${levelLabel(game.botLevel)}` : ''}
        </strong>
        <span>
          {game.status === 'waiting'
            ? 'Open table · share the code'
            : myTurn
              ? 'Your move'
              : game.computer
                ? `${opponent?.username ?? 'The AI'} is thinking`
                : `${game.turn === 'white' ? 'Ivory' : 'Onyx'} to move`}
        </span>
      </div>
      <span className="my-game-code">#{game.code}</span>
    </Link>
  );
}

function ResultRow({ game, userId }: { game: GameSummary; userId: string }) {
  const color = myColor(game, userId);
  const won = game.winner && color === game.winner;
  const draw = !game.winner;
  const opponent = color === 'white' ? game.players.black : game.players.white;
  return (
    <Link to={`/g/${game.id}`} className="result-row">
      <span className={`result-pill ${draw ? 'is-draw' : won ? 'is-win' : 'is-loss'}`}>
        {draw ? 'D' : won ? 'W' : 'L'}
      </span>
      <div className="result-copy">
        <strong>vs {opponent?.username ?? 'Unknown'}</strong>
        <span>
          {game.ranked ? 'Rated' : game.computer ? 'AI · unrated' : 'Unrated'} ·{' '}
          {formatRelative(game.updatedAt)}
        </span>
      </div>
      <span className="result-code">#{game.code}</span>
    </Link>
  );
}

export default function Lobby() {
  const { user } = useAuth();
  const { toast } = useToast();
  const navigate = useNavigate();

  const [open, setOpen] = useState<GameSummary[] | null>(null);
  const [mine, setMine] = useState<{
    active: GameSummary[];
    recent: GameSummary[];
  } | null>(null);
  const [loading, setLoading] = useState(true);
  const [loadError, setLoadError] = useState<string | null>(null);
  const [joining, setJoining] = useState<string | null>(null);
  const [quickBusy, setQuickBusy] = useState(false);
  const [computerBusy, setComputerBusy] = useState(false);
  const [createBusy, setCreateBusy] = useState(false);
  const [joinCode, setJoinCode] = useState('');
  const [expansions, setExpansions] = useState(false);
  const [tournamentOpening, setTournamentOpening] = useState(false);
  const [visibility, setVisibility] = useState<'public' | 'private'>('public');
  const [difficulty, setDifficulty] = useState<BotDifficulty>('auto');

  const load = useCallback(
    async (silent = false) => {
      if (!silent) setLoading(true);
      try {
        const [tables, own] = await Promise.all([api.openTables(), api.myGames()]);
        setOpen(tables);
        setMine(own);
        setLoadError(null);
      } catch (error) {
        const message = error instanceof ApiError ? error.message : 'Could not load the lobby.';
        if (!silent) setLoadError(message);
      } finally {
        setLoading(false);
      }
    },
    [],
  );

  useEffect(() => {
    void load();
  }, [load]);

  // No lobby push in the API: poll while the page is open.
  useEffect(() => {
    const timer = window.setInterval(() => void load(true), 15_000);
    return () => window.clearInterval(timer);
  }, [load]);

  if (!user) return null;

  const join = async (code: string) => {
    const clean = code.trim().toUpperCase();
    if (!clean) {
      toast('Enter a table code to join.', 'error');
      return;
    }
    setJoining(clean);
    try {
      const game = await api.joinGame(clean);
      navigate(`/g/${game.id}`);
    } catch (error) {
      toast(error instanceof ApiError ? error.message : 'Could not join that table.', 'error');
    } finally {
      setJoining(null);
    }
  };

  const quickMatch = async () => {
    setQuickBusy(true);
    try {
      // The oldest open table with the same settings, else a new public one.
      const tables = (await api.openTables())
        .filter((t) => t.settings.expansions === expansions && t.settings.tournamentOpening === tournamentOpening)
        .reverse();
      for (const table of tables) {
        try {
          const game = await api.joinGame(table.code);
          navigate(`/g/${game.id}`);
          return;
        } catch (error) {
          if (!(error instanceof ApiError) || error.code !== 'MATCH_FULL') throw error;
        }
      }
      const game = await api.createGame({ visibility: 'public', expansions, tournamentOpening });
      navigate(`/g/${game.id}`);
    } catch (error) {
      toast(error instanceof ApiError ? error.message : 'Quick match failed.', 'error');
    } finally {
      setQuickBusy(false);
    }
  };

  const create = async () => {
    setCreateBusy(true);
    try {
      const game = await api.createGame({ visibility, expansions, tournamentOpening });
      navigate(`/g/${game.id}`);
    } catch (error) {
      toast(error instanceof ApiError ? error.message : 'Could not open a table.', 'error');
    } finally {
      setCreateBusy(false);
    }
  };

  const playComputer = async () => {
    setComputerBusy(true);
    try {
      const game = await api.createGame({ opponent: 'ai', expansions, tournamentOpening, difficulty });
      navigate(`/g/${game.id}`);
    } catch (error) {
      toast(error instanceof ApiError ? error.message : 'Could not start a game against the AI.', 'error');
    } finally {
      setComputerBusy(false);
    }
  };

  const openCount = open?.length ?? 0;
  const activeGames = mine?.active ?? [];
  const yourTurn = activeGames.filter(
    (game) => game.status === 'active' && game.turn === myColor(game, user.id),
  ).length;

  const autoLevel = apiAutoLevel(user.rating);
  const seatedLevel = difficulty === 'auto' ? autoLevel : difficulty;

  return (
    <div className="page lobby-page">
      <header className="page-head lobby-head">
        <div>
          <div className="eyebrow">The lobby</div>
          <h1>Find a table.</h1>
          <p>
            {user.isGuest
              ? 'You are playing as a guest — welcome. Everything here is casual, and your name will vanish with the session.'
              : 'Open a table, join a code, or take the next open seat in the swarm.'}
          </p>
        </div>
        <div className="lobby-head-stats">
          <div className="head-stat">
            <span className="head-stat-value">{yourTurn}</span>
            <span className="head-stat-label">your move</span>
          </div>
          <div className="head-stat">
            <span className="head-stat-value">{openCount}</span>
            <span className="head-stat-label">open tables</span>
          </div>
          <div className="head-stat">
            <span className="head-stat-value">{activeGames.length}</span>
            <span className="head-stat-label">your tables</span>
          </div>
        </div>
      </header>

      {yourTurn > 0 ? (
        <div className="notice notice-green lobby-notice">
          <span className="turn-dot is-active" />
          <div>
            <strong>
              {plural(yourTurn, 'table is', 'tables are')} waiting on your move.
            </strong>{' '}
            <Link to="#your-tables">Jump back in →</Link>
          </div>
        </div>
      ) : null}

      {loadError ? (
        <div className="form-error">
          {loadError}{' '}
          <button type="button" className="link-button" onClick={() => void load()}>
            Retry
          </button>
        </div>
      ) : null}

      <section className="panel start-panel">
        <div className="start-copy">
          <div className="eyebrow">Start a game</div>
          <h2>A fresh swarm, your rules.</h2>
          <p>
            Classic BugSwarm includes the Queen, Ants, Beetles, Spiders and Grasshoppers. Add the
            Ladybug and Mosquito, or forbid the first-turn Queen for tournament openings.
          </p>
          <div className="start-toggles">
            <Toggle
              checked={expansions}
              onChange={setExpansions}
              label="Ladybug & Mosquito"
              description="Add both expansion pieces to each side."
            />
            <Toggle
              checked={tournamentOpening}
              onChange={setTournamentOpening}
              label="Tournament opening"
              description="The Queen cannot be placed on the first turn."
            />
          </div>
        </div>

        <div className="start-actions">
          <div className="start-quick">
            <div>
              <strong>Quick match</strong>
              <span>Join the oldest open public table, or open one yourself.</span>
            </div>
            <button
              type="button"
              className="btn btn-primary"
              onClick={() => void quickMatch()}
              disabled={quickBusy}
            >
              {quickBusy ? 'Matching…' : 'Find a game'}
            </button>
          </div>

            <div className="start-quick start-computer">
              <div>
                <strong>Play the BugSwarm AI</strong>
                <span>
                  A private, unrated game. You play Ivory and move first. Seated at{' '}
                  <b>{levelLabel(seatedLevel)}</b>
                  {difficulty === 'auto'
                    ? user.rating != null
                      ? ` to match your ${Math.round(user.rating)} rating.`
                      : ' for a new player.'
                    : '.'}
                </span>
                  <label className="difficulty-pick">
                    <span>Difficulty</span>
                    <select
                      value={difficulty}
                      onChange={(event) =>
                        setDifficulty(event.target.value as BotDifficulty)
                      }
                      aria-label="AI difficulty"
                    >
                      <option value="auto">Auto · {levelLabel(autoLevel)}</option>
                      {BOT_LEVELS.map((level) => (
                        <option key={level} value={level}>
                          {levelLabel(level)}
                        </option>
                      ))}
                    </select>
                  </label>
                <span className="difficulty-hint">{tuningFor(seatedLevel).description}</span>
              </div>
              <button
                type="button"
                className="btn btn-outline"
                onClick={() => void playComputer()}
                disabled={computerBusy}
              >
                {computerBusy ? 'Starting…' : 'Play the AI'}
              </button>
            </div>

          <div className="start-divider">
            <span>or open a table</span>
          </div>

          <div className="segmented" role="group" aria-label="Table visibility">
            <button
              type="button"
              className={visibility === 'public' ? 'is-active' : ''}
              onClick={() => setVisibility('public')}
            >
              Public
              <span>Anyone in the lobby can join</span>
            </button>
            <button
              type="button"
              className={visibility === 'private' ? 'is-active' : ''}
              onClick={() => setVisibility('private')}
            >
              Private
              <span>Invite with a six-character code</span>
            </button>
          </div>

          <button
            type="button"
            className="btn btn-outline btn-block"
            onClick={() => void create()}
            disabled={createBusy}
          >
            {createBusy
              ? 'Opening…'
              : visibility === 'private'
                ? 'Create private table'
                : 'Open public table'}
          </button>
        </div>
      </section>

      <div className="lobby-grid">
        <section className="lobby-column">
          <div className="section-row">
            <div>
              <h2>Open tables</h2>
              <p>Swarms waiting for a second player.</p>
            </div>
            <button
              type="button"
              className="btn btn-ghost btn-sm"
              onClick={() => void load(true)}
              disabled={loading}
            >
              Refresh
            </button>
          </div>

          {loading && !open ? (
            <div className="panel">
              <Spinner label="Reading the lobby…" />
            </div>
          ) : openCount === 0 ? (
            <div className="panel">
              <EmptyState
                title="No open tables right now"
                icon={<BugIcon bug="ant" size={46} />}
              >
                Open a public table and the next player through the door can sit down. Or use
                quick match to start the queue.
              </EmptyState>
            </div>
          ) : (
            <div className="table-grid">
              {open?.map((game) => (
                <OpenTableCard
                  key={game.id}
                  game={game}
                  onJoin={(code) => void join(code)}
                  busy={joining !== null}
                />
              ))}
            </div>
          )}

        </section>

        <aside className="lobby-side" id="your-tables">
          <div className="panel side-panel">
            <div className="side-panel-head">
              <h2>Your tables</h2>
              <Link to="/profile" className="text-link">
                Profile
              </Link>
            </div>
            {activeGames.length === 0 ? (
              <div className="side-empty">
                <p>No games in progress.</p>
                <span>Every table you open or join will be kept here.</span>
              </div>
            ) : (
              <div className="my-games">
                {activeGames.map((game) => (
                  <MyGameRow key={game.id} game={game} userId={user.id} />
                ))}
              </div>
            )}
          </div>

          <div className="panel side-panel">
            <div className="side-panel-head">
              <h2>Have a code?</h2>
            </div>
            <p className="side-panel-copy">
              Enter the six characters your host shared. Codes are not case-sensitive.
            </p>
            <form
              className="code-form"
              onSubmit={(event) => {
                event.preventDefault();
                void join(joinCode);
              }}
            >
              <input
                value={joinCode}
                onChange={(event) =>
                  setJoinCode(event.target.value.toUpperCase().replace(/[^A-Z0-9]/g, '').slice(0, 6))
                }
                placeholder="BUGS42"
                aria-label="Table code"
                className="code-input"
                autoComplete="off"
                spellCheck={false}
                maxLength={6}
              />
              <button
                type="submit"
                className="btn btn-primary"
                disabled={joining !== null || joinCode.length < 4}
              >
                {joining ? 'Joining…' : 'Join'}
              </button>
            </form>
          </div>

          <div className="panel side-panel ranked-panel">
            <span className="ranked-panel-icon">
              <BugIcon bug="queen" size={30} />
            </span>
            <div>
              <h2>How rating works</h2>
              <p>
                Every game against a player counts once both of you have moved. Ratings use
                Glicko-2 and start at 1500. Games against the AI are unrated.
              </p>
              <Link to="/leaderboard" className="text-link">
                See the leaderboard →
              </Link>
            </div>
          </div>

          {mine?.recent.length ? (
            <div className="panel side-panel">
              <div className="side-panel-head">
                <h2>Recent results</h2>
              </div>
              <div className="results-list">
                {mine.recent.slice(0, 5).map((game) => (
                  <ResultRow key={game.id} game={game} userId={user.id} />
                ))}
              </div>
            </div>
          ) : null}
        </aside>
      </div>
    </div>
  );
}
