import { describe, expect, it } from 'vitest';
import { apiTime, toChat, toLeaderboardEntry, toSummary, toUser, toView, type ApiMatchView } from '../apiTypes';
import { createGame, getLegalActions } from '../../shared/bugswarm/engine';

// Shapes as API_CONTRACT.md documents them (Worker 0.39.0).
const state = createGame({ expansions: true });
const match: ApiMatchView = {
  id: 'm-1',
  code: 'K7QH2M',
  status: 'active',
  visibility: 'public',
  rated: true,
  opponent_type: 'human',
  ai_difficulty: null,
  players: { white: { id: 'u-a', display_name: 'Alice' }, black: { id: 'u-b', display_name: 'Bob' } },
  settings: state.settings,
  turn: 'white',
  move_number: 0,
  winner: null,
  finish_reason: null,
  version: 3,
  created_at: '2026-11-26 17:27:29',
  updated_at: '2026-11-26 17:30:00',
  state,
  legal_actions: getLegalActions(state),
};

describe('API adapters', () => {
  it('reads D1 UTC timestamps', () => {
    expect(apiTime('2026-11-26 17:27:29')).toBe(Date.UTC(2026, 10, 26, 17, 27, 29));
    expect(apiTime(null)).toBe(0);
  });

  it('maps a match view to the page shape', () => {
    const view = toView(match);
    expect(view.moveNumber).toBe(0);
    expect(view.version).toBe(3);
    expect(view.ranked).toBe(true);
    expect(view.computer).toBe(false);
    expect(view.players.white).toEqual({ id: 'u-a', username: 'Alice', isBot: false });
    expect(view.legalActions.length).toBeGreaterThan(0);
  });

  it('marks the AI seat', () => {
    const ai = toSummary({ ...match, opponent_type: 'ai', ai_difficulty: 'novice', rated: false, players: { white: match.players.white, black: { id: null, display_name: 'BugSwarm AI' } } });
    expect(ai.computer).toBe(true);
    expect(ai.botLevel).toBe('novice');
    expect(ai.players.black).toEqual({ id: null, username: 'BugSwarm AI', isBot: true });
  });

  it('maps /api/me with and without a BugSwarm rating', () => {
    const base = { ok: true, user: { id: 'u-a', email: 'a@example.invalid', display_name: null, user_number: 7, is_test: false, created_at: '2026-11-01 10:00:00' } };
    const fresh = toUser({ ...base, games: { bugswarm: { open_matches: 1, finished_matches: 0, rating: null } } });
    expect(fresh.username).toBe('User0007');
    expect(fresh.rating).toBeNull();
    expect(fresh.openMatches).toBe(1);
    const rated = toUser({ ...base, games: { bugswarm: { rating: { value: 1532, rd: 290, games_rated: 1, provisional: true } } } });
    expect(rated.rating).toBe(1532);
    expect(rated.rankedGames).toBe(1);
    expect(toUser({ ...base, games: { bugswarm: { degraded: true } } }).rating).toBeNull();
  });

  it('maps leaderboard rows and chat messages', () => {
    expect(toLeaderboardEntry({ rank: 1, player: { id: 'u-a', display_name: 'Alice' }, rating: { value: 1600, rd: 120, games_rated: 9, provisional: false } }))
      .toEqual({ rank: 1, id: 'u-a', username: 'Alice', rating: 1600, ratingRd: 120, games: 9, provisional: false });
    expect(toChat({ id: 4, user: { id: 'u-b', display_name: 'Bob' }, body: 'gg', created_at: '2026-11-26 17:31:00' }))
      .toMatchObject({ id: 4, userId: 'u-b', username: 'Bob', text: 'gg' });
  });
});
