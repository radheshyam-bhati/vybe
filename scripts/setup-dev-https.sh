#!/usr/bin/env bash
# =============================================================================
# Vybe — Developer HTTPS Setup
# =============================================================================
# Generates locally-trusted TLS certificates for local development using mkcert.
# This allows the Spring Boot backend to run with HTTPS during development,
# which is required for WebRTC, secure cookies, and other browser security features.
#
# Prerequisites:
#   - Homebrew (macOS) or apt/scoop (Linux/Windows)
#   - OpenSSL (usually pre-installed)
#
# Usage:
#   chmod +x scripts/setup-dev-https.sh
#   ./scripts/setup-dev-https.sh
#
# After running, start the backend with:
#   cd backend && mvn spring-boot:run -Dspring-boot.run.profiles=devhttps
#
# Then open: https://localhost:8443
# =============================================================================

set -euo pipefail

SCRIPT_DIR="$(cd "$(dirname "${BASH_SOURCE[0]}")" && pwd)"
PROJECT_DIR="$(cd "$SCRIPT_DIR/.." && pwd)"
CERTS_DIR="$PROJECT_DIR/backend/certs"

echo "🔐 Vybe — Developer HTTPS Setup"
echo "================================"
echo ""

# ── Step 1: Check / Install mkcert ──────────────────────────────────────────

if ! command -v mkcert &>/dev/null; then
    echo "📦 mkcert not found. Installing..."

    if [[ "$OSTYPE" == "darwin"* ]]; then
        echo "   Detected macOS → installing via Homebrew..."
        brew install mkcert
        brew install nss  # For Firefox support (optional)
    elif command -v apt &>/dev/null; then
        echo "   Detected Linux (apt) → installing via apt..."
        sudo apt update && sudo apt install -y libnss3-tools
        # Download mkcert binary
        LATEST=$(curl -s https://api.github.com/repos/FiloSottile/mkcert/releases/latest | grep tag_name | cut -d'"' -f4)
        curl -L "https://github.com/FiloSottile/mkcert/releases/download/$LATEST/mkcert-$LATEST-linux-amd64" -o /tmp/mkcert
        chmod +x /tmp/mkcert
        sudo mv /tmp/mkcert /usr/local/bin/mkcert
    else
        echo "❌ Unsupported OS. Please install mkcert manually:"
        echo "   https://github.com/FiloSottile/mkcert#installation"
        exit 1
    fi
    echo "✅ mkcert installed!"
else
    echo "✅ mkcert already installed ($(which mkcert))"
fi

# ── Step 2: Create local CA ──────────────────────────────────────────────────

echo ""
echo "🔑 Installing local CA..."
mkcert -install
echo "✅ Local CA installed and trusted!"

# ── Step 3: Generate certificates for localhost ──────────────────────────────

echo ""
echo "📜 Generating certificates for localhost, 127.0.0.1, ::1..."

mkdir -p "$CERTS_DIR"

# Clean up old certs
rm -f "$CERTS_DIR"/localhost*.pem

# Generate certificate (valid for localhost + loopback IPs)
mkcert \
    -key-file "$CERTS_DIR/localhost-key.pem" \
    -cert-file "$CERTS_DIR/localhost.pem" \
    localhost 127.0.0.1 ::1

echo "✅ Certificates generated!"

# ── Step 4: Verify certificates ─────────────────────────────────────────────

echo ""
echo "🔍 Verifying certificates..."
if [[ -f "$CERTS_DIR/localhost.pem" && -f "$CERTS_DIR/localhost-key.pem" ]]; then
    echo "   📄 Certificate:  $CERTS_DIR/localhost.pem"
    echo "   🔑 Private Key:  $CERTS_DIR/localhost-key.pem"
    echo ""
    # Show certificate details
    openssl x509 -in "$CERTS_DIR/localhost.pem" -noout -subject -dates 2>/dev/null || true
    echo "✅ Certificates verified!"
else
    echo "❌ Failed to generate certificates!"
    exit 1
fi

# ── Done ─────────────────────────────────────────────────────────────────────

echo ""
echo "🎉 HTTPS setup complete!"
echo ""
echo "━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━"
echo ""
echo "   To start the backend with HTTPS:"
echo ""
echo "       cd backend"
echo "       mvn spring-boot:run \\"
echo "           -Dspring-boot.run.profiles=devhttps"
echo ""
echo "   Then open:"
echo ""
echo "       https://localhost:8443"
echo ""
echo "━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━"
echo ""
