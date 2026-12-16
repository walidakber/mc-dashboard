#!/usr/bin/env bash
# ============================================================
#  mcdash installer — Oracle Cloud (Ubuntu 22.04/24.04, ARM/x64)
#  Paper server + dashboard + daily auto stop/start schedule
#
#  Usage:   sudo bash install.sh
#  Options: MC_VERSION=26.3 RAM_MB=8192 MAX_PLAYERS=50 DASH_PORT=8080 sudo -E bash install.sh
# ============================================================
set -euo pipefail

MC_DIR="${MC_DIR:-/opt/minecraft}"
DASH_DIR="${DASH_DIR:-/opt/mcdash}"
MC_USER="${MC_USER:-minecraft}"
JAVA_DIR="${JAVA_DIR:-/opt/java}"
RAM_MB="${RAM_MB:-8192}"
MAX_PLAYERS="${MAX_PLAYERS:-50}"
DASH_PORT="${DASH_PORT:-8080}"
SERVER_NAME="${SERVER_NAME:-BD Survival}"
MOTD="${MOTD:-&aBD Survival &7| &f50 Players &7| &bPaper}"
PAPER_API="https://fill.papermc.io/v3"

SRC_DIR="$(cd "$(dirname "$0")" && pwd)"

green() { printf '\033[1;32m[mcdash]\033[0m %s\n' "$*"; }
red()   { printf '\033[1;31m[error]\033[0m %s\n' "$*" >&2; }

[ "$(id -u)" -eq 0 ] || { red "root হিসেবে চালাও:  sudo bash install.sh"; exit 1; }

# Local copies of the CRLF-sensitive scripts may come from Windows — normalise.
for f in "$SRC_DIR/install.sh" "$SRC_DIR/start.sh" "$SRC_DIR/systemd/minecraft.service" "$SRC_DIR/systemd/mcdash.service" "$SRC_DIR/server.js"; do
  [ -f "$f" ] && sed -i 's/\r$//' "$f" 2>/dev/null || true
done

# ---------- 1. base packages ----------
green "Installing base packages…"
export DEBIAN_FRONTEND=noninteractive
apt-get update -y >/dev/null
apt-get install -y curl jq ca-certificates tar >/dev/null

# ---------- 2. Node.js (>=18) ----------
node_major() { node -p 'process.versions.node.split(".")[0]' 2>/dev/null || echo 0; }
if ! command -v node >/dev/null 2>&1 || [ "$(node_major)" -lt 18 ]; then
  green "Installing Node.js…"
  apt-get install -y nodejs >/dev/null 2>&1 || true
  if ! command -v node >/dev/null 2>&1 || [ "$(node_major)" -lt 18 ]; then
    curl -fsSL https://deb.nodesource.com/setup_20.x | bash - >/dev/null
    apt-get install -y nodejs >/dev/null
  fi
fi
green "Node.js $(node -v) ready"

# ---------- 3. Java 25 (Temurin, arch-aware) ----------
java_major() {
  command -v java >/dev/null 2>&1 || { echo 0; return; }
  java -version 2>&1 | awk -F'"' '/version/ {print $2}' | awk -F. '{print ($1=="1")?$2:$1}'
}
if [ "$(java_major)" -ge 25 ] 2>/dev/null; then
  green "Java $(java_major) already installed"
else
  green "Installing Temurin 25 JRE…"
  case "$(uname -m)" in
    aarch64|arm64) JARCH=aarch64 ;;
    *)             JARCH=x64 ;;
  esac
  mkdir -p "$JAVA_DIR"
  curl -fsSL "https://api.adoptium.net/v3/binary/latest/25/ga/linux/${JARCH}/jre/hotspot/normal/eclipse" -o /tmp/jre.tar.gz
  tar -xzf /tmp/jre.tar.gz -C "$JAVA_DIR" --strip-components=1
  ln -sf "$JAVA_DIR/bin/java" /usr/local/bin/java
  rm -f /tmp/jre.tar.gz
  green "Java $(java_major) installed → /usr/local/bin/java"
fi

# ---------- 4. Paper server user + files ----------
id -u "$MC_USER" >/dev/null 2>&1 || useradd -r -m -d "$MC_DIR" -s /usr/sbin/nologin "$MC_USER"
mkdir -p "$MC_DIR/plugins"

if [ ! -f "$MC_DIR/paper.jar" ] || [ -n "${MC_VERSION:-}" ] || [ "${FORCE_PAPER:-0}" = "1" ]; then
  green "Resolving latest stable Paper build…"
  PAPER_URL=""
  if [ -n "${MC_VERSION:-}" ]; then
    CANDIDATES=("$MC_VERSION")
  else
    mapfile -t CANDIDATES < <(curl -fsSL "$PAPER_API/projects/paper" | jq -r '.versions | keys_unsorted[]')
  fi
  for v in "${CANDIDATES[@]}"; do
    url=$(curl -fsSL "$PAPER_API/projects/paper/versions/$v/builds" \
      | jq -r '[.[] | select(.channel=="STABLE")][0].downloads["server:default"].url // empty' || true)
    if [ -n "$url" ]; then MC_VERSION="$v"; PAPER_URL="$url"; break; fi
  done
  [ -n "$PAPER_URL" ] || { red "Paper build খুঁজে পাওয়া যায়নি"; exit 1; }
  green "Downloading Paper $MC_VERSION…"
  curl -fsSL "$PAPER_URL" -o "$MC_DIR/paper.jar"
