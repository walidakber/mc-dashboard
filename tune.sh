#!/usr/bin/env bash
# ============================================================
#  mcdash tuning for ~50 players
#  Safely edits ONLY keys that already exist in Paper's config files.
#  Run after the server has booted at least once:
#      sudo bash tune.sh
#  Then:  sudo systemctl restart minecraft
# ============================================================
set -euo pipefail

MC_DIR="${MC_DIR:-/opt/minecraft}"
changed=0

green()  { printf '\033[1;32m[tune]\033[0m %s\n' "$*"; }
yellow() { printf '\033[1;33m[tune]\033[0m %s\n' "$*"; }

[ "$(id -u)" -eq 0 ] || { yellow "root হিসেবে চালাও: sudo bash tune.sh"; exit 1; }
[ -d "$MC_DIR" ] || { yellow "$MC_DIR পাওয়া যায়নি"; exit 1; }

# key=value in .properties
set_prop() {
  local file="$1" key="$2" val="$3"
  [ -f "$file" ] || return 0
  if grep -qE "^[[:space:]]*${key}[[:space:]]*=" "$file"; then
    if ! grep -qE "^${key}=${val}$" "$file"; then
      sed -i -E "s|^[[:space:]]*${key}[[:space:]]*=.*|${key}=${val}|" "$file"
      changed=$((changed + 1))
    fi
  else
    echo "$key=$val" >> "$file"
    changed=$((changed + 1))
  fi
}

# key: value in YAML (only the first occurrence, preserves indentation)
set_yml() {
  local file="$1" key="$2" val="$3"
  [ -f "$file" ] || return 0
  if grep -qE "^[[:space:]]+${key}:" "$file"; then
    if ! grep -qE "^[[:space:]]+${key}:[[:space:]]*${val}[[:space:]]*$" "$file"; then
      sed -i -E "0,/^([[:space:]]+)${key}:.*/s//\1${key}: ${val}/" "$file"
      changed=$((changed + 1))
    fi
  else
    echo "  (স্কিপ: '$key' $(basename "$file")-এ নেই)"
  fi
}

# ---------- server.properties ----------
SP="$MC_DIR/server.properties"
if [ -f "$SP" ]; then
  green "server.properties টিউন করছি…"
  set_prop "$SP" view-distance 8
  set_prop "$SP" simulation-distance 6
  set_prop "$SP" max-players 50
  set_prop "$SP" network-compression-threshold 256
  set_prop "$SP" pause-when-empty-seconds 60
  set_prop "$SP" sync-chunk-writes false
  set_prop "$SP" use-native-transport true
else
  yellow "server.properties পাওয়া যায়নি — সার্ভার একবার চালু করে আবার চেষ্টা করো"
fi

# ---------- spigot.yml ----------
SG="$MC_DIR/spigot.yml"
if [ -f "$SG" ]; then
  green "spigot.yml টিউন করছি…"
  set_yml "$SG" max-entity-collisions 2
  set_yml "$SG" mob-spawn-range 6
  set_yml "$SG" item-despawn-rate 6000
  set_yml "$SG" arrow-despawn-rate 1200
fi

# ---------- paper-world-defaults.yml ----------
PW="$MC_DIR/config/paper-world-defaults.yml"
if [ -f "$PW" ]; then
  green "paper-world-defaults.yml টিউন করছি…"
  set_yml "$PW" optimize-explosions true
  set_yml "$PW" max-joins-per-tick 8
  set_yml "$PW" delay-chunk-unloads-by 10s
fi

# ---------- Geyser + Floodgate (Bedrock) ----------
GC="$MC_DIR/plugins/Geyser-Spigot/config.yml"
if [ -f "$GC" ] && [ -f "$MC_DIR/plugins/floodgate-spigot.jar" ]; then
  if grep -qE '^[[:space:]]*auth-type:' "$GC"; then
    if ! grep -qE '^[[:space:]]*auth-type:[[:space:]]*floodgate' "$GC"; then
      sed -i -E 's/^([[:space:]]*)auth-type:.*/\1auth-type: floodgate/' "$GC"
      changed=$((changed + 1))
      green "Geyser auth-type → floodgate"
    fi
  fi
fi

if [ -d "$MC_DIR/plugins" ]; then
  chown -R "$(stat -c '%U' "$MC_DIR")":"$(stat -c '%G' "$MC_DIR")" "$MC_DIR" 2>/dev/null || true
fi

if [ "$changed" -eq 0 ]; then
  green "সবকিছু আগে থেকেই অপটিমাইজড — কোনো পরিবর্তন লাগেনি ✅"
else
  green "$changed টি সেটিং আপডেট হয়েছে ✅  এখন রিস্টার্ট করো:  sudo systemctl restart minecraft"
fi
