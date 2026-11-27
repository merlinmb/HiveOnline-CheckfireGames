# CheckfireGames Integration Guide for BugSwarm

## 🎯 What This Does

This guide walks you through adding **authentication delegation** to CheckfireGames API, while keeping all BugSwarm game logic in BugSwarm.

**Result:** Users can sign in via CheckfireGames (shared auth) while BugSwarm handles all BugSwarm gameplay.

---

## 🏗️ Architecture

```
User Signs In
      │
      ├─→ [Option A] Local BugSwarm Auth (unchanged)
      │
      └─→ [Option B] CheckfireGames Auth (new)
            │
            ├─→ POST /api/auth/checkfire/request-link
            │   → CheckfireGames sends email
            │
            ├─→ POST /api/auth/checkfire/verify
            │   → CheckfireGames validates link
            │   → Returns CheckfireGames JWT
            │
            ├─→ POST /api/me/sync-checkfire
            │   → Sync user to BugSwarm
            │
            └─→ All BugSwarm requests use BugSwarm JWT
                (or forward CheckfireGames JWT)
```

---

## 📋 Step-by-Step Implementation

### STEP 1: Add CheckfireGames Config to `server/src/config.ts`

**Location:** After other config interfaces (~line 25)

```typescript
export interface CheckfireGamesConfig {
  enabled: boolean;
  url: string;
  apiKey: string;        // For server-to-server calls (may not need)
  timeoutMs: number;
}
```

**Update AppConfig interface (~line 50):**

```typescript
export interface AppConfig {
  // ... existing fields ...
  checkfireGames: CheckfireGamesConfig;
  // ... rest unchanged ...
}
```

**Add loading logic in loadConfig() (~line 90):**

```typescript
const checkfireGamesUrl = (
  process.env.CHECKFIRE_GAMES_URL ??
  fileConfig.checkfireGames?.url ??
  ''
).trim();

const checkfireGamesEnabled =
  envBoolOptional(process.env.CHECKFIRE_GAMES_ENABLED) ??
  fileConfig.checkfireGames?.enabled ??
  false;
```

**Add to returned config object (~line 150):**

```typescript
checkfireGames: {
  enabled: checkfireGamesEnabled && checkfireGamesUrl.length > 0,
  url: checkfireGamesUrl.replace(/\/+$/, ''),
  apiKey: process.env.CHECKFIRE_GAMES_API_KEY ?? 
          fileConfig.checkfireGames?.apiKey ?? '',
  timeoutMs: envInt(
    process.env.CHECKFIRE_GAMES_TIMEOUT_MS,
    fileConfig.checkfireGames?.timeoutMs ?? 10_000,
    1_000,
    30_000,
  ),
},
```

---

### STEP 2: Create CheckfireGames Client Service

**New file:** `server/src/checkfire-games-client.ts`

