# Vybe Quickstart - Deploy in 15 Minutes

## 🎯 Goal: Deploy Vybe to production on Fly.io (free tier)

---

## Step 1: Install Fly CLI (2 min)

```bash
# macOS
brew install flyctl

# Linux
curl -L https://fly.io/install.sh | sh
export FLYCTL_INSTALL="$HOME/.fly"
export PATH="$FLYCTL_INSTALL/bin:$PATH"

# Verify
flyctl version
```

---

## Step 2: Login & Create App (3 min)

```bash
# Login (opens browser)
flyctl auth login

# Create app (first time only)
flyctl apps create vybe --org personal
```

---

## Step 3: Create Database & Redis (3 min)

```bash
# PostgreSQL (free 1 GB forever)
flyctl postgres create --name vybe-db --region iad --vm-size shared-cpu-1x --volume-size 3

# Attach to app
flyctl postgres attach vybe-db --app vybe

# Redis (free)
flyctl redis create --name vybe-redis --region iad --vm-size shared-cpu-1x
flyctl redis attach vybe-redis --app vybe
```

---

## Step 4: Generate Secrets (1 min)

```bash
# Run these and save the outputs
openssl rand -base64 32  # VAPID_PUBLIC_KEY
openssl rand -base64 32  # VAPID_PRIVATE_KEY
openssl rand -base64 32  # LIVEKIT_API_KEY
openssl rand -base64 32  # LIVEKIT_API_SECRET
openssl rand -base64 32  # TURN_SECRET
openssl rand -base64 64  # JWT_SECRET
```

---

## Step 5: Get External Services (3 min)

### Google OAuth
1. Go to [Google Cloud Console](https://console.cloud.google.com/apis/credentials)
2. Create OAuth 2.0 Client ID (Web Application)
3. Authorized JavaScript Origins: `https://vybe.fly.dev` (update after deploy)
4. Copy Client ID & Secret

### TURN Server (Metered.ca - Free 500MB/mo)
1. Sign up at [metered.ca](https://metered.ca)
2. Get TURN credentials from dashboard
3. Copy URL, Username, Password

---

## Step 6: Set All Secrets (2 min)

```bash
# Replace values below with your generated secrets
flyctl secrets set \
  VAPID_PUBLIC_KEY="YOUR_VAPID_PUBLIC_KEY" \
  VAPID_PRIVATE_KEY="YOUR_VAPID_PRIVATE_KEY" \
  VAPID_SUBJECT="mailto:admin@yourdomain.com" \
  LIVEKIT_API_KEY="YOUR_LIVEKIT_API_KEY" \
  LIVEKIT_API_SECRET="YOUR_LIVEKIT_API_SECRET" \
  TURN_SECRET="YOUR_TURN_SECRET" \
  JWT_SECRET="YOUR_JWT_SECRET" \
  GOOGLE_CLIENT_ID="YOUR_GOOGLE_CLIENT_ID" \
  GOOGLE_CLIENT_SECRET="YOUR_GOOGLE_CLIENT_SECRET" \
  TURN_URL="turn:turn.metered.ca:3478?transport=udp" \
  TURN_USERNAME="YOUR_METERED_USERNAME" \
  TURN_CREDENTIAL="YOUR_METERED_PASSWORD" \
  CORS_ORIGINS="https://vybe.fly.dev" \
  APP_BASE_URL="https://vybe.fly.dev" \
  --app vybe --stage

# Deploy to pick up secrets
flyctl deploy --app vybe --dockerfile backend/Dockerfile.fly
```

---

## Step 7: Test & Verify (1 min)

```bash
# Check deployment
flyctl status --app vybe

# View logs
flyctl logs --app vybe

# Open in browser
open https://vybe.fly.dev
```

---

## ✅ Success! Your Vybe is Live

### Test These Features:
- [ ] Sign up / Login
- [ ] Voice call (audio only)
- [ ] Video call
- [ ] Screen share
- [ ] Remote control (request/accept)
- [ ] Push notifications (allow when prompted)
- [ ] PWA install (Add to Home Screen)

---

## 🌐 Add Custom Domain (Optional)

```bash
# Add domain
flyctl certs create yourdomain.com --app vybe

# Check status
flyctl certs show yourdomain.com --app vybe

# Update CORS & secrets with new domain
flyctl secrets set \
  CORS_ORIGINS="https://yourdomain.com" \
  APP_BASE_URL="https://yourdomain.com" \
  VAPID_SUBJECT="mailto:admin@yourdomain.com" \
  --app vybe --stage

flyctl deploy --app vybe --dockerfile backend/Dockerfile.fly
```

---

## 💰 Cost: $0/month (Free Tier)

| Resource | Free Limit |
|----------|------------|
| VMs | 3 × shared-cpu-1x |
| PostgreSQL | 1 GB |
| Redis | Included |
| Bandwidth | 160 GB/mo |
| IPv6 Anycast | ✅ |

---

## 🆘 Troubleshooting

| Issue | Fix |
|-------|-----|
| Calls fail | Check TURN secrets (Metered.ca) |
| Push not working | Verify VAPID keys, allow notifications |
| High latency | Add multi-region nodes |
| Deploy fails | Check `flyctl logs --app vybe` |

---

## 📚 Full Documentation

- [PRODUCTION_DEPLOYMENT.md](PRODUCTION_DEPLOYMENT.md) - Complete guide
- [IMPLEMENTATION_SUMMARY.md](IMPLEMENTATION_SUMMARY.md) - Feature summary
- [Fly.io Docs](https://fly.io/docs/)
- [LiveKit Docs](https://docs.livekit.io/)