// The CheckfireGames API client (docs/checkfiregames/CLIENT_SWITCH_PLAN.md).
// Every call goes to API_BASE with the session JWT as a Bearer token and
// the registered X-Client-Id. Responses are mapped to the page types in
// src/apiTypes.ts.

import type { Action } from '../shared/types';
import type { BotDifficulty } from '../shared/difficulty';
import { API_BASE, CLIENT_ID } from './config';
import { getToken } from './session';
import {
  toChat,
  toLeaderboardEntry,
  toSummary,
  toUser,
  toView,
  type ApiChatMessage,
  type ApiLeaderboardRow,
  type ApiMatchSummary,
  type ApiMatchView,
  type ApiMe,
  type ApiUser,
} from './apiTypes';
import type { ChatMessage, GameSummary, GameView, LeaderboardEntry, User } from './types';

/** Requests should fail fast instead of spinning forever. */
const REQUEST_TIMEOUT_MS = 20_000;

export class ApiError extends Error {
  constructor(
    message: string,
    public readonly status: number,
    /** The API's error code, e.g. STALE_VERSION, or '' for a network error. */
    public readonly code = '',
    /** The rest of the error body (for example `version` on STALE_VERSION). */
    public readonly body: Record<string, unknown> = {},
  ) {
    super(message);
    this.name = 'ApiError';
  }
}

interface RequestOptions {
  method?: string;
  body?: unknown;
  signal?: AbortSignal;
  /** A token other than the player session (the guest token, phase 4). */
  token?: string | null;
  headers?: Record<string, string>;
}

/** Low-level call; returns the parsed body, the status and the response headers. */
export async function call<T>(path: string, options: RequestOptions = {}): Promise<{ data: T; status: number; headers: Headers }> {
  const controller = new AbortController();
  const timer = window.setTimeout(() => controller.abort(), REQUEST_TIMEOUT_MS);
  if (options.signal) {
    if (options.signal.aborted) controller.abort();
    else options.signal.addEventListener('abort', () => controller.abort(), { once: true });
  }
  const token = options.token === undefined ? getToken() : options.token;
  const headers: Record<string, string> = { ...(options.headers ?? {}) };
  if (options.body !== undefined) headers['content-type'] = 'application/json';
  if (token) headers.authorization = `Bearer ${token}`;
  if (CLIENT_ID) headers['x-client-id'] = CLIENT_ID;

  let response: Response;
  try {
    response = await fetch(`${API_BASE}/api${path}`, {
      method: options.method ?? (options.body !== undefined ? 'POST' : 'GET'),
      headers,
      body: options.body === undefined ? undefined : JSON.stringify(options.body),
      signal: controller.signal,
    });
  } catch (error) {
    if ((error as Error).name === 'AbortError') {
      throw new ApiError('The server took too long to respond. Please try again.', 0);
    }
    throw new ApiError('Could not reach the server. Check your connection.', 0);
  } finally {
    window.clearTimeout(timer);
  }

  if (response.status === 304) return { data: null as T, status: 304, headers: response.headers };
  let payload: unknown = null;
  const text = await response.text();
  if (text) {
    try {
      payload = JSON.parse(text);
    } catch {
      payload = null;
    }
  }
  if (!response.ok) {
    const body = payload && typeof payload === 'object' ? (payload as Record<string, unknown>) : {};
    const code = typeof body.error === 'string' ? body.error : '';
    const message = typeof body.message === 'string' ? body.message : `Request failed (${response.status}).`;
    throw new ApiError(message, response.status, code, body);
  }
  return { data: payload as T, status: response.status, headers: response.headers };
}

const get = async <T>(path: string) => (await call<T>(path)).data;
const post = async <T>(path: string, body: unknown = {}) => (await call<T>(path, { method: 'POST', body })).data;

type CreateInput = {
  opponent?: 'human' | 'ai';
  difficulty?: BotDifficulty;
  visibility?: 'public' | 'private';
  expansions?: boolean;
  tournamentOpening?: boolean;
};

