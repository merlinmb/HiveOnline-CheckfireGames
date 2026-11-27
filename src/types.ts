import type { Action, Bug, Color, FinishReason, GameSettings, GameState } from '../shared/types';
import type { BotLevel } from '../shared/difficulty';

/** The signed-in player, from GET /api/me (see src/apiTypes.ts). */
export interface User {
  id: string;
  /** The API display name (unique), shown everywhere a username was. */
  username: string;
  email?: string | null;
  /** BugSwarm Glicko-2 rating, or null before the first rated game. */
  rating: number | null;
  ratingRd: number | null;
  provisional: boolean;
  rankedGames: number;
  openMatches: number;
  finishedMatches: number;
  /** Always false for a player session; guests have their own session (phase 4). */
  isGuest: boolean;
  isTest: boolean;
  createdAt: number;
}

/** A seat in a match. The AI and guests have no account: id is null. */
export interface PlayerRef {
  id: string | null;
  username: string;
  isBot: boolean;
  isGuest?: boolean;
}

export interface GameSummary {
  id: string;
  code: string;
  status: 'waiting' | 'active' | 'finished' | 'abandoned';
  /** Rated: a match between two players (until it ends before both have moved). */
  ranked: boolean;
  /** True when black is the BugSwarm AI. */
  computer: boolean;
  botLevel: BotLevel | null;
  visibility: 'public' | 'private';
  createdAt: number;
  updatedAt: number;
  players: { white: PlayerRef | null; black: PlayerRef | null };
  settings: GameSettings;
  turn: Color;
  moveNumber: number;
  winner: Color | null;
  finishReason: FinishReason | null;
  /** Goes up on every change; actions send it back as expected_version. */
  version: number;
}

export interface GameView extends GameSummary {
  state: GameState;
  legalActions: Action[];
}

export interface ChatMessage {
  id: number;
  userId: string;
  username: string;
  text: string;
  at: number;
}

export interface LeaderboardEntry {
  rank: number | null;
  id: string;
  username: string;
  rating: number | null;
  ratingRd: number | null;
  games: number;
  provisional: boolean;
}

export type Position = { kind: 'bug'; bug: Bug } | { kind: 'cell'; coord: { q: number; r: number } } | null;

export type {
  Action,
  Bug,
  BugMeta,
  Cells,
  Color,
  Coord,
  FinishReason,
  GameSettings,
  GameState,
  Hand,
  HistoryEntry,
  LastMove,
  PlacedTile,
} from '../shared/types';
