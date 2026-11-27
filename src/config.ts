// Where the client finds the CheckfireGames API, and who it says it is.
// Set at build time (Vite env):
//   VITE_API_BASE   default https://api.checkfiregames.com
//   VITE_CLIENT_ID  the client id the API owner registered for this site
//                   (sent as X-Client-Id; public, not a secret)

const env = import.meta.env as Record<string, string | undefined>;

export const API_BASE = (env.VITE_API_BASE || 'https://api.checkfiregames.com').replace(/\/+$/, '');
export const CLIENT_ID = env.VITE_CLIENT_ID || '';