export const api = {
  // ---------- sign-in (platform) ----------
  /** Emails a 6-digit code and a link. 202 even for an unknown email while registration is open. */
  requestSignIn: (email: string, displayName?: string) =>
    call('/auth/request-link', { method: 'POST', body: { email, ...(displayName ? { display_name: displayName } : {}) }, token: null }),
  verifyCode: async (email: string, code: string) =>
    (await call<{ token: string; user: ApiUser }>('/auth/verify-code', { method: 'POST', body: { email, code }, token: null })).data,
  verifyLink: async (token: string) =>
    (await call<{ token: string; user: ApiUser }>('/auth/verify', { method: 'POST', body: { token }, token: null })).data,

  // ---------- the player (platform) ----------
  me: async (): Promise<User> => toUser(await get<ApiMe>('/me')),
  setDisplayName: async (name: string): Promise<void> => {
    await call('/me', { method: 'PATCH', body: { display_name: name } });
  },
  checkDisplayName: (name: string) =>
    get<{ available: boolean; reason: 'available' | 'taken' | 'not_allowed'; suggestions: string[] }>(`/me/display-name?name=${encodeURIComponent(name)}`),

  // ---------- BugSwarm ----------
  openTables: async (): Promise<GameSummary[]> =>
    (await get<{ matches: ApiMatchSummary[] }>('/bugswarm/matches/open')).matches.map(toSummary),
  myGames: async (): Promise<{ active: GameSummary[]; recent: GameSummary[] }> => {
    const r = await get<{ active: ApiMatchSummary[]; recent: ApiMatchSummary[] }>('/bugswarm/matches');
    return { active: r.active.map(toSummary), recent: r.recent.map(toSummary) };
  },
  createGame: async (input: CreateInput): Promise<GameView> =>
    toView((await post<{ match: ApiMatchView }>('/bugswarm/matches', {
      opponent: input.opponent ?? 'human',
      ...(input.opponent === 'ai' ? { difficulty: input.difficulty ?? 'auto' } : { visibility: input.visibility ?? 'public' }),
      expansions: Boolean(input.expansions),
      tournament_opening: Boolean(input.tournamentOpening),
    })).match),
  joinGame: async (code: string): Promise<GameView> =>
    toView((await post<{ match: ApiMatchView }>('/bugswarm/matches/join', { code })).match),
  /** The match view; null when the ETag still matches (304). */
  getGame: async (id: string, etag?: string): Promise<{ game: GameView; etag: string } | null> => {
    const r = await call<{ match: ApiMatchView }>(`/bugswarm/matches/${encodeURIComponent(id)}`, {
      headers: etag ? { 'if-none-match': etag } : {},
    });
    if (r.status === 304) return null;
    return { game: toView(r.data.match), etag: r.headers.get('etag') ?? '' };
  },
  act: async (id: string, action: Action, expectedVersion: number): Promise<GameView> =>
    toView((await post<{ match: ApiMatchView }>(`/bugswarm/matches/${encodeURIComponent(id)}/actions`, { action, expected_version: expectedVersion })).match),
  resign: async (id: string): Promise<GameView> =>
    toView((await post<{ match: ApiMatchView }>(`/bugswarm/matches/${encodeURIComponent(id)}/resign`)).match),
  /** Messages newer than `after` (all recent ones when 0), oldest first. */
  chat: async (id: string, after = 0): Promise<ChatMessage[]> =>
    (await get<{ messages: ApiChatMessage[] }>(`/bugswarm/matches/${encodeURIComponent(id)}/chat?after=${after}`)).messages.map(toChat),
  sendChat: async (id: string, text: string): Promise<ChatMessage> =>
    toChat((await post<{ message: ApiChatMessage }>(`/bugswarm/matches/${encodeURIComponent(id)}/chat`, { body: text })).message),
  leaderboard: async (): Promise<LeaderboardEntry[]> =>
    (await get<{ players: ApiLeaderboardRow[] }>('/bugswarm/leaderboard')).players.map(toLeaderboardEntry),
};
