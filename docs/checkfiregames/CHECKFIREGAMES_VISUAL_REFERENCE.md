# CheckfireGames Integration: Visual Reference

## 🎯 The Big Picture

```
                        BEFORE INTEGRATION
┌────────────────────────────────────────────────────────┐
│                    BugSwarm                          │
│                                                        │
│  ├─ Users (local database)                            │
│  ├─ Authentication (local JWT)                        │
│  ├─ BugSwarm game logic                                   │
│  ├─ Ratings (BugSwarm-only)                               │
│  └─ Admin dashboard (BugSwarm-only)                 │
└────────────────────────────────────────────────────────┘

                    AFTER INTEGRATION
┌──────────────────────────────────┐
│   CheckfireGames API             │
│   ├─ Users (shared)              │
│   ├─ Auth (magic links)          │
│   ├─ Reports/blocks              │
│   └─ Admin dashboard             │
└───────────┬──────────────────────┘
            ↓
┌────────────────────────────────────────────────────────┐
│                    BugSwarm                          │
│                                                        │
│  ├─ Users (synced from CheckfireGames)                │
│  ├─ Authentication (dual: local + CheckfireGames)     │
│  ├─ BugSwarm game logic ← UNCHANGED                       │
│  ├─ Ratings (BugSwarm-only, can sync to shared)           │
│  └─ Linked to CheckfireGames admin                    │
└────────────────────────────────────────────────────────┘
```

---

## 🔄 Authentication Flow

### Local Auth (Current)
```
User enters email
      ↓
BugSwarm sends verification link
      ↓
User clicks link
      ↓
BugSwarm creates session
      ↓
User gets BugSwarm JWT
      ↓
User plays BugSwarm
```

### CheckfireGames Auth (New Option)
```
User enters email
      ↓
BugSwarm → POST /api/auth/checkfire/request-link
              to CheckfireGames API
      ↓
CheckfireGames sends verification link
      ↓
User clicks link
      ↓
BugSwarm → POST /api/auth/checkfire/verify
      ↓
CheckfireGames validates → returns CheckfireGames JWT + user
      ↓
BugSwarm creates/syncs user to local database
      ↓
BugSwarm returns BugSwarm JWT
      ↓
User plays BugSwarm (using BugSwarm JWT)
      ↓
Optionally: BugSwarm keeps CheckfireGames JWT for future calls
```

---

## 🏗️ Code Changes Overview

```
server/src/config.ts
├─ Add CheckfireGamesConfig interface (15 lines)
├─ Add to AppConfig (1 line)
├─ Add loading logic (10 lines)
└─ Add to config object (8 lines)
   TOTAL: ~35 lines

server/src/checkfire-games-client.ts (NEW)
├─ Client class with 6-7 methods (300 lines)
├─ Request sign-in link
├─ Verify link/code
├─ Get user
├─ Report/block user
└─ Error handling, logging

server/src/index.ts
├─ POST /api/auth/checkfire/request-link (20 lines)
├─ POST /api/auth/checkfire/verify (30 lines)
├─ POST /api/auth/checkfire/verify-code (30 lines)
└─ User sync to BugSwarm (20 lines)
   TOTAL: ~100 lines

config.example.json
├─ Add "checkfireGames" section (5 lines)

README.md
├─ Add CheckfireGames section (15 lines)
├─ Configuration table
├─ Environment variables
└─ Usage instructions

.env / docker-compose
├─ CHECKFIRE_GAMES_ENABLED
├─ CHECKFIRE_GAMES_URL
├─ CHECKFIRE_GAMES_API_KEY
└─ CHECKFIRE_GAMES_TIMEOUT_MS
```

---

## ✅ Files to Modify (Checklist)

```
❑ server/src/config.ts
  ├─ Add CheckfireGamesConfig interface
  ├─ Add field to AppConfig interface
  ├─ Add loading variables
  └─ Add to config object

❑ server/src/checkfire-games-client.ts (NEW)
  └─ Create entire file (copy from guide)

❑ server/src/index.ts
  ├─ Import checkfireClient
  └─ Add 3 new POST endpoints

❑ config.example.json
  └─ Add "checkfireGames" section

❑ .env (create if doesn't exist)
  └─ Add 4 environment variables

❑ README.md
  └─ Add "CheckfireGames Integration" section

❑ package.json
  └─ No changes needed

❑ database schema
  └─ Optional: add checkfire_id column to users table
     (for linking BugSwarm users to CheckfireGames users)

❑ All other files
  └─ No changes needed!
```

