# Vybe — Private Secure Communication Platform

A full-stack secure communication platform featuring **email/password, Google OAuth, Passkeys (WebAuthn), and MFA authentication**, **Find & Invite People (email + copy-and-paste direct chat links)**, **end-to-end encrypted messaging (X3DH + Double Ratchet)**, **group chat**, **2G/3G-to-4K adaptive voice/video calls (LiveKit SFU + automatic P2P WebRTC fallback)**, **scheduled meetings & 15-minute expiring instant links**, **screen sharing with audio**, **consent-based remote control**, **native macOS Desktop App (`.dmg`)**, and **moderation**.

## Mac Desktop App (`.dmg`) — Download & Install

- **Direct Download (macOS Apple Silicon `arm64`):**
  [Download Vybe-1.0.0-arm64.dmg](https://github.com/radheshyambhati/vybe/releases/download/v1.0.0/Vybe-1.0.0-arm64.dmg) ([All Releases](https://github.com/radheshyambhati/vybe/releases/tag/v1.0.0))

### Installation Steps (macOS)
1. Download `Vybe-1.0.0-arm64.dmg` and open it.
2. Drag **Vybe** into your **Applications** folder.
3. Because this release is currently unsigned (no Apple Developer ID notarization), clear the browser quarantine flag once in **Terminal** before opening:
   ```bash
   xattr -cr /Applications/Vybe.app && open /Applications/Vybe.app
   ```
4. Grant **Camera**, **Microphone**, and **Screen Recording** permissions when prompted (and **Accessibility** in *System Settings → Privacy & Security → Accessibility* if you host remote-control sessions).

### Build `.dmg` Locally from Source
```bash
cd desktop
npm install
npm run build:mac
# Output: desktop/dist/Vybe-1.0.0-arm64.dmg
```

> **Note:** The desktop app loads `https://calling-system.cv` directly, so UI, chat, and calling updates deployed to Render appear automatically without re-downloading a new `.dmg` unless native Electron code (`desktop/`) changes.

## Quick Start

```bash
# Prerequisites: Java 21+, Maven 3.9+, Node 20+

# 1. Local dev (H2 file-based database in backend/data/):
cd backend
mvn spring-boot:run -Dspring-boot.run.profiles=test
# Backend starts on http://localhost:8080

# 2. Frontend (React + Vite):
cd frontend
npm install
npm run dev
# Opens on http://localhost:3000 (proxies /api and /ws to :8080)
```

### Local Wi-Fi HTTPS Testing (Phone / Multi-Device Camera & Mic)

Browsers require HTTPS for camera/microphone access on LAN IP addresses:

```bash
# Load LiveKit Cloud credentials from .env.local and run on 0.0.0.0:8443
set -a && source .env.local && set +a
export SPRING_PROFILES_ACTIVE=test,devhttps
export CORS_ORIGINS="https://localhost:8443,https://<YOUR_LAN_IP>:8443"
export APP_BASE_URL="https://<YOUR_LAN_IP>:8443"
cd backend && mvn spring-boot:run -Dspring-boot.run.arguments="--server.address=0.0.0.0" -P '!frontend-build'
```

Environment variables can be set via `.env.local` / `.env.production` or exported in your shell. See `.env.example` for all options.

---

## Table of Contents

- [Architecture](#architecture)
- [Features](#features)
- [Frontend Pages](#frontend-pages)
- [Backend API](#backend-api)
- [WebSocket Events](#websocket-events)
- [E2EE Protocol](#e2ee-protocol)
- [Database Schema](#database-schema)
- [Deployment](#deployment)
- [CI/CD](#cicd)
- [Security](#security)
- [Project Structure](#project-structure)

---

## Architecture

```
                    Internet
                        │
                        │ HTTPS / WSS
                        ▼
           React SPA (Vite build)
                        │
                        ▼
            Spring Boot Backend (Render)
         ┌──────────────┴──────────────┐
         │                             │
  REST API + WebSocket          Media Server
         │                             │
         └──────────────┬──────────────┘
                        │
                 PostgreSQL Database
                        │
                Offline Encrypted Data

           Browser → Browser (WebRTC)
        Audio • Video • Screen Sharing
```

### Technology Stack

| Layer | Technology | Purpose |
|-------|-----------|---------|
| **Frontend** | React 19 + Vite 6 | Single-page app (SPA) with client-side routing |
| **Styling** | Tailwind CSS 4 (Vite plugin) | Responsive Dark, Light, and System themes with CSS design tokens |
| **State** | Zustand | Global stores (auth, conversations, calls, notifications, theme) |
| **Real-time** | WebSocket API | Messaging, typing, presence, signaling |
| **Media** | LiveKit Cloud + WebRTC P2P/Mesh Fallback | Adaptive 2G/3G-to-4K video (`180p`–`2160p`), Opus speech (`dtx`/`red`), screen share with audio, automatic `/ws/signaling` + STUN/TURN fallback |
| **Desktop** | Electron (macOS `.dmg`) | Native Dock bounce, background WebSockets, autoplay ringtone, `desktopCapturer`, global kill-switch (`Cmd/Ctrl+Shift+Esc`) |
| **Crypto** | Web Crypto API | E2EE (ECDH P-256 + AES-256-GCM, prekey bundle, Double Ratchet) |
| **Backend** | Java 21 + Spring Boot 3.2 | REST API + WebSocket server |
| **Auth** | Spring Security + BCrypt | Email/password auth, email verification, session cookies |
| **ORM** | Spring Data JPA + Hibernate | Database access |
| **Database** | PostgreSQL 16 | Persistent storage |
| **CI** | GitHub Actions | Automated build + test (`ci.yml`) |
| **Hosting** | Render + GHCR | Backend serves the bundled React build; Docker image pushed to GHCR |

---

## Features

### ✅ Implemented

| Feature | Details |
|---------|---------|
| **Email/Password Signup** | Register with email + username + password, email verification via token, BCrypt password hashing |
| **Email Verification** | Token-based verification with expiry, resend capability |
| **Password Reset** | Token-based forgot/reset password flow |
| **Login & Identity** | Email/username login, Google OAuth, WebAuthn Passkeys, TOTP MFA & backup codes, animated VYBE workflow login showcase |
| **Direct & Email Invitations** | Copy-and-paste `/chat-invite/:token` links + email invitations (`/api/invitations`), auto-connects contacts & opens DM immediately |
| **Friend Requests** | Send, accept, decline, cancel friend requests with persistent in-app notifications |
| **Friendships** | List friends, unfriend, block/unblock users |
| **Blocking** | Block/unblock users, block lists, blocked users cannot send requests or messages |
| **Real-time Chat** | WebSocket messaging, conversation management, typing indicators, read receipts, message reactions |
| **Message Reactions** | Emoji reactions on messages |
| **Message Threads** | Reply threads via parentMessageId |
| **Offline Messages** | Server stores encrypted payloads, delivered on reconnect via WebSocket |
| **Group Conversations** | Create groups (name + initial members), add/remove members, leave group |
| **Group Key Management** | Sender wraps message key for each group member using their identity key |
| **Browser Notifications** | Toast notifications, native Notification API, notification center with bell badge, sound alerts, background tab detection |
| **Voice & Video Calls** | LiveKit Cloud adaptive audio/video up to 4K, call history (incoming/outgoing/missed), 1-click callback, network quality MOS indicator |
| **Meetings & Invite Links** | Scheduled meetings with Date & Time picker, instant call links (expire after 15m if unused or when empty), guest join without login, persistent meeting chat, email invitations |
| **Screen Sharing** | Share screen, window, browser tab, or custom region with system/tab audio (`screen_share` + `screen_share_audio`) |
| **Remote Control** | Server-authoritative consent-based remote control: 30s auto-deny, 3/min rate limit, 60s signed capability tokens, per-session HMAC-SHA256 event validator, hash-chained audit log, global `Ctrl/Cmd+Shift+Esc` kill switch |
| **File Sharing** | Upload (multipart), download, image thumbnails, file type icons, lightbox preview, progress bars, conversation files panel, pre-upload preview dialog |
| **End-to-End Encryption** | ECDH P-256 key exchange, prekey bundles (identity key + signed prekey + one-time prekeys), Double Ratchet per-conversation, AES-256-GCM message encryption, per-file wrapped key encryption |
| **Key Management** | Upload identity key, signed prekey, one-time prekeys; fetch user's prekey bundle; replenish one-time prekeys |
| **Rate Limiting** | Sliding window per-IP rate limiter, configurable thresholds, 429 responses |
| **Security Headers** | HSTS, X-Frame-Options, X-Content-Type-Options, Referrer-Policy, Permissions-Policy, CSRF protection |
| **Settings Page** | Profile view, dark/light theme toggle, font size, chat density, notification preferences, privacy toggles (online status, last seen), status message, trusted devices list, E2EE status, about section |
| **System Messages** | Centered muted system messages for call events, connection changes |
| **Message Reply** | Right-click context menu reply, quoted preview in conversation |
| **Global Search** | Ctrl+K search across contacts, conversations, and messages |
| **Skeleton Loading** | Animated skeleton placeholders during data loading |
| **Contact Management** | Edit nickname, block/unblock contacts from right-click context menu |
| **Conversation Pin/Archive** | Pin important conversations, archive inactive ones |
| **Missed Call Alerts** | 30-second incoming call timeout with missed call notification |
| **Call Logging** | Call session records (start/end/type/status), participant tracking per call |
| **Reporting & Moderation** | Report users with reason, admin review/reject/report queue, admin can block reported users |
| **Admin Authentication** | Login via user email/username (admins linked to users table), HTTP-only session cookie |
| **Admin Dashboard** | User list, friend request moderation, report queue, device management, audit log viewer, platform statistics |
| **Audit Log Search** | Client-side filtering of admin activity logs |

### Automated Tests

- **Backend**: 386 tests across integration, service, remote-control security, and validation layers — run via `cd backend && mvn test` (or `mvn -B verify`).
- **Frontend**: 14 tests (layout engine, 2G/3G-to-4K network adaptation, E2EE Double Ratchet, remote-control HMAC/anti-replay validator) — run via `cd frontend && npm test`.

### 🔜 Future

- Multi-device sync with X3DH key agreement
- Windows (`.exe`) & Android (`.apk`) native builds
- Push notifications via Service Worker
- E2EE encrypted cloud backup
- Voice notes
- Disappearing messages
- End-to-end encrypted group calls (MLS-style)

---

## Frontend Pages (React Routes)

All routes are defined in `frontend/src/routes/index.jsx` (react-router 7).

| Route | Component | Purpose |
|-------|-----------|---------|
| `/login`, `/signup`, `/forgot-password`, `/reset-password`, `/verify-email` | `pages/auth/*` | Authentication flow (guest-only layout) |
| `/` | `pages/home/HomePage.jsx` | Main workspace: friends, conversations, messaging, calls |
| `/calls` | `pages/CallsPage.jsx` | Voice/video calls, manual invite link join, call history, and meetings dashboard |
| `/meeting/:token` | `pages/MeetingJoinPage.jsx` | Resolve and join a meeting via invite link (auth or guest) |
| `/chat-invite/:token` | `pages/ChatInvitePage.jsx` | Resolve and accept a direct copy-and-paste chat invite link |
| `/join/:code` | `pages/JoinPage.jsx` | Join group invite flow |
| `/u/:username` | `pages/PublicProfilePage.jsx` | Public user profile |
| `/settings` | `pages/SettingsPage.jsx` | Redesigned 2-column profile, Dark/Light/System theme, privacy, notifications, security & sessions |
| `/admin` | `pages/AdminPage.jsx` | Admin dashboard (user/report/device management, audit logs) |
| `/profile` | `pages/ProfilePage.jsx` | User profile |
| `/onboarding` | `pages/onboarding/OnboardingPage.jsx` | First-run onboarding |

### Frontend Structure

| Area | Path | Purpose |
|------|------|---------|
| **App shell** | `src/App.jsx`, `src/main.jsx` | React entry + providers (router, boot gate, toasts, call overlays) |
| **Routing** | `src/routes/index.jsx` | `createBrowserRouter` with `RequireAuth`/`GuestOnly` guards |
| **Layouts** | `src/layouts/` | `AuthLayout` (guest pages) and `AppLayout` (authenticated shell) |
| **Components** | `src/components/` | `chat/`, `calls/`, `sidebar/`, `ui/` — presentational components |
| **Services** | `src/services/` | API clients + realtime (auth, conversation, message, friend, call, media, admin, settings, websocket) |
| **Stores** | `src/store/` | Zustand stores (auth, conversation, message, friend, call, notification, ui) |
| **E2EE** | `src/ee2e/` | Vendored E2EE stack (crypto, ratchet, e2ee, config, services, vendor) |
| **Config** | `src/config.js` | API/WS base URLs, Google client ID, window shims |
| **Tests** | `tests/` | Node test runner (`npm test`) |

---

## Backend API

### Health

```
GET /api/health
Response: { "status": "UP", "version": "1.0.0" }
```

### Authentication

| Method | Path | Description |
|--------|------|-------------|
| `POST` | `/api/auth/signup` | Register with email, username, password |
| `POST` | `/api/auth/verify-email` | Verify email with token |
| `POST` | `/api/auth/resend-verification` | Resend verification email |
| `POST` | `/api/auth/login` | Login with email or username + password |
| `POST` | `/api/auth/login/mfa` | Complete login with MFA code |
| `POST` | `/api/auth/google` | Exchange a Google ID token for a session |
| `POST` | `/api/auth/logout` | Logout (clear session) |
| `POST` | `/api/auth/forgot-password` | Request password reset token |
| `POST` | `/api/auth/reset-password` | Reset password with token |
| `GET` | `/api/auth/me` | Get current authenticated user |

### Devices

| Method | Path | Description |
|--------|------|-------------|
| `POST` | `/api/devices/register` | Register a device (creates session) |
| `GET` | `/api/devices` | List current user's devices |
| `PUT` | `/api/devices/{id}` | Rename a device |
| `DELETE` | `/api/devices/{id}` | Remove a device |

### Keys (E2EE)

| Method | Path | Description |
|--------|------|-------------|
| `POST` | `/api/keys/bundle` | Upload prekey bundle (identityKey, signedPrekey, oneTimePrekeys) |
| `GET` | `/api/keys/bundle/{userId}` | Fetch a user's prekey bundle (consumes one one-time prekey) |
| `POST` | `/api/keys/one-time` | Upload additional one-time prekeys |
| `GET` | `/api/keys/one-time/count` | Get count of remaining one-time prekeys |

### Friend Requests

| Method | Path | Description |
|--------|------|-------------|
| `POST` | `/api/friend-requests` | Send friend request |
| `GET` | `/api/friend-requests` | List friend requests (sent and received) |
| `PUT` | `/api/friend-requests/{id}/accept` | Accept a friend request |
| `PUT` | `/api/friend-requests/{id}/decline` | Decline a friend request |
| `DELETE` | `/api/friend-requests/{id}` | Cancel a sent friend request |

### Friendships

| Method | Path | Description |
|--------|------|-------------|
| `GET` | `/api/friends` | List friends |
| `DELETE` | `/api/friends/{friendId}` | Remove a friend (unfriend) |

### Blocks

| Method | Path | Description |
|--------|------|-------------|
| `POST` | `/api/blocks` | Block a user |
| `DELETE` | `/api/blocks/{blockedUserId}` | Unblock a user |
| `GET` | `/api/blocks` | List blocked users |

### Conversations

| Method | Path | Description |
|--------|------|-------------|
| `GET` | `/api/conversations` | List user's conversations |
| `POST` | `/api/conversations` | Create conversation (1:1 or group) |
| `GET` | `/api/conversations/{id}` | Get conversation details |
| `PUT` | `/api/conversations/{id}/members` | Update group members (add/remove) |
| `POST` | `/api/conversations/{id}/leave` | Leave a group conversation |

### Messages

| Method | Path | Description |
|--------|------|-------------|
| `GET` | `/api/conversations/{id}/messages` | Get messages (paginated) |
| `DELETE` | `/api/messages/{id}` | Delete a message |
| `PUT` | `/api/messages/{id}/read` | Mark message as read |
| `POST` | `/api/messages/{id}/reactions` | Add/update reaction |
| `DELETE` | `/api/messages/{id}/reactions` | Remove reaction |

### Attachments

| Method | Path | Description |
|--------|------|-------------|
| `POST` | `/api/attachments/upload` | Upload a file (multipart, max 50MB) |
| `GET` | `/api/attachments/{id}` | Download a file |
| `GET` | `/api/attachments/conversation/{convId}` | List conversation files |
| `DELETE` | `/api/attachments/{id}` | Delete a file |

### Calls, Meetings & Invitations

| Method | Path | Description |
|--------|------|-------------|
| `POST` | `/api/calls/invite` | Start/invite a voice or video call |
| `POST` | `/api/calls/{id}/end` | End an active call session |
| `POST` | `/api/calls/{id}/token` | Mint LiveKit call media token |
| `GET` | `/api/calls/history` | Get outgoing, incoming, and missed call history |
| `POST` | `/api/meetings` | Create/schedule a meeting |
| `GET` | `/api/meetings` | List user's hosted and invited meetings |
| `PATCH` | `/api/meetings/{id}` | Edit meeting title or start time (creator only) |
| `PATCH` | `/api/meetings/{id}/status` | Update status (`ACTIVE`, `ENDED`, `CANCELLED`) |
| `POST` | `/api/meetings/{id}/invite-email` | Send meeting invite email & in-app notification |
| `GET` | `/api/meetings/join/{token}` | Validate and resolve a meeting invite link |
| `POST` | `/api/meetings/room-token` | Mint LiveKit meeting room token |
| `POST` | `/api/invitations` | Check if email is on Vybe or send a Vybe registration invite |
| `GET` | `/api/invitations` | List sent invitations (`PENDING`, `ACCEPTED`, `EXPIRED`, `CANCELLED`) |
| `POST` | `/api/invitations/{id}/resend` | Resend and extend an invitation |
| `POST` | `/api/invitations/{id}/cancel` | Cancel a pending invitation |
| `GET` | `/api/invitations/validate` | Publicly validate an invitation token for `/signup` |
| `GET` | `/api/health/ready` | Readiness check (Database, Redis, Media status) |

### Notifications

| Method | Path | Description |
|--------|------|-------------|
| `GET` | `/api/notifications` | List notifications |
| `PUT` | `/api/notifications/{id}/read` | Mark notification as read |
| `PUT` | `/api/notifications/read-all` | Mark all notifications as read |

### Reports

| Method | Path | Description |
|--------|------|-------------|
| `POST` | `/api/reports` | Submit a report against a user |
| `GET` | `/api/reports` | List reports (admin: all; user: own) |

### User

| Method | Path | Description |
|--------|------|-------------|
| `GET` | `/api/users/search` | Search users by username or email |
| `GET` | `/api/users/{id}` | Get user profile |
| `PUT` | `/api/users/settings` | Update user settings |
| `GET` | `/api/users/settings` | Get user settings |

### Admin

| Method | Path | Description |
|--------|------|-------------|
| `POST` | `/api/admin/login` | Admin login (via email/username) |
| `POST` | `/api/admin/logout` | Admin logout |
| `GET` | `/api/admin/dashboard` | Platform statistics |
| `GET` | `/api/admin/users` | List all users |
| `PUT` | `/api/admin/users/{id}/approve` | Approve user |
| `PUT` | `/api/admin/users/{id}/block` | Block/unblock user |
| `GET` | `/api/admin/reports` | List all reports |
| `PUT` | `/api/admin/reports/{id}/status` | Update report status |
| `GET` | `/api/admin/logs` | Audit log entries |

---

## WebSocket Events

### Chat (`/ws/chat`)

- Auth: `user_session` cookie extracted via `ChatAuthHandshakeInterceptor`
- On connect: receives `{ type: "connected", userId, displayName }`

| Event | Direction | Payload |
|-------|-----------|---------|
| `message.send` | Client → Server | `{ ciphertext, iv, receiverId, conversationId, msgType, parentMessageId, wrappedKeys }` |
| `message.receive` | Server → Client | `{ fromUserId, fromName, ciphertext, iv, conversationId, timestamp, msgType, parentMessageId, wrappedKeys, offline? }` |
| `message.delivered` | Server → Client | `{ receiverId, conversationId, timestamp }` |
| `typing` | Bidirectional | `{ conversationId, userId, isTyping }` |
| `presence` | Server → Client | `{ onlineUsers: ["uuid1", "uuid2", ...] }` |

### Signaling (`/ws/signaling`)

Auth: `user_session` cookie extracted via `SignalingAuthHandshakeInterceptor`

| Event | Direction | Payload |
|-------|-----------|---------|
| `offer` | Bidirectional | `{ targetUserId, sdp, withVideo }` |
| `answer` | Bidirectional | `{ targetUserId, sdp }` |
| `ice-candidate` | Bidirectional | `{ targetUserId, candidate }` |
| `callEnd` | Bidirectional | `{ targetUserId }` |
| `peerLeft` | Server → Client | `{ userId }` |
| `group.offer` | Bidirectional | `{ targetUserIds[], sdp, withVideo, groupCallId }` |
| `group.answer` | Bidirectional | `{ targetUserIds[], sdp, groupCallId }` |
| `group.ice-candidate` | Bidirectional | `{ targetUserIds[], candidate, groupCallId }` |
| `group.join` | Bidirectional | `{ groupCallId }` — forwarded to all participants |
| `group.leave` | Client → Server | `{ groupCallId }` |
| `screen.share` | Bidirectional | `{ targetUserId, sharing: bool }` — notifies when screen share starts/stops |
| `remote-control.request` | Client → Server | `{ targetUserId }` — request permission to control screen |
| `remote-control.accept` | Client → Server | `{ targetUserId }` — grant remote control permission |
| `remote-control.deny` | Client → Server | `{ targetUserId }` — deny remote control request |
| `remote-control.stop` | Client → Server | `{ targetUserId }` — stop active remote control |

---

## E2EE Protocol

### Prekey Bundle

Each user maintains a key bundle on the server:

```
Identity Key    — long-term ECDH P-256 public key (SPKI)
Signed Prekey   — medium-term ECDH P-256 key signed by identity key
One-Time Prekeys — short-term ECDH P-256 keys (consumed on fetch)
```

### Encryption Flow (1:1)

```
Alice                                Server                               Bob
  │                                    │                                   │
  │── POST /api/keys/bundle ──────────►│  upload prekey bundle             │
  │── GET /api/keys/bundle/{Bob} ─────►│                                   │
  │◄───────────────────────────────────│──── Bob's prekey bundle ──────────►│
  │                                    │                                   │
  │  ┌──────────────────────────────────────────────────────┐              │
  │  │ ECDH(Alice.Identity, Bob.SignedPrekey)               │              │
  │  │ ECDH(Alice.Ephemeral, Bob.Identity)                  │              │
  │  │ ECDH(Alice.Ephemeral, Bob.SignedPrekey)              │              │
  │  │ ECDH(Alice.Ephemeral, Bob.OneTimePrekey)              │              │
  │  │ → shared_secret (Double Ratchet SK)                  │              │
  │  └──────────────────────────────────────────────────────┘              │
  │                                    │                                   │
  │  Encrypt message with AES-256-GCM  │    Decrypt with derived key       │
  │  using ratchet key                │    using ratchet key               │
  │                                    │                                   │
  │── { ciphertext, iv, wrappedKeys } ──────►                              │
```

### Group Encryption

For group conversations:
1. Sender generates a random message key
2. Wraps the message key with each recipient's identity key (ECDH + AES-GCM)
3. Sends `{ ciphertext, iv, wrappedKeys: { userId: wrappedKey, ... } }`
4. Each recipient unwraps their key using their own identity private key

### Key Properties

- **Algorithm**: ECDH P-256 for key agreement, AES-256-GCM for encryption
- **Key storage**: ECDH private keys in IndexedDB (`vybe-e2ee` database), never sent to server
- **Prekey rotation**: Signed prekey rotated on re-register; one-time prekeys consumed on fetch, replenished by client

---

## Database Schema

### Tables (24)

| Table | Purpose |
|-------|---------|
| `users` | User accounts (email, username, password_hash, verification status) |
| `email_verification_tokens` | Email verification tokens with expiry |
| `password_reset_tokens` | Password reset tokens with expiry |
| `sessions` | User session tokens (hashed) with device reference |
| `admins` | Admin accounts (linked to users via user_id FK) |
| `admin_sessions` | Admin session tokens (hashed) |
| `devices` | Trusted browser/device registrations |
| `user_keys` | E2EE key material (identity, signed prekey, one-time prekeys) |
| `friend_requests` | Friend request relationships (sender, receiver, status) |
| `friendships` | Accepted friend relationships |
| `blocked_users` | User blocking records |
| `group_key_bundles` | Group conversation key material |
| `conversations` | Chat conversations (1:1 and group) |
| `conversation_members` | Membership for conversations |
| `messages` | Encrypted message payloads |
| `message_reads` | Per-user message read tracking |
| `message_reactions` | Emoji reactions on messages |
| `message_attachments` | File attachments metadata |
| `call_sessions` | Call session records (start, end, type, status) |
| `call_participants` | Per-participant call tracking |
| `notifications` | In-app notification records |
| `reports` | User-submitted moderation reports |
| `user_settings` | User preferences (theme, notification toggles) |
| `audit_logs` | Admin action trail |

Full schema: `docs/database/schema.sql` (reference DDL; the authoritative migrations live in `backend/src/main/resources/db/migration/`)

---

## Real-Time Media (Voice / Video / Meetings)

Calls and meetings are powered by Vybe's own real-time media layer — a dedicated
media engine that runs as internal infrastructure and is **never surfaced in the
UI, branding, docs, or client assets**. Users experience it as a native Vybe
feature.

- The browser never holds media credentials. The backend mints short-lived
  access tokens (`POST /api/calls/{id}/token`, `POST /api/meetings/room-token`)
  from server-side credentials.
- Configure via environment variables:
  - `LIVEKIT_URL` — internal media server URL (e.g. `http://media:7880`)
  - `LIVEKIT_API_KEY` / `LIVEKIT_API_SECRET` — server-side API credentials
    (generate with `openssl rand -base64 32`)
- `docker-compose up` starts the internal media server automatically (the
  `media` service, config at `deploy/livekit.yaml`).

## Google Sign-In Setup

The login page uses Google Identity Services (GSI): the browser gets a Google
ID token and exchanges it via `POST /api/auth/google`.

1. Create an OAuth 2.0 **Web application** client in
   [Google Cloud Console](https://console.cloud.google.com/apis/credentials)
   (APIs & Services → Credentials → Create Credentials → OAuth client ID).
2. Add every origin the app is served from to **Authorized JavaScript origins**
   (GSI uses popups — no redirect URI is needed for the ID-token flow):
   - `http://localhost:3000` (Vite dev server)
   - `http://localhost:8080` (backend serving the bundled frontend)
   - your production origin, e.g. `https://chat.example.com`

   A missing origin makes the GSI button fail with
   `[GSI_LOGGER]: The given origin is not allowed for the given client ID.`
3. Configure the client ID in both places:
   - **Backend**: `GOOGLE_CLIENT_ID` env var (validates the ID token's
     audience). Without it, `POST /api/auth/google` returns 503.
   - **Frontend**: `VITE_GOOGLE_CLIENT_ID` env var (falls back to the compiled
     default in `frontend/src/config.js`).
4. Restart the dev server after changing `VITE_GOOGLE_CLIENT_ID` — Vite only
   reads env vars at startup.

## Deployment

### Backend (Render)

1. Push code to GitHub
2. Create a new **Web Service** on [Render](https://render.com)
3. Connect your GitHub repository
4. Use the settings from `render.yaml`:

| Setting | Value |
|---------|-------|
| **Build Command** | `cd backend && mvn clean package -DskipTests` |
| **Start Command** | `java -jar backend/target/vybe-backend-1.0.0-SNAPSHOT.jar --spring.profiles.active=prod` |
| **Health Check** | `/api/health` |

5. Add a **PostgreSQL database** (Render will create one automatically)
6. Set environment variables:

| Variable | Value |
|----------|-------|
| `SPRING_PROFILES_ACTIVE` | `prod` |
| `DATABASE_URL` | `jdbc:postgresql://...` (from Render DB) |
| `DATABASE_USERNAME` | (from Render DB) |
| `DATABASE_PASSWORD` | (from Render DB) |
| `CORS_ORIGINS` | `https://calling-system.cv` |
| `RATE_LIMIT_MAX` | `200` |
| `APP_BASE_URL` | `https://calling-system.cv` |
| `LIVEKIT_URL` / `LIVEKIT_API_KEY` / `LIVEKIT_API_SECRET` | LiveKit Cloud media server credentials |
| `REDIS_HOST` / `REDIS_PASSWORD` / `REDIS_SSL` | Upstash Redis caching & rate-limiting |
| `EMAIL_HOST` / `EMAIL_USERNAME` / `EMAIL_PASSWORD` / `EMAIL_FROM` | SMTP transactional email credentials |

### Frontend (bundled with the backend)

The React app is **not deployed separately** — the multi-stage `backend/Dockerfile`
builds it (`npm run build`) and bundles the output into the Spring Boot JAR,
which serves it at `/` (with SPA fallback for client-side routes). Update
`CORS_ORIGINS` in Render to your app's public origin.

### Production Configuration

The `application-prod.yml` profile reads all configuration from environment variables:
- `$PORT` — server port (Render sets this automatically)
- `$DATABASE_URL` — PostgreSQL JDBC URL
- `$CORS_ORIGINS` — comma-separated allowed origins
- `$RATE_LIMIT_MAX` — max requests per window

---

## CI/CD

GitHub Actions runs on every push to `main`/`master` and on PRs:

- **`.github/workflows/ci.yml`** — CI gate:
  1. **Backend** — Java 21 + Node 22, Redis + PostgreSQL services, `mvn -B verify` (all 344 tests), JAR artifact
  2. **Frontend** — `npm ci` → `npm run build` → `npm test`
  3. **Docker** — production image build check
- **`.github/workflows/deploy.yml`** — on push to `main`/`master`: builds the production Docker image and pushes it to **GHCR** (`latest` + `sha-<short>` tags) using the built-in `GITHUB_TOKEN`

### Test Profiles

| Profile | Database | DDL | Use Case |
|---------|----------|-----|----------|
| `test` | H2 (PostgreSQL compat mode) | `create-drop` | Local dev, fast feedback |
| `test-pg` | PostgreSQL 16 | Flyway migrations | Integration tests (E2EE key lifecycle) |

---

## TURN Server Configuration (Production WebRTC)

When users are behind restrictive NATs or firewalls, WebRTC peer-to-peer connections may fail. A TURN server relays media traffic to ensure calls connect reliably.

### Supported Providers

The application is provider-agnostic. Set these environment variables in your production deployment:

| Variable | Example | Description |
|----------|---------|-------------|
| `TURN_URL` | `turn:turn.example.com:3478` | TURN server URL (use `turns:` for TLS) |
| `TURN_USERNAME` | `user123` | TURN credentials username |
| `TURN_CREDENTIAL` | `pass456` | TURN credentials password/credential |

### Recommended Providers

| Provider | Free Tier | Production Pricing | Notes |
|----------|-----------|-------------------|-------|
| [Metered.ca](https://metered.ca) | 500 MB/month | ~$0.40/GB | 30+ regions, REST API credentials, <30ms latency |
| [Twilio NTS](https://twilio.com/stun-turn) | — | ~$0.40/GB | Enterprise-grade, globally distributed |
| [coturn](https://github.com/coturn/coturn) (self-hosted) | Free (OSS) | Your infrastructure cost | Full control, requires DevOps maintenance |

### How It Works

1. **Backend** serves TURN config at `GET /api/turn/config` — reads from `TURN_URL`, `TURN_USERNAME`, `TURN_CREDENTIAL` env vars
2. **Frontend** fetches this endpoint on app load and sets `window.VYBE_CONFIG.turnServers`
3. `CallManager.getIceServers()` merges STUN + TURN servers when creating `RTCPeerConnection`
4. WebRTC attempts direct P2P first, falls back to TURN relay only when necessary

---

## Security

### Implemented Measures

| Category | Measure | Status |
|----------|---------|--------|
| **Transport** | HSTS (max-age=31536000, includeSubDomains) | ✅ |
| **Transport** | HTTPS / WSS enforced | ✅ (Render) |
| **Cookies** | HTTP-only, Secure, SameSite=Strict | ✅ |
| **Auth** | BCrypt password hashing | ✅ |
| **Auth** | Email verification on signup | ✅ |
| **Auth** | Session tokens stored as SHA-256 hash | ✅ |
| **Headers** | X-Frame-Options: DENY | ✅ |
| **Headers** | X-Content-Type-Options: nosniff | ✅ |
| **Headers** | X-XSS-Protection: 1; mode=block | ✅ |
| **Headers** | Referrer-Policy: strict-origin-when-cross-origin | ✅ |
| **Headers** | Permissions-Policy (camera/mic/display-capture allowed for same-origin calls, geolocation blocked) | ✅ |
| **Rate Limiting** | Sliding window per-IP (configurable, default 100/min) | ✅ |
| **CORS** | Configurable origins, credentials with explicit origins | ✅ |
| **Encryption** | E2EE with ECDH P-256 + AES-256-GCM, prekey bundles | ✅ |
| **Encryption** | Files encrypted client-side with per-file keys | ✅ |
| **Encryption** | Offline messages stored encrypted | ✅ |
| **Input** | `@Valid` annotations on API DTOs | ✅ |
| **Input** | Prepared statements via JPA | ✅ |
| **XSS** | `escHtml()` on all user-generated content | ✅ |
| **Storage** | Private keys never leave the device | ✅ |

### Known Limitations (MVP)

- No forward secrecy (static ECDH keys — future: X3DH-like key ratchet)
- No TURN server configured (P2P calls may fail on restrictive NATs)
- Remote control is 1:1 only (not available in group calls)
- Rate limiter is in-memory (lost on restart — use Redis for production)

---

## Project Structure

```
Vybe/
├── .github/workflows/
│   ├── ci.yml                     # CI: backend (344 tests), frontend, docker build
│   └── deploy.yml                 # Deploy: build + push Docker image to GHCR
│
├── frontend/                      # React 19 + Vite 6 SPA
│   ├── index.html                 # Vite entry
│   ├── vite.config.js             # Dev server :3000, build config
│   ├── package.json               # Deps: react, react-router, zustand, media client
│   ├── tests/ratchet-roundtrip.test.mjs
│   └── src/
│       ├── main.jsx               # React entry (config shims → App)
│       ├── App.jsx                # RouterProvider + boot gate + toasts + call overlays
│       ├── config.js              # API/WS base URLs, Google client ID, window shims
│       ├── routes/index.jsx       # createBrowserRouter + auth guards
│       ├── layouts/               # AuthLayout (guest) / AppLayout (authed shell)
│       ├── pages/                 # auth/*, home/, onboarding/, CallsPage, SettingsPage, AdminPage, ProfilePage
│       ├── components/            # chat/, calls/, sidebar/, ui/ (20 components)
│       ├── services/              # 12 API/realtime service modules
│       ├── store/                 # 7 Zustand stores (auth, conversation, call, ...)
│       ├── ee2e/                  # Vendored E2EE stack (crypto, ratchet, e2ee, vendor)
│       └── utils/helpers.js
│
├── backend/                       # Spring Boot 3.2 (Java 21)
│   ├── Dockerfile                 # Multi-stage: React build → Maven → JRE runtime
│   ├── pom.xml
│   └── src/
│       ├── main/java/com/pscp/
│       │   ├── PscpApplication.java
│       │   ├── config/            # Security, CORS, WebSocket, OAuth2 client, static resources
││       ├── controller/        # 19 REST controllers (auth, calls, meetings, keys, ...)
│       │   ├── dto/               # Request/response DTOs
│       │   ├── entity/            # 27 JPA entities
│       │   ├── exception/         # GlobalExceptionHandler
│       │   ├── repository/        # Spring Data JPA interfaces
│       │   ├── service/           # Business logic (auth, E2EE keys, calls, media tokens, ...)
│       │   ├── validation/        # Custom bean validators
│       │   └── websocket/         # Chat + signaling WS handlers
│       ├── main/resources/
│       │   ├── application*.yml   # dev/prod/test/devhttps profiles
│       │   ├── db/migration/      # Flyway V1–V14 (authoritative schema)
│       │   └── static/.gitkeep    # Bundled React app is copied here at build time
│       └── test/                  # 344 tests (H2 + PostgreSQL)
│
├── deploy/                        # Infrastructure config
│   ├── livekit.yaml               # Media server config (mounted by docker-compose; internal engine)
│   └── Caddyfile                  # Reverse proxy
│
├── docs/
│   ├── PROJECT_ANALYSIS.md        # Deep-dive analysis of the codebase
│   └── database/schema.sql        # Full PostgreSQL V1 schema (24 tables, reference DDL)
│
├── scripts/setup-dev-https.sh     # mkcert-based TLS setup
├── specs/                         # Feature specs (speckit)
├── docker-compose.yml             # PostgreSQL + backend + media server
├── render.yaml                    # Render deployment config
└── README.md                      # This file
```

---

## Development

### Running Locally (no Docker)

```bash
# Terminal 1: Backend (H2 in-memory, no PostgreSQL needed)
cd backend
mvn spring-boot:run -Dspring-boot.run.profiles=test
# Starts on http://localhost:8080

# Terminal 2: Frontend (React + Vite dev server)
cd frontend
npm install
npm run dev
# Opens on http://localhost:3000 (talks to the backend on :8080 cross-origin)
```

### Running with Docker (PostgreSQL + Backend)

```bash
# Build and start both services (from project root)
docker compose up --build
# Backend: http://localhost:8080
# PostgreSQL: localhost:5432
# Health:     http://localhost:8080/api/health

# Stop and remove volumes (fresh DB next time)
docker compose down -v
```

### Running with Docker + HTTPS

```bash
# Step 1: Generate trusted SSL certificates (one-time)
./scripts/setup-dev-https.sh

# Step 2: Start with HTTPS override (from project root)
docker compose -f docker-compose.yml -f docker-compose.devhttps.yml up --build
# Opens on https://localhost:8443
```

### Running without Docker (with HTTPS)

```bash
# Step 1: Generate trusted SSL certificates (one-time)
./scripts/setup-dev-https.sh

# Step 2: Start backend with HTTPS on port 8443
cd backend
mvn spring-boot:run -Dspring-boot.run.profiles=devhttps,test
# Starts on https://localhost:8443

# Step 3: Open in browser
open https://localhost:8443
```

The `devhttps` profile:
- Serves the application on **https://localhost:8443**
- WebSocket uses **WSS** (same host/port): `wss://localhost:8443/ws/chat`
- HSTS is disabled (so you can switch back to HTTP without browser caching)
- Auto-detects the protocol from the current page — no config changes needed

> **Note:** The `devhttps` profile can be combined with other profiles (e.g., `devhttps,test`).
> Certificates are generated by `mkcert` and are trusted by your browser/OS.

### Running Tests

```bash
cd backend

# Fast: H2 in-memory
mvn test -Dspring.profiles.active=test

# Run a specific test
mvn test -Dtest=AdminAuthServiceTest
```

### Creating an Admin User

The application auto-creates a default admin on first startup (see `DatabaseInitializer`):
- Email: `admin@vybe.local`
- Password: printed in the logs on first startup

To create additional admins manually:

```sql
INSERT INTO users (id, email, username, password_hash, email_verified, is_active)
VALUES (uuid_generate_v4(), 'admin2@example.com', 'admin2',
        '$2a$10$...', TRUE, TRUE);

INSERT INTO admins (id, user_id, role, is_active)
VALUES (uuid_generate_v4(), (SELECT id FROM users WHERE email = 'admin2@example.com'),
        'ADMIN', TRUE);
```

---

## License

MIT — See [LICENSE](LICENSE) for details.