fi

# EULA
[ -f "$MC_DIR/eula.txt" ] || echo "eula=true" > "$MC_DIR/eula.txt"

# RCON password (reuse if already configured)
if [ -f "$MC_DIR/server.properties" ] && grep -q '^rcon.password=' "$MC_DIR/server.properties"; then
  RCON_PASS="$(grep '^rcon.password=' "$MC_DIR/server.properties" | head -1 | cut -d= -f2-)"
else
  RCON_PASS="$(head -c 24 /dev/urandom | base64 | tr -dc 'A-Za-z0-9' | head -c 20)"
fi

# server.properties (written only if missing)
if [ ! -f "$MC_DIR/server.properties" ]; then
  cat > "$MC_DIR/server.properties" <<EOF
server-port=25565
motd=${MOTD}
max-players=${MAX_PLAYERS}
view-distance=8
simulation-distance=6
online-mode=true
enable-rcon=true
rcon.port=25575
rcon.password=${RCON_PASS}
enable-query=false
white-list=false
spawn-protection=16
EOF
fi

# start.sh
cp "$SRC_DIR/start.sh" "$MC_DIR/start.sh"
sed -i "s/RAM:-8192/RAM:-${RAM_MB}/" "$MC_DIR/start.sh"
sed -i 's/\r$//' "$MC_DIR/start.sh"
chmod +x "$MC_DIR/start.sh"
chown -R "$MC_USER:$MC_USER" "$MC_DIR"

# ---------- 5. systemd units ----------
green "Installing systemd services…"
cp "$SRC_DIR/systemd/minecraft.service" /etc/systemd/system/minecraft.service
cp "$SRC_DIR/systemd/mcdash.service" /etc/systemd/system/mcdash.service
sed -i 's/\r$//' /etc/systemd/system/minecraft.service /etc/systemd/system/mcdash.service
systemctl daemon-reload
systemctl enable minecraft >/dev/null 2>&1 || true

# ---------- 6. dashboard ----------
green "Installing dashboard → $DASH_DIR"
mkdir -p "$DASH_DIR/public"
cp "$SRC_DIR/server.js" "$DASH_DIR/server.js"
cp "$SRC_DIR/package.json" "$DASH_DIR/package.json"
cp "$SRC_DIR/public/"* "$DASH_DIR/public/"
sed -i 's/\r$//' "$DASH_DIR/server.js" "$DASH_DIR/public/"* 2>/dev/null || true
[ -f "$DASH_DIR/config.json" ] || cp "$SRC_DIR/config.json" "$DASH_DIR/config.json"

PUBIP="$(curl -fsSL -m 10 https://api.ipify.org 2>/dev/null || echo 'YOUR-SERVER-IP')"

jq --arg name "$SERVER_NAME" \
   --arg addr "${PUBIP}:25565" \
   --arg rp "$RCON_PASS" \
   --argjson port "$DASH_PORT" \
   --argjson maxp "$MAX_PLAYERS" \
   '.serverName=$name | .serverAddress=$addr | .rcon.password=$rp
    | .dashboard.port=$port | .maxPlayers=$maxp | del(.dashboard.authToken)' \
   "$DASH_DIR/config.json" > "$DASH_DIR/config.json.tmp" && mv "$DASH_DIR/config.json.tmp" "$DASH_DIR/config.json"

systemctl enable mcdash >/dev/null 2>&1 || true
systemctl restart mcdash

# ---------- 7. firewall ----------
if command -v ufw >/dev/null 2>&1; then
  ufw allow 25565/tcp >/dev/null 2>&1 || true
  ufw allow "${DASH_PORT}/tcp" >/dev/null 2>&1 || true
fi
if command -v iptables >/dev/null 2>&1; then
  for p in 25565 "$DASH_PORT"; do
    iptables -C INPUT -p tcp --dport "$p" -j ACCEPT 2>/dev/null || iptables -I INPUT -p tcp --dport "$p" -j ACCEPT 2>/dev/null || true
  done
  command -v netfilter-persistent >/dev/null 2>&1 && netfilter-persistent save >/dev/null 2>&1 || true
fi

# ---------- 8. start Minecraft (first boot takes a while) ----------
systemctl restart minecraft
sleep 2

cat <<EOF

====================================================================
  ✅ সেটআপ সম্পন্ন!
====================================================================
  Minecraft :  ${PUBIP}:25565   (Java Edition)
  Dashboard :  http://${PUBIP}:${DASH_PORT}   (লগইন নেই — সরাসরি খুলবে)

  Paper     :  ${MC_VERSION:-installed}   (RAM ${RAM_MB} MB, ${MAX_PLAYERS} players)
  RCON      :  127.0.0.1:25575 (password server.properties-এ আছে)

  ⚠️  Oracle Console → VCN → Security List → Ingress Rules:
       • TCP 25565  (0.0.0.0/0)
       • TCP ${DASH_PORT}   (0.0.0.0/0)  ← ড্যাশবোর্ডে লগইন নেই, তাই চাইলে
                                          শুধু নিজের IP-তে সীমাবদ্ধ রাখো

  দরকারি কমান্ড:
       systemctl status minecraft
       journalctl -u minecraft -f
       systemctl status mcdash
       journalctl -u mcdash -f
====================================================================
EOF