---

## 🔀 Architecture Diagram

```
┌─────────────────────────────────────────────────────────┐
│                      Browser/Client                     │
└─────────────────────────────────────────────────────────┘
                            │
                POST /api/auth/checkfire/*
                            │
        ┌───────────────────┴───────────────────┐
        │                                       │
        ↓                                       ↓
┌──────────────────┐              ┌──────────────────────┐
│   BugSwarm     │              │ CheckfireGames API   │
│   (Port 3000)    │              │ (api.checkfire...)   │
│                  │              │                      │
│ ├─ /api/auth/*   │◄────────────►│ ├─ /api/auth/*       │
│ ├─ /api/matches  │              │ ├─ /api/me           │
│ ├─ /api/moves    │              │ ├─ /api/users/*      │
│ └─ /api/me       │              │ └─ /admin            │
│                  │              │                      │
│ Local Database   │              │ Shared Database      │
│ ├─ users         │              │ ├─ users (shared)    │
│ ├─ hive_matches  │              │ ├─ chess_matches     │
│ ├─ hive_moves    │              │ ├─ chess_ratings     │
│ └─ ...           │              │ └─ ...               │
└──────────────────┘              └──────────────────────┘
```

---

## 🔐 Security Flow

```
1. User enters email
   └─→ Sent to BugSwarm

2. BugSwarm validates email format
   └─→ POST to CheckfireGames (HTTPS)

3. CheckfireGames sends verification email
   └─→ Email contains magic link token

4. User clicks link
   └─→ Browser opens BugSwarm with token in URL

5. BugSwarm extracts token
   └─→ Sends token to CheckfireGames (HTTPS)
   └─→ CheckfireGames validates token signature
   └─→ CheckfireGames burns token (one-time use)

6. CheckfireGames returns:
   ├─ User object (id, email, name, etc.)
   └─ JWT token (signed by CheckfireGames)

7. BugSwarm verifies JWT signature
   └─→ Creates/updates local user
   └─→ Generates BugSwarm JWT
   └─→ Returns BugSwarm JWT to browser

8. Browser stores BugSwarm JWT
   └─→ All BugSwarm requests use BugSwarm JWT
   └─→ All calls to CheckfireGames can use CheckfireGames JWT

Result: Secure, single sign-on across games ✓
```

---

## 🚀 Deployment Diagram

```
Development Machine
├─ config/app.json
│  └─ checkfireGames: { enabled: true, url: "...", ... }
├─ npm start
└─ ✓ Works with CheckfireGames

Docker Compose (Local)
├─ .env
│  └─ CHECKFIRE_GAMES_ENABLED=true
├─ docker compose up
└─ ✓ Container has env vars from .env

Remote Server (homebridge.local)
├─ /home/pi/portainer_data/hive/.env
│  └─ CHECKFIRE_GAMES_ENABLED=true
├─ docker compose up -d
└─ ✓ Works with CheckfireGames

Fallback (if CheckfireGames is down)
└─ Local auth continues to work ✓
```

---

## ⚙️ Configuration Precedence

```
Which config wins? (Priority order)

Level 1 (Highest - Always wins)
└─ Environment Variables
   CHECKFIRE_GAMES_ENABLED=true
   CHECKFIRE_GAMES_URL=https://...
   CHECKFIRE_GAMES_API_KEY=...

Level 2 (Middle)
└─ config/app.json file
   {
     "checkfireGames": {
       "enabled": true,
       "url": "..."
     }
   }

Level 3 (Lowest - Fallback)
└─ Defaults in code
   enabled: false
   url: "https://api.checkfiregames.com"
   timeoutMs: 10000
```

---

## 🧪 Testing Checklist

