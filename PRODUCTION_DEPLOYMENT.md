# Vybe Production Deployment Guide

Complete guide to deploy Vybe to production on Fly.io (free tier).

---

## 📋 Prerequisites

- Fly.io account (free at [fly.io](https://fly.io))
- Domain name (optional, for custom domain)
- Google Cloud project (for OAuth)

---

## 🚀 One-Command Deploy

```bash
# 1. Install Fly CLI (if not installed)
curl -L https://fly.io/install.sh | sh
export FLYCTL_INSTALL="$HOME/.fly"
export PATH="$FLYCTL_INSTALL/bin:$PATH"

# 2. Login
flyctl auth login

# 3. Run deploy script
cd "/Users/radheshyambhati/Developer/Calling system"
./deploy-fly.sh
```

---

## 🔐 Required Secrets (Set After First Deploy)

```bash
# Generate secrets once and keep secure
VAPID_PUBLIC_KEY=$(openssl rand -base64 32)
VAPID_PRIVATE_KEY=$(openssl rand -base64 32)
LIVEKIT_API_KEY=$(openssl rand -base64 32)
LIVEKIT_API_SECRET=$(openssl rand -base64 32)
TURN_SECRET=$(openssl rand -base64 32)
JWT_SECRET=$(openssl rand -base64 64)

# Set all at once
flyctl secrets set \
  VAPID_PUBLIC_KEY="$VAPID_PUBLIC_KEY" \
  VAPID_PRIVATE_KEY="$VAPID_PRIVATE_KEY" \
  VAPID_SUBJECT="mailto:admin@yourdomain.com" \
  LIVEKIT_API_KEY="$LIVEKIT_API_KEY" \
  LIVEKIT_API_SECRET="$LIVEKIT_API_SECRET" \
  TURN_SECRET="$TURN_SECRET" \
  JWT_SECRET="$JWT_SECRET" \
  GOOGLE_CLIENT_ID="your-google-client-id.apps.googleusercontent.com" \
  GOOGLE_CLIENT_SECRET="your-google-client-secret" \
  TURN_URL="turn:turn.metered.ca:3478?transport=udp" \
  TURN_USERNAME="your-metered-username" \
  TURN_CREDENTIAL="your-metered-password" \
  EMAIL_HOST="smtp.sendgrid.net" \
  EMAIL_PORT="587" \
  EMAIL_USERNAME="apikey" \
  EMAIL_PASSWORD="your-sendgrid-api-key" \
  EMAIL_FROM="noreply@yourdomain.com" \
  CORS_ORIGINS="https://yourdomain.com" \
  APP_BASE_URL="https://yourdomain.com" \
  --app vybe --stage

# Deploy again to pick up secrets
flyctl deploy --app vybe --dockerfile backend/Dockerfile.fly
```

---

## 🌐 Custom Domain

```bash
# Add custom domain
flyctl certs create yourdomain.com --app vybe

# Check status
flyctl certs show yourdomain.com --app vybe

# Add CNAME in your DNS provider:
# yourdomain.com  ->  vybe.fly.dev
```

---

## 📊 Multi-Region Setup (Optional)

For global low latency, deploy additional regions:

```bash
# Deploy to additional regions
flyctl scale count 2 --region iad,lax --app vybe
# Or deploy separate apps per region and configure VYBE_MEDIA_NODES

# Set multi-region nodes (format: region=httpsUrl,wssUrl,countries)
flyctl secrets set \
  VYBE_MEDIA_NODES="us-east=https://us.vybe.app,wss://us.vybe.app,US|CA|MX;eu-west=https://eu.vybe.app,wss://eu.vybe.app,DE|FR|GB;ap-south=https://ap.vybe.app,wss://ap.vybe.app,IN|SG|AU" \
  VYBE_MEDIA_DEFAULT_REGION="us-east" \
  --app vybe
```

---

## 🔧 Environment Variables Reference

| Variable | Required | Description |
|----------|----------|-------------|
| `VAPID_PUBLIC_KEY` | ✅ | Push notification public key |
| `VAPID_PRIVATE_KEY` | ✅ | Push notification private key |
| `VAPID_SUBJECT` | ✅ | `mailto:admin@yourdomain.com` |
| `LIVEKIT_API_KEY` | ✅ | LiveKit server API key |
| `LIVEKIT_API_SECRET` | ✅ | LiveKit server API secret |
| `TURN_SECRET` | ✅ | coturn static auth secret |
| `JWT_SECRET` | ✅ | JWT signing secret (64+ chars) |
| `GOOGLE_CLIENT_ID` | ✅ | Google OAuth client ID |
| `GOOGLE_CLIENT_SECRET` | ✅ | Google OAuth client secret |
| `TURN_URL` | ✅ | TURN server URL (Metered.ca) |
| `TURN_USERNAME` | ✅ | TURN username |
| `TURN_CREDENTIAL` | ✅ | TURN password |
| `EMAIL_HOST` | Optional | SMTP host (SendGrid) |
| `EMAIL_PORT` | Optional | SMTP port (587) |
| `EMAIL_USERNAME` | Optional | SMTP username |
| `EMAIL_PASSWORD` | Optional | SMTP password |
| `EMAIL_FROM` | Optional | From email address |
| `CORS_ORIGINS` | ✅ | `https://yourdomain.com` |
| `APP_BASE_URL` | ✅ | `https://yourdomain.com` |
| `VYBE_MEDIA_NODES` | Optional | Multi-region config |
| `VYBE_MEDIA_DEFAULT_REGION` | Optional | Default region |

---

## 📈 Monitoring & Alerting

```bash
# View logs
flyctl logs --app vybe

# View metrics
flyctl dashboard --app vybe

# SSH into VM for debugging
flyctl ssh console --app vybe

# Check LiveKit health
flyctl ssh console --app vybe -C "wget -qO- http://localhost:7880/"

# Check coturn
flyctl ssh console --app vybe -C "turnadmin -l"
```

---

## 🛡️ Security Checklist

- [ ] All secrets generated with `openssl rand -base64 32`
- [ ] Google OAuth configured with authorized origins
- [ ] Custom domain with valid TLS certificate
- [ ] Rate limiting enabled (configured in `application-prod.yml`)
- [ ] WebSocket security enabled (connection limits, origin validation)
- [ ] Push notifications VAPID keys configured
- [ ] TURN server configured (Metered.ca or self-hosted)
- [ ] Custom domain with TLS certificate
- [ ] Database backups enabled (Fly PG has PITR)

---

## 💰 Free Tier Limits (Fly.io)

| Resource | Limit |
|----------|-------|
| VMs | 3 shared-cpu-1x (256 MB each) |
| PostgreSQL | 1 GB (forever free) |
| Bandwidth | 160 GB/month |
| IPv6 Anycast | ✅ Included |
| Auto-stop | Scales to 0 when idle |

---

## 🐛 Troubleshooting

### Calls fail behind corporate firewall
- Ensure TURN server is configured (Metered.ca free 500MB/mo)
- Check `TURN_URL`, `TURN_USERNAME`, `TURN_CREDENTIAL` secrets

### Push notifications not working
- Verify VAPID keys are set correctly
- Check browser notification permissions
- Verify `VAPID_SUBJECT` matches your domain

### High latency for international users
- Configure `VYBE_MEDIA_NODES` for multi-region
- Deploy additional Fly apps in other regions

### Database connection issues
- Check `flyctl postgres attach vybe-db --app vybe`
- Verify `DATABASE_URL` is set automatically

---

## 🔄 Updates & Maintenance

```bash
# Deploy updates
flyctl deploy --app vybe --dockerfile backend/Dockerfile.fly

# Scale VMs
flyctl scale count 2 --app vybe

# Restart app
flyctl apps restart vybe

# View secrets (masked)
flyctl secrets list --app vybe
```

---

## 📞 Support

- Fly.io Docs: https://fly.io/docs/
- LiveKit Docs: https://docs.livekit.io/
- coturn Docs: https://github.com/coturn/coturn
- Web Push Protocol: https://tools.ietf.org/html/rfc8030