```typescript
import { loadConfig } from './config';

export interface CheckfireGamesUser {
  id: string;
  email: string;
  display_name?: string;
  is_verified: boolean;
  created_at: string;
  rating?: {
    rating: number;
    deviation: number;
    volatility: number;
  };
}

export interface CheckfireGamesResponse<T> {
  ok?: boolean;
  error?: string;
  user?: T;
  jwt?: string;
}

class CheckfireGamesClient {
  private config = loadConfig().checkfireGames;

  isAvailable(): boolean {
    return this.config.enabled && !!this.config.url;
  }

  /**
   * Request a sign-in link to be sent to email
   */
  async requestSignInLink(email: string): Promise<{ ok: boolean; error?: string }> {
    if (!this.isAvailable()) {
      return { ok: false, error: 'CheckfireGames not configured' };
    }

    try {
      const response = await fetch(
        `${this.config.url}/api/auth/request-link`,
        {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({ email }),
          signal: AbortSignal.timeout(this.config.timeoutMs),
        }
      );

      if (!response.ok) {
        const error = await response.text();
        console.error('[checkfire-games]', response.status, error);
        return { ok: false, error: `HTTP ${response.status}` };
      }

      return { ok: true };
    } catch (error) {
      console.error('[checkfire-games]', (error as Error).message);
      return { ok: false, error: (error as Error).message };
    }
  }

  /**
   * Verify sign-in link (email magic link)
   */
  async verifySignInLink(token: string): Promise<{
    ok: boolean;
    user?: CheckfireGamesUser;
    jwt?: string;
    error?: string;
  }> {
    if (!this.isAvailable()) {
      return { ok: false, error: 'CheckfireGames not configured' };
    }

    try {
      const response = await fetch(
        `${this.config.url}/api/auth/verify`,
        {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({ token }),
          signal: AbortSignal.timeout(this.config.timeoutMs),
        }
      );

      if (!response.ok) {
        const error = await response.text();
        console.error('[checkfire-games]', response.status, error);
        return { ok: false, error: `HTTP ${response.status}` };
      }

      const data = (await response.json()) as CheckfireGamesResponse<CheckfireGamesUser>;
      return {
        ok: true,
        user: data.user,
        jwt: data.jwt,
      };
    } catch (error) {
      console.error('[checkfire-games]', (error as Error).message);
      return { ok: false, error: (error as Error).message };
    }
  }

  /**
   * Verify sign-in code (6-digit fallback)
   */
  async verifySignInCode(email: string, code: string): Promise<{
    ok: boolean;
    user?: CheckfireGamesUser;
    jwt?: string;
    error?: string;
  }> {
    if (!this.isAvailable()) {
      return { ok: false, error: 'CheckfireGames not configured' };
    }

    try {
      const response = await fetch(
        `${this.config.url}/api/auth/verify-code`,
        {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({ email, code }),
          signal: AbortSignal.timeout(this.config.timeoutMs),
        }
      );

      if (!response.ok) {
        const error = await response.text();
        console.error('[checkfire-games]', response.status, error);
        return { ok: false, error: `HTTP ${response.status}` };
      }

      const data = (await response.json()) as CheckfireGamesResponse<CheckfireGamesUser>;
      return {
        ok: true,
        user: data.user,
        jwt: data.jwt,
      };
    } catch (error) {
      console.error('[checkfire-games]', (error as Error).message);
      return { ok: false, error: (error as Error).message };
    }
  }

  /**
   * Get current user (using JWT from CheckfireGames)
   */
  async getUser(jwt: string): Promise<{
    ok: boolean;
    user?: CheckfireGamesUser;
    error?: string;
  }> {
    if (!this.isAvailable()) {
      return { ok: false, error: 'CheckfireGames not configured' };
    }

    try {
      const response = await fetch(
        `${this.config.url}/api/me`,
        {
          method: 'GET',
          headers: {
            'Authorization': `Bearer ${jwt}`,
            'Content-Type': 'application/json',
          },
          signal: AbortSignal.timeout(this.config.timeoutMs),
        }
      );

      if (!response.ok) {
        const error = await response.text();
        console.error('[checkfire-games]', response.status, error);
        return { ok: false, error: `HTTP ${response.status}` };
      }

      const data = (await response.json()) as CheckfireGamesResponse<CheckfireGamesUser>;
      return {
        ok: true,
        user: data.user,
      };
    } catch (error) {
      console.error('[checkfire-games]', (error as Error).message);
      return { ok: false, error: (error as Error).message };
    }
  }

  /**
   * Report a user (abuse/harassment)
   */
  async reportUser(jwt: string, userId: string, reason: string): Promise<{
    ok: boolean;
    error?: string;
  }> {
    if (!this.isAvailable()) {
      return { ok: false, error: 'CheckfireGames not configured' };
    }

    try {
      const response = await fetch(
        `${this.config.url}/api/users/${userId}/report`,
        {
          method: 'POST',
          headers: {
            'Authorization': `Bearer ${jwt}`,
            'Content-Type': 'application/json',
          },
          body: JSON.stringify({ reason }),
          signal: AbortSignal.timeout(this.config.timeoutMs),
        }
      );

      if (!response.ok) {
        console.error('[checkfire-games]', response.status);
        return { ok: false, error: `HTTP ${response.status}` };
      }

      return { ok: true };
    } catch (error) {
      console.error('[checkfire-games]', (error as Error).message);
      return { ok: false, error: (error as Error).message };
    }
  }

  /**
   * Block a user
   */
  async blockUser(jwt: string, userId: string): Promise<{
    ok: boolean;
    error?: string;
  }> {
    if (!this.isAvailable()) {
      return { ok: false, error: 'CheckfireGames not configured' };
    }

    try {
      const response = await fetch(
        `${this.config.url}/api/users/${userId}/block`,
        {
          method: 'POST',
          headers: {
            'Authorization': `Bearer ${jwt}`,
          },
          signal: AbortSignal.timeout(this.config.timeoutMs),
        }
      );

      if (!response.ok) {
        return { ok: false, error: `HTTP ${response.status}` };
      }

      return { ok: true };
    } catch (error) {
      console.error('[checkfire-games]', (error as Error).message);
      return { ok: false, error: (error as Error).message };
    }
  }

  /**
   * Unblock a user
   */
  async unblockUser(jwt: string, userId: string): Promise<{
    ok: boolean;
    error?: string;
  }> {
    if (!this.isAvailable()) {
      return { ok: false, error: 'CheckfireGames not configured' };
    }

    try {
      const response = await fetch(
        `${this.config.url}/api/users/${userId}/block`,
        {
          method: 'DELETE',
          headers: {
            'Authorization': `Bearer ${jwt}`,
          },
          signal: AbortSignal.timeout(this.config.timeoutMs),
        }
      );

      if (!response.ok) {
        return { ok: false, error: `HTTP ${response.status}` };
      }

      return { ok: true };
    } catch (error) {
      console.error('[checkfire-games]', (error as Error).message);
      return { ok: false, error: (error as Error).message };
    }
  }
}

export const checkfireClient = new CheckfireGamesClient();
```

