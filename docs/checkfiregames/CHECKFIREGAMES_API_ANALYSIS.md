# CheckfireGames API Analysis for BugSwarm Integration

## 🎯 Executive Summary

**CheckfireGames API** is a **Battle Chess API** (not BugSwarm-specific) built on:
- **Cloudflare Workers** (serverless backend)
- **Cloudflare D1** (SQLite database)
- **Maia-2 AI service** (move suggestions via Container)

**Key Finding:** This is a **complete multiplayer chess platform API**, not a simple move suggestion service. It handles:
- User authentication and profiles
- Match creation and management
- Real-time WebSocket communication
- Rating system (Glicko-2)
- AI opponent (Maia-2 chess engine)
- Admin dashboard

---

## 📊 API Architecture Overview

```
┌────────────────────────────────────────────────────────┐
│          CheckfireGames Battle Chess API               │
│        (Cloudflare Worker + D1 Database)               │
└────────────────────────────────────────────────────────┘
                            │
        ┌───────────────────┼───────────────────┐
        │                   │                   │
        ↓                   ↓                   ↓
   ┌──────────┐        ┌──────────┐       ┌──────────────┐
   │   Auth   │        │  Matches │       │  AI Service  │
   │          │        │  (Chess) │       │  (Maia-2)    │
   │  Users   │        │          │       │  Container   │
   │  Ratings │        │  Moves   │       │              │
   │  Ratings │        │  WebSock │       │  Chess.js    │
   │  Trends  │        │  Ratings │       │  Fallback    │
   └──────────┘        └──────────┘       └──────────────┘
        │                   │                   │
        └───────────────────┼───────────────────┘
                            │
                    ┌───────────────┐
                    │  D1 Database  │
                    │   (SQLite)    │
                    └───────────────┘
```

---

## 🔗 Key API Endpoints (for Chess)

### Authentication (No BugSwarm support yet)
```
POST   /api/auth/request-link          Email magic link
POST   /api/auth/verify                Link verification
POST   /api/auth/verify-preview        Verify link before redeem
POST   /api/auth/verify-code           6-digit code fallback
POST   /api/auth/test-link             Test account creation
```

### Match Management (Chess-specific)
```
POST   /api/chess/matches              Create a match
GET    /api/chess/matches              List user's matches
GET    /api/chess/matches/:id          Get match detail
GET    /api/chess/matches/open         Browse open games (lobby)
POST   /api/chess/matches/:id/join     Join an open game
POST   /api/chess/matches/:id/moves    Play a move (server-validated)
POST   /api/chess/matches/:id/resign   Resign
POST   /api/chess/matches/:id/abandon  Abandon
```

### AI Moves (Maia-2 Engine)
```
POST   /api/chess/matches/:id/ai-move  Request AI move
         → Returns: { ok, move, game_over, match }
```

### Ratings & History
```
GET    /api/chess/me/rating            Get user's rating
GET    /api/chess/me/rating?history=1  Rating trend over games
GET    /api/chess/me/history           Match history
```

### Real-time WebSocket
```
POST   /api/chess/matches/:id/ws-ticket  Get WebSocket ticket
GET    /api/chess/matches/:id/ws?ticket= Connect via WebSocket
       Messages: { type: "move" | "ping" }
```

### KV Store (for settings, openings, etc.)
```
GET    /api/chess/kv                   List keys
GET    /api/chess/kv/:key              Get value
PUT    /api/chess/kv/:key              Upsert value
DELETE /api/chess/kv/:key              Delete key
```

---

## ⚠️ Fundamental Incompatibility with BugSwarm

### Why This API Won't Work for BugSwarm:

**1. Chess-Specific Move Validation**
- Uses vendored `chess.js` v1.4.0 (Chess-specific)
- Move format: `{ from: "e2", to: "e4" }` (chess notation)
- BugSwarm moves are completely different: hex coordinates, stacking rules, special pieces