```
❑ Configuration
  ├─ npm run typecheck passes
  └─ No TypeScript errors

❑ Local Testing
  ├─ POST /api/auth/checkfire/request-link
  │  └─ Works with valid email
  ├─ POST /api/auth/checkfire/verify
  │  └─ Works with token from request-link
  ├─ User is synced to BugSwarm
  │  └─ User can play BugSwarm

❑ Fallback Testing
  ├─ Disable CheckfireGames (enabled: false)
  ├─ POST /api/auth/checkfire/request-link
  │  └─ Returns error (graceful)
  └─ Local auth still works

❑ Docker Testing
  ├─ docker compose up
  ├─ POST /api/auth/checkfire/request-link
  │  └─ Works in container
  └─ Logs show [checkfire-games] messages

❑ Staging/Production
  ├─ Deploy with ./deploy.ps1
  ├─ Check logs: docker compose logs -f hive
  ├─ Verify endpoint: curl /api/health
  └─ Test with real CheckfireGames API
```

---

## 🎓 Key Concepts

```
CheckfireGames = Identity Provider (Who are you?)
├─ Email verification
├─ User profiles
├─ Account security
└─ Shared across games

BugSwarm = Game Backend (What do you play?)
├─ Game logic
├─ Matches and moves
├─ Real-time gameplay
└─ BugSwarm-specific

Integration = Session Bridging
├─ User signs in to CheckfireGames
├─ BugSwarm creates session for that user
├─ Both backends know who the user is
└─ Perfect separation of concerns
```

---

## 🔄 Data Flow: Single BugSwarm Match

```
1. User loads BugSwarm client
   └─→ Browser has BugSwarm JWT

2. User creates a BugSwarm match
   └─→ POST /api/bugswarm/matches (with BugSwarm JWT)
   └─→ BugSwarm validates JWT
   └─→ Creates match in BugSwarm database
   └─→ No call to CheckfireGames needed

3. User plays a move
   └─→ POST /api/bugswarm/matches/:id/move (with BugSwarm JWT)
   └─→ BugSwarm validates move
   └─→ Updates hive_moves in BugSwarm database
   └─→ No call to CheckfireGames needed

4. Match ends (optional: sync rating)
   └─→ BugSwarm calculates rating change
   └─→ Optional: POST to CheckfireGames to sync rating
   └─→ UpdateCheckfireGames user's rating
   └─→ No call required (can be async)

Result:
├─ All gameplay is in BugSwarm
├─ CheckfireGames handles only auth
├─ Perfect separation of concerns
└─ Minimal coupling
```

---

## 🎯 Success Criteria

**After integration, you should have:**

✅ Users can sign in via CheckfireGames
✅ Local sign-in still works (backward compatible)
✅ User data is synced between systems
✅ BugSwarm gameplay is unaffected
✅ No breaking changes for existing users
✅ Logs show [checkfire-games] entries (no errors)
✅ Graceful fallback if CheckfireGames is down

**Result:** Shared auth infrastructure while keeping BugSwarm game logic completely independent.

---

## 🚀 Timeline

```
Monday: Setup & Planning (1 day)
├─ Read documentation
├─ Understand architecture
└─ Plan implementation

Tuesday-Thursday: Implementation (3 days)
├─ Add config (Day 1 morning)
├─ Create client service (Day 1 afternoon)
├─ Add endpoints (Day 2)
├─ Testing (Day 2-3)
└─ Code review/fixes (Day 3)

Friday: Testing & Deployment (1 day)
├─ Local testing
├─ Docker testing
├─ Deploy to staging
├─ Monitor for 24h

Week 2:
├─ Deploy to production
├─ Monitor for issues
├─ Document any learnings
└─ ✓ Done!

Total: 1-2 weeks (not intensive, mostly setup)
```

---

## 📊 Effort vs Benefit

```
Effort: ████░░░░░░ (40% effort)
  ├─ 3 files to modify/create
  ├─ ~400 lines of code total
  └─ Mostly boilerplate

Benefit: ██████████ (100% benefit)
  ├─ Shared user auth
  ├─ Multi-game support
  ├─ Future-proof
  ├─ Shared admin tools
  └─ Unified user profiles

Risk: ██░░░░░░░░ (20% risk)
  ├─ External API dependency
  ├─ But has graceful fallback
  └─ Can disable anytime

Net: HIGH BENEFIT, MEDIUM EFFORT ✅
```

---

This is the visual reference for the entire integration!
