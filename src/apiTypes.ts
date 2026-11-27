// The CheckfireGames API's objects (snake_case, as API_CONTRACT.md
// documents them), and the adapters that turn them into the shapes the
// pages use (src/types.ts). Keep every field mapping here, so a contract
// change touches one file.

import type { Action, Color, FinishReason, GameSettings, GameState } from '../shared/types';
import type { BotLevel } from '../shared/difficulty';
import type { ChatMessage, GameSummary, GameView, LeaderboardEntry, PlayerRef, User } from './types';

export interface ApiUser {
  id: string;
  email: string | null;
  display_name: string | null;
  user_number: number | null;
  is_test: boolean;
  created_at: string;
}

export interface ApiRating {
  value: number;
  rd: number;
  games_rated: number;
  provisional: boolean;
}

export interface ApiBugSwarmProfile {
  open_matches?: number;
  finished_matches?: number;
  rating?: ApiRating | null;
  degraded?: boolean;
}

export interface ApiMe {
  ok: boolean;
  user: ApiUser;
  games?: { bugswarm?: ApiBugSwarmProfile };
}

export interface ApiSeat {
  id: string | null;
  display_name: string;
}

export interface ApiMatchSummary {
  id: string;
  code?: string;
  status: 'waiting' | 'active' | 'finished' | 'abandoned';
  visibility?: 'public' | 'private';
  rated: boolean;
  opponent_type: 'human' | 'ai';
  ai_difficulty: BotLevel | null;
  players: { white: ApiSeat | null; black: ApiSeat | null };
  settings: GameSettings;
  turn: Color;
  move_number: number;
  winner: Color | null;
  finish_reason: FinishReason | null;
  version: number;
  created_at: string;
  updated_at: string;
}

export interface ApiMatchView extends ApiMatchSummary {
  state: GameState;
  legal_actions: Action[];
}

export interface ApiLeaderboardRow {
  rank: number;
  player: ApiSeat;
  rating: ApiRating | null;
}

// "2026-11-26 17:27:29" (UTC, as D1 stores it) -> epoch ms.
export function apiTime(value: string | null | undefined): number {
  if (!value) return 0;
  const ms = Date.parse(value.includes('T') ? value : `${value.replace(' ', 'T')}Z`);
  return Number.isFinite(ms) ? ms : 0;
}

// The name the API would show for a player who never set one.
function nameOf(user: ApiUser): string {
  if (user.display_name) return user.display_name;
  return user.user_number != null ? `User${String(user.user_number).padStart(4, '0')}` : 'Player';
}

export function toUser(me: ApiMe): User {
  const profile = me.games?.bugswarm;
  const rating = profile && !profile.degraded ? profile.rating ?? null : null;
  return {
    id: me.user.id,
    username: nameOf(me.user),
    email: me.user.email,
    rating: rating ? rating.value : null,
    ratingRd: rating ? rating.rd : null,
    provisional: rating ? rating.provisional : true,
    rankedGames: rating ? rating.games_rated : 0,
    openMatches: profile?.open_matches ?? 0,
    finishedMatches: profile?.finished_matches ?? 0,
    isGuest: false,
    isTest: Boolean(me.user.is_test),
    createdAt: apiTime(me.user.created_at),
  };
}

export function toPlayer(seat: ApiSeat | null, isAi = false): PlayerRef | null {
  if (!seat) return null;
  return { id: seat.id, username: seat.display_name, isBot: isAi };
}

export function toSummary(m: ApiMatchSummary): GameSummary {
  const computer = m.opponent_type === 'ai';
  return {
    id: m.id,
    code: m.code ?? '',
    status: m.status,
    ranked: m.rated,
    computer,
    botLevel: m.ai_difficulty,
    visibility: m.visibility ?? 'private',
    createdAt: apiTime(m.created_at),
    updatedAt: apiTime(m.updated_at),
    players: { white: toPlayer(m.players.white), black: toPlayer(m.players.black, computer) },
    settings: m.settings,
    turn: m.turn,
    moveNumber: m.move_number,
    winner: m.winner,
    finishReason: m.finish_reason,
    version: m.version,
  };
}

export function toView(m: ApiMatchView): GameView {
  return { ...toSummary(m), state: m.state, legalActions: m.legal_actions };
}

export function toLeaderboardEntry(row: ApiLeaderboardRow): LeaderboardEntry {
  return {
    rank: row.rank,
    id: row.player.id ?? '',
    username: row.player.display_name,
    rating: row.rating ? row.rating.value : null,
    ratingRd: row.rating ? row.rating.rd : null,
    games: row.rating ? row.rating.games_rated : 0,
    provisional: row.rating ? row.rating.provisional : true,
  };
}

export interface ApiChatMessage {
  id: number;
  user: { id: string | null; display_name: string };
  body: string;
  created_at: string;
}

export function toChat(m: ApiChatMessage): ChatMessage {
  return { id: m.id, userId: m.user.id ?? '', username: m.user.display_name, text: m.body, at: apiTime(m.created_at) };
}