**2. Chess-Only AI**
- Maia-2 is a **chess-trained model** (doesn't understand BugSwarm rules)
- No fallback to heuristic engine for BugSwarm

**3. No Game Modularity for BugSwarm**
- Architecture is **chess-centric**: every table is `chess_*`
- README says "Others (such as checkers) plug in as game modules"
- But **BugSwarm module does NOT exist** in this repository

**4. Rating System is Chess-Only**
- Glicko-2 rating calculation built into chess module
- Rating events tied to chess match structures

**5. Database Schema Assumes Chess**
- `chess_matches`, `chess_ratings`, `chess_moves`
- Would need new tables for BugSwarm: `hive_matches`, `hive_moves`, etc.

---

## 🏗️ What Would Be Required to Add BugSwarm Support

### Option A: Add BugSwarm as a Game Module (Minimal)

**Effort:** 2-3 weeks

```
1. Create api/src/games/bugswarm/index.js
   • Module hooks: handle(), scheduled()
   • Route table for BugSwarm endpoints
   
2. Add BugSwarm tables to schema
   • hive_matches, hive_moves, hive_ratings
   • User deletion statements
   
3. Implement move validation
   • Hex coordinate validator
   • Legal move generator
   • Game state management
   
4. Add BugSwarm AI fallback
   • Use BugSwarm's heuristic engine
   • Or integrate existing BugSwarm AI
   
5. Document in API_CONTRACT.md
   • New endpoints like /api/bugswarm/matches/*
   • Authentication, errors, response shapes
```

**Result:** `https://api.checkfiregames.com/api/bugswarm/*` endpoints available

---

### Option B: Use CheckfireGames as User System Only (Realistic)

**Effort:** 1-2 weeks (practical)

This is what BugSwarm **should do**:

```
CheckfireGames API provides:
├─ User authentication (magic links, 6-digit codes)
├─ User profiles (ratings, history, blocks, reports)
├─ Shared user database across games
└─ Admin dashboard

BugSwarm provides:
├─ All BugSwarm game logic (matches, moves, validation)
├─ BugSwarm-specific AI (heuristic + Ollama)
├─ Real-time gameplay via Socket.IO
└─ BugSwarm rating system (can sync with shared ratings table)
```

**How it works:**

```
BugSwarm                          CheckfireGames API
  │                                      │
  ├─ User signs in                       │
  │                                      │
  └─→ POST /api/auth/request-link  ←────┤
      (gets email verification)          │
  
  ├─ User clicks link                    │
  │                                      │
  └─→ POST /api/auth/verify        ←────┤
      (gets JWT token)                   │
  
  ├─ All subsequent BugSwarm requests        │
  │  use JWT in Authorization header     │
  │                                      │
  ├─ User profile from CheckfireGames    │
  │  GET /api/me                   ←────┤
  │                                      │
  ├─ BugSwarm game logic stays in BugSwarm │
  │  (move validation, AI, etc.)         │
  │                                      │
  └─ Optionally sync ratings back        │
     POST to CheckfireGames API    ←────┤
```

---

## 🎯 Recommended Integration Approach

### Strategy: Use CheckfireGames for Authentication Only

**Why:**
- Reuses their user, auth, and admin infrastructure
- Avoids duplicating user tables
- Shares leaderboards across games eventually
- BugSwarm keeps complete BugSwarm game logic

**What Changes in BugSwarm:**

#### 1. Update Config (Add CheckfireGames URL)

```typescript
// server/src/config.ts
export interface CheckfireGamesConfig {
  enabled: boolean;
  url: string;
  apiKey: string;  // If needed for server-to-server calls
  timeoutMs: number;
}

export interface AppConfig {
  checkfireGames: CheckfireGamesConfig;
  // ... rest unchanged
}
```

#### 2. Update Authentication Flow

**Current BugSwarm:**
```typescript
// Built-in auth system
POST /api/auth/sign-in
   → email verification
   → JWT token
```

**New Option:**
```typescript
// Can delegate to CheckfireGames
POST /api/auth/request-link
   → delegates to CheckfireGames API
   → returns email verification

// Or keep both:
POST /api/auth/sign-in         ← Local (unchanged)
POST /api/auth/external-verify ← CheckfireGames option
```

#### 3. User Sync (Optional)

```typescript
// When user signs in with CheckfireGames:
GET /api/me (from CheckfireGames)
   → { ok, user: { id, email, display_name, is_verified, ... } }
   
// Map to BugSwarm user, or create if new
if (bugswarmUser.exists) {
  updateFromCheckfireGames(user);
} else {
  createFromCheckfireGames(user);
}
```

#### 4. Rating Sync (Optional)

```typescript
// Push BugSwarm ratings to CheckfireGames
POST /api/users/:id/rating
   Body: { game: "bugswarm", rating: 1500, ... }
   
// Or maintain separate rating systems
// (BugSwarm-only or CheckfireGames shared)
```

---

## 📋 Implementation Checklist

### Phase 1: Understand CheckfireGames (1 week)

- [ ] Read `API_CONTRACT.md` (chess endpoints)
- [ ] Read `INTEGRATION.md` (integration patterns)
- [ ] Run the test endpoint: `GET https://api.checkfiregames.com/api/health`
- [ ] Understand auth flow (request-link → verify)
- [ ] Understand user object shape
- [ ] Understand error responses

### Phase 2: Add CheckfireGames Config to BugSwarm (3 days)

- [ ] Add `checkfireGames` interface to `config.ts`
- [ ] Add loading logic from env vars
- [ ] Add to `config.example.json`
- [ ] Document in `README.md`
- [ ] Update deployment scripts if needed

### Phase 3: Create CheckfireGames Service (1 week)

```typescript
// server/src/checkfire-games-client.ts
export class CheckfireGamesClient {
  async requestSignInLink(email: string): Promise<{ ok }>
  async verifySignInLink(token: string): Promise<{ user, jwt }>
  async verifyCode(email: string, code: string): Promise<{ user, jwt }>
  async getUser(jwt: string): Promise<{ user }>
  async reportUser(targetId: string, reason: string): Promise<{ ok }>
  async blockUser(userId: string): Promise<{ ok }>
  async unblockUser(userId: string): Promise<{ ok }>
  async getBlocks(jwt: string): Promise<{ blocks }>
}

export const checkfireClient = new CheckfireGamesClient();
```

### Phase 4: Integrate Auth (1 week)

**Option A: Keep Local Auth (Simpler)**
- [ ] Add `/api/auth/checkfire/*` endpoints as alternative
- [ ] Keep existing `/api/auth/sign-in` working
- [ ] Let users choose which auth to use
- [ ] Sync user data when both are used

**Option B: Migrate to CheckfireGames Auth (Breaking)**
- [ ] Remove local auth endpoints
- [ ] All users sign in via CheckfireGames
- [ ] Update client to use new auth flow
- [ ] Migrate existing users (optional)

### Phase 5: Rating Integration (Optional, 1 week)

- [ ] Decide: shared or separate rating systems?
- [ ] If shared: push BugSwarm ratings to CheckfireGames
- [ ] If separate: ignore CheckfireGames ratings

### Phase 6: Testing (2 weeks)

- [ ] Test auth flow with CheckfireGames
- [ ] Test user sync
- [ ] Test rating push (if implemented)
- [ ] Test fallback if CheckfireGames is down
- [ ] Test on dev, staging, production

---

## 🔐 Security Considerations

### 1. API Keys and Secrets

```env
# Never commit these
CHECKFIRE_GAMES_URL=https://api.checkfiregames.com
CHECKFIRE_GAMES_API_KEY=... (if needed)
```

### 2. JWT Token Validation

```typescript
// BugSwarm receives JWT from CheckfireGames
// Should validate it's legitimate:
// ✓ Signed by CheckfireGames
// ✓ Not expired
// ✓ Not tampered with

// Can cache user data with TTL to reduce API calls
const cacheKey = `checkfire:user:${userId}`;
const cached = await cache.get(cacheKey);
if (cached) return cached;

const user = await checkfireClient.getUser(jwt);
await cache.set(cacheKey, user, ttl: 3600); // 1 hour
return user;
```

### 3. Cross-Origin Requests

```typescript
// CheckfireGames requires proper CORS headers
// Ensure BugSwarm can call their API:
fetch('https://api.checkfiregames.com/api/auth/request-link', {
  method: 'POST',
  headers: {
    'Content-Type': 'application/json',
    'Origin': 'https://bugswarm.com'
  },
  body: JSON.stringify({ email })
});
```

---

## 🚀 Recommended Minimal Integration (1-2 weeks)

### Keep BugSwarm Mostly Unchanged

**What you're doing:**
1. Add CheckfireGames config to BugSwarm
2. Create a CheckfireGames client library
3. Add `/api/auth/checkfire/*` endpoints
4. Optionally migrate users gradually

**What stays the same:**
- All BugSwarm game logic (matches, moves, AI)
- Socket.IO real-time gameplay
- Local database (can still use)
- Existing endpoints (for backward compatibility)

**New capabilities:**
- Shared user authentication
- Cross-game user profiles
- Shared admin dashboard (future)
- Unified ratings (optional)

---

## 📝 Configuration Example

### Environment Variables

```bash
# Enable CheckfireGames auth
CHECKFIRE_GAMES_ENABLED=true
CHECKFIRE_GAMES_URL=https://api.checkfiregames.com
CHECKFIRE_GAMES_API_KEY=optional-if-needed

# Keep BugSwarm local auth as fallback
ALLOW_LOCAL_AUTH=true
```

### Config File (config/app.json)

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

### Docker Compose

```yaml
services:
  swarm:
    environment:
      CHECKFIRE_GAMES_ENABLED: "true"
      CHECKFIRE_GAMES_URL: "https://api.checkfiregames.com"
      # API key stored in .env, never in YAML
```

---

## ✅ Implementation Path

```
Week 1: Planning & Analysis
├─ Understand CheckfireGames API
├─ Decide: auth only vs full integration?
└─ Design integration architecture

Week 2-3: Config & Client Library
├─ Add CheckfireGames config to BugSwarm
├─ Create CheckfireGamesClient class
├─ Add environment variables
└─ Document configuration

Week 4: Auth Integration
├─ Add /api/auth/checkfire/* endpoints
├─ Implement sign-in flow
├─ Implement user sync
└─ Test with CheckfireGames API

Week 5: Testing & Deployment
├─ Unit tests for client
├─ Integration tests with API
├─ Manual testing (dev, staging)
└─ Deploy to production

Ongoing: Monitoring
├─ Monitor CheckfireGames API availability
├─ Fall back to local auth if API down
├─ Sync ratings periodically
└─ Monitor error rates
```

---

## 🎓 Key Takeaways

1. **CheckfireGames is a Chess API**, not BugSwarm-specific
2. **Adding BugSwarm support would require** creating a new BugSwarm game module in their infrastructure
3. **BugSwarm should use CheckfireGames for** authentication and user profiles only
4. **Keep BugSwarm game logic in BugSwarm** (moves, validation, AI, real-time)
5. **This is a moderate effort**: 1-2 weeks to add auth delegation
6. **Benefits:** shared user database, admin dashboard, unified ratings (future)

---

## 📚 Reference Links

- **CheckfireGames Repo:** https://github.com/zerokelvin-27315/api.checkfiregames
- **API Docs:** `API_CONTRACT.md` (in repo)
- **Integration Guide:** `INTEGRATION.md` (in repo)
- **API Health Check:** `GET https://api.checkfiregames.com/api/health`

---

## 🔄 Architecture Decision Tree

```
"Should BugSwarm use CheckfireGames API?"
│
├─→ For authentication ONLY?
│   YES → Add CheckfireGames client (1-2 weeks)
│           Keep BugSwarm game logic unchanged ✅
│
├─→ For ratings/profiles too?
│   YES → Add rating sync (additional 1 week)
│          Sync hive_ratings to shared_ratings table
│
├─→ For game backend?
│   NO  → Don't use CheckfireGames for game logic
│          They handle chess, you handle swarm ✅
│
└─→ For AI moves?
    NO  → Keep Ollama + heuristic for BugSwarm AI
           Their Maia-2 is chess-only
```

This is the recommended path: use CheckfireGames for auth/users, keep BugSwarm logic in BugSwarm.