---

### STEP 3: Add Auth Endpoints to `server/src/index.ts`

**New endpoints for CheckfireGames integration:**

```typescript
import { checkfireClient } from './checkfire-games-client';

// Existing imports...

// New routes for CheckfireGames auth
app.post('/api/auth/checkfire/request-link', async (req, res) => {
  try {
    const { email } = req.body;
    if (!email || typeof email !== 'string') {
      return res.status(400).json({ error: 'Email required' });
    }

    const result = await checkfireClient.requestSignInLink(email);
    if (!result.ok) {
      return res.status(502).json({ error: result.error });
    }

    res.json({ ok: true, message: 'Check your email for sign-in link' });
  } catch (error) {
    res.status(500).json({ error: (error as Error).message });
  }
});

app.post('/api/auth/checkfire/verify', async (req, res) => {
  try {
    const { token } = req.body;
    if (!token) {
      return res.status(400).json({ error: 'Token required' });
    }

    const result = await checkfireClient.verifySignInLink(token);
    if (!result.ok) {
      return res.status(401).json({ error: result.error });
    }

    // Now you have:
    // - result.user: CheckfireGames user
    // - result.jwt: CheckfireGames JWT
    
    // Option A: Create/sync to BugSwarm user
    let bugswarmUser = await db.findUserByEmail(result.user!.email);
    if (!bugswarmUser) {
      bugswarmUser = await db.createUser({
        email: result.user!.email,
        displayName: result.user!.display_name || result.user!.email.split('@')[0],
        checkfireId: result.user!.id,  // Track CheckfireGames user
        isVerified: result.user!.is_verified,
      });
    } else {
      // Update with CheckfireGames info
      await db.updateUser(bugswarmUser.id, {
        checkfireId: result.user!.id,
        isVerified: result.user!.is_verified,
      });
    }

    // Option B: Return both JWTs or forward CheckfireGames JWT
    const bugswarmJWT = generateJWT(bugswarmUser.id);
    
    res.json({
      ok: true,
      user: bugswarmUser,
      jwt: bugswarmJWT,
      checkfireJWT: result.jwt,  // For future calls to CheckfireGames
    });
  } catch (error) {
    res.status(500).json({ error: (error as Error).message });
  }
});

app.post('/api/auth/checkfire/verify-code', async (req, res) => {
  try {
    const { email, code } = req.body;
    if (!email || !code) {
      return res.status(400).json({ error: 'Email and code required' });
    }

    const result = await checkfireClient.verifySignInCode(email, code);
    if (!result.ok) {
      return res.status(401).json({ error: result.error });
    }

    // Same sync logic as above...
    let bugswarmUser = await db.findUserByEmail(result.user!.email);
    if (!bugswarmUser) {
      bugswarmUser = await db.createUser({
        email: result.user!.email,
        displayName: result.user!.display_name || result.user!.email.split('@')[0],
        checkfireId: result.user!.id,
        isVerified: result.user!.is_verified,
      });
    }

    const bugswarmJWT = generateJWT(bugswarmUser.id);
    res.json({
      ok: true,
      user: bugswarmUser,
      jwt: bugswarmJWT,
      checkfireJWT: result.jwt,
    });
  } catch (error) {
    res.status(500).json({ error: (error as Error).message });
  }
});
```

---

### STEP 4: Update Configuration Files

**Update `config.example.json`:**

```json
{
  "checkfireGames": {
    "enabled": false,
    "url": "https://api.checkfiregames.com",
    "apiKey": "",
    "timeoutMs": 10000
  }
}
```

**Update `.env` or docker-compose .env:**

```bash
CHECKFIRE_GAMES_ENABLED=false
CHECKFIRE_GAMES_URL=https://api.checkfiregames.com
CHECKFIRE_GAMES_API_KEY=
CHECKFIRE_GAMES_TIMEOUT_MS=10000
```

