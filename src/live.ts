// Live updates for one match from the CheckfireGames API: trade the
// session JWT for a single-use ws ticket (POST …/ws-ticket), open the
// socket (GET …/ws?ticket=…), and reconnect with backoff when it drops.
// The socket only says *when* to look: the caller re-fetches the match
// (with its ETag) on `match_update`, and keeps polling while `connected`
// is false.

import { useEffect, useRef, useState } from 'react';
import { call } from './api';
import { API_BASE } from './config';

export type LiveEvent =
  | { type: 'match_update'; match_id: string; version: number; status: string }
  | { type: 'chat'; match_id: string; message: { id: number; user: { id: string | null; display_name: string }; body: string; created_at: string } };

const PING_MS = 25_000;
const MAX_BACKOFF_MS = 30_000;

export function useMatchLive(matchId: string | null, onEvent: (event: LiveEvent) => void): { connected: boolean } {
  const [connected, setConnected] = useState(false);
  const handler = useRef(onEvent);
  handler.current = onEvent;

  useEffect(() => {
    if (!matchId) return;
    let closed = false;
    let socket: WebSocket | null = null;
    let retry: number | null = null;
    let ping: number | null = null;
    let attempt = 0;

    const schedule = () => {
      if (closed) return;
      const delay = Math.min(MAX_BACKOFF_MS, 1000 * 2 ** attempt) * (0.75 + Math.random() / 2);
      attempt += 1;
      retry = window.setTimeout(() => void open(), delay);
    };

    const open = async () => {
      if (closed) return;
      try {
        const { data } = await call<{ ticket: string; ws_path: string }>(`/bugswarm/matches/${encodeURIComponent(matchId)}/ws-ticket`, { method: 'POST', body: {} });
        if (closed) return;
        const url = `${API_BASE.replace(/^http/, 'ws')}${data.ws_path}?ticket=${encodeURIComponent(data.ticket)}`;
        const ws = new WebSocket(url);
        socket = ws;
        ws.onopen = () => {
          attempt = 0;
          setConnected(true);
          ping = window.setInterval(() => ws.send(JSON.stringify({ type: 'ping' })), PING_MS);
        };
        ws.onmessage = (message) => {
          try {
            const event = JSON.parse(String(message.data)) as LiveEvent | { type: 'pong' };
            if (event.type === 'match_update' || event.type === 'chat') handler.current(event);
          } catch {
            // Not JSON: ignore.
          }
        };
        ws.onclose = () => {
          if (ping !== null) window.clearInterval(ping);
          ping = null;
          socket = null;
          setConnected(false);
          schedule();
        };
      } catch {
        // No ticket (offline, expired session, realtime unavailable): retry later.
        setConnected(false);
        schedule();
      }
    };

    void open();
    return () => {
      closed = true;
      if (retry !== null) window.clearTimeout(retry);
      if (ping !== null) window.clearInterval(ping);
      socket?.close();
      setConnected(false);
    };
  }, [matchId]);

  return { connected };
}