---

### STEP 5: Update README.md

Add this section to the Configuration area:

```markdown
### CheckfireGames Integration

Optionally delegate user authentication to CheckfireGames API for a shared user pool across games:

| Setting | Default | Purpose |
| --- | --- | --- |
| `checkfireGames.enabled` | `false` | Enable CheckfireGames auth |
| `checkfireGames.url` | `https://api.checkfiregames.com` | CheckfireGames API base URL |
| `checkfireGames.apiKey` | empty | Server-to-server API key (if needed) |
| `checkfireGames.timeoutMs` | `10000` | Request timeout |

Supported environment variables:

| Variable | Maps to |
| --- | --- |
| `CHECKFIRE_GAMES_ENABLED` | `checkfireGames.enabled` |
| `CHECKFIRE_GAMES_URL` | `checkfireGames.url` |
| `CHECKFIRE_GAMES_API_KEY` | `checkfireGames.apiKey` |
| `CHECKFIRE_GAMES_TIMEOUT_MS` | `checkfireGames.timeoutMs` |

**Usage:**
When enabled, users can sign in via CheckfireGames (shared auth system) while all BugSwarm game logic remains local to BugSwarm.

New endpoints:
- `POST /api/auth/checkfire/request-link` - Request sign-in link
- `POST /api/auth/checkfire/verify` - Verify link/token
- `POST /api/auth/checkfire/verify-code` - Verify 6-digit code

Existing local auth (`/api/auth/sign-in`) continues to work for backward compatibility.
```

---

## 🧪 Testing

### Local Testing

```bash
# 1. Enable in config/app.json
{
  "checkfireGames": {
    "enabled": true,
    "url": "https://api.checkfiregames.com",
    "timeoutMs": 10000
  }
}

# 2. Start BugSwarm
.\dev.ps1

# 3. Test request-link endpoint
curl -X POST http://localhost:3000/api/auth/checkfire/request-link \
  -H "Content-Type: application/json" \
  -d '{"email":"test@example.com"}'

# Expected: 200 OK with message
```

### Docker Testing

```bash
docker compose up

# Test from container
curl -X POST http://hive:3000/api/auth/checkfire/request-link \
  -H "Content-Type: application/json" \
  -d '{"email":"test@example.com"}'
```

---

## 🚀 Deployment

### Production Setup

```bash
# SSH to production
ssh pi@homebridge.local

# Edit .env
nano /home/pi/portainer_data/hive/.env

# Add:
CHECKFIRE_GAMES_ENABLED=true
CHECKFIRE_GAMES_URL=https://api.checkfiregames.com
```

### Verify After Deploy

```bash
# Check logs
docker compose logs -f hive | grep checkfire

# Should see: "[checkfire-games]" messages
# No errors should appear
```

---

## ✅ Checklist

- [ ] Added `CheckfireGamesConfig` interface to `config.ts`
- [ ] Added loading logic in `loadConfig()`
- [ ] Created `checkfire-games-client.ts` service
- [ ] Added auth endpoints to `index.ts`
- [ ] Updated `config.example.json`
- [ ] Updated `.env` with new variables
- [ ] Updated `README.md` with documentation
- [ ] npm run typecheck passes
- [ ] npm test passes
- [ ] Local testing successful
- [ ] Ready for production deployment

---

## 🐛 Troubleshooting

| Issue | Solution |
| --- | --- |
| "CheckfireGames not configured" | Check `CHECKFIRE_GAMES_ENABLED=true` and `CHECKFIRE_GAMES_URL` are set |
| Connection timeout | Increase `CHECKFIRE_GAMES_TIMEOUT_MS` or check API availability |
| 401 from CheckfireGames | Verify token/code is correct and not expired |
| User not syncing | Check `createUser()` and `updateUser()` functions in your DB layer |
| CORS error | Ensure BugSwarm Origin is allowed by CheckfireGames (should be default) |

---

## 🎓 Key Benefits

✅ Shared user authentication across games
✅ Unified user database
✅ Future: shared admin dashboard
✅ Future: unified ratings system
✅ Users sign in once, play multiple games

---

## 📌 Notes

- Existing `/api/auth/sign-in` continues to work (no breaking changes)
- Users can use either auth method
- CheckfireGames is **optional** (graceful fallback to local auth)
- All BugSwarm game logic remains unchanged
- No dependency on CheckfireGames for gameplay

This is the **recommended minimal integration** that provides maximum benefit with minimal risk.
