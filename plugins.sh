#!/usr/bin/env bash
# ============================================================
#  mcdash plugin installer / updater
#  Usage:
#    sudo bash plugins.sh              # recommended Java plugins
#    sudo bash plugins.sh --bedrock    # + Geyser + Floodgate (Bedrock/mobile players)
#    sudo bash plugins.sh --list       # only show what would be installed
#  Env: MC_DIR=/opt/minecraft  MC_VERSION=26.3
# ============================================================
set -euo pipefail

MC_DIR="${MC_DIR:-/opt/minecraft}"
MC_VERSION="${MC_VERSION:-}"
INSTALL_BEDROCK=0
LIST_ONLY=0

for arg in "$@"; do
  case "$arg" in
    --bedrock) INSTALL_BEDROCK=1 ;;
    --list)    LIST_ONLY=1 ;;
    -h|--help) sed -n '2,10p' "$0"; exit 0 ;;
    *) echo "Unknown option: $arg" >&2; exit 2 ;;
  esac
done

green()  { printf '\033[1;32m[plugins]\033[0m %s\n' "$*"; }
yellow() { printf '\033[1;33m[plugins]\033[0m %s\n' "$*" >&2; }
red()    { printf '\033[1;31m[plugins]\033[0m %s\n' "$*" >&2; }

if [ "$LIST_ONLY" -eq 0 ] && [ "$(id -u)" -ne 0 ]; then
  red "root হিসেবে চালাও: sudo bash plugins.sh"; exit 1
fi
for bin in curl jq; do
  command -v "$bin" >/dev/null 2>&1 || { red "$bin ইনস্টল নেই (sudo apt install -y curl jq)"; exit 1; }
done
[ -d "$MC_DIR" ] || { red "$MC_DIR পাওয়া যায়নি"; exit 1; }

PLUGINS="$MC_DIR/plugins"
MANIFEST="$PLUGINS/.mcdash-plugins.tsv"
UA="mcdash-plugins/1.0"
MODRINTH="https://api.modrinth.com/v2"

mkdir -p "$PLUGINS"
touch "$MANIFEST"
if [ "$LIST_ONLY" -eq 0 ]; then
  sed -i 's/\r$//' "$MANIFEST" 2>/dev/null || true
fi

# Paper writes e.g. "git-Paper-277 (MC: 26.3)" into version_history.json
if [ -z "$MC_VERSION" ] && [ -f "$MC_DIR/version_history.json" ]; then
  MC_VERSION="$(jq -r '.currentVersion // empty' "$MC_DIR/version_history.json" 2>/dev/null | sed -n 's/.*MC: \([^)]*\)).*/\1/p' || true)"
fi
green "Minecraft version: ${MC_VERSION:-অজানা (game-filter ছাড়া সর্বশেষ paper বিল্ড নেওয়া হবে)}"

# (slug, display name)
MODRINTH_PLUGINS=(
  "essentialsx|EssentialsX"
  "luckperms|LuckPerms"
  "coreprotect|CoreProtect"
  "chunky|Chunky (world pre-generator)"
  "viaversion|ViaVersion"
  "viabackwards|ViaBackwards"
)

manifest_get() { awk -F'\t' -v s="$1" '$1==s {print $2}' "$MANIFEST" | head -1; }
manifest_set() {
  { awk -F'\t' -v s="$1" '$1!=s' "$MANIFEST" || true; printf '%s\t%s\n' "$1" "$2"; } > "$MANIFEST.tmp"
  mv "$MANIFEST.tmp" "$MANIFEST"
}

# Pick the best version: exact MC version first, else newest release for Paper
mr_pick() {
  local slug="$1" exact="$2"
  local json ver url fname
  if [ -n "$exact" ]; then
    json="$(curl -fsSL -A "$UA" -m 25 "${MODRINTH}/project/${slug}/version?loaders=%5B%22paper%22%5D&game_versions=%5B%22${exact}%22%5D" 2>/dev/null || true)"
    ver="$(printf '%s' "$json" | jq -r '([.[] | select(.version_type=="release")][0] // .[0] // empty) | .version_number // empty' 2>/dev/null || true)"
  fi
  if [ -z "${ver:-}" ]; then
    json="$(curl -fsSL -A "$UA" -m 25 "${MODRINTH}/project/${slug}/version?loaders=%5B%22paper%22%5D" 2>/dev/null || true)"
    ver="$(printf '%s' "$json" | jq -r '([.[] | select(.version_type=="release")][0] // .[0] // empty) | .version_number // empty' 2>/dev/null || true)"
    [ -n "${ver:-}" ] && [ -n "$exact" ] && yellow "  ($slug: $exact-এর জন্য নির্দিষ্ট ট্যাগ নেই — সর্বশেষ paper বিল্ড)"
  fi
  if [ -z "${ver:-}" ]; then return 1; fi
  url="$(printf '%s' "$json" | jq -r --arg v "$ver" '[.[] | select(.version_number==$v)][0].files | ((map(select(.primary==true))[0]) // .[0]) | .url // empty')"
  fname="$(printf '%s' "$json" | jq -r --arg v "$ver" '[.[] | select(.version_number==$v)][0].files | ((map(select(.primary==true))[0]) // .[0]) | .filename // empty')"
  [ -n "$url" ] && [ -n "$fname" ] || return 1
  printf '%s\t%s\t%s\n' "$ver" "$fname" "$url"
}

install_one() {   # slug display_name version filename url
  local slug="$1" label="$2" ver="$3" fname="$4" url="$5"
  local old part
  old="$(manifest_get "$slug")"
  if [ -f "$PLUGINS/$fname" ]; then
    echo "  • $label $ver — আগে থেকেই আছে"
  elif [ "$LIST_ONLY" -eq 1 ]; then
    echo "  • $label $ver → $fname  (ইনস্টল হবে)"
    return 0
  else
    part="$PLUGINS/.${fname}.part"
    if curl -fsSL -A "$UA" -m 120 -o "$part" "$url"; then
      mv "$part" "$PLUGINS/$fname"
      echo "  ✅ $label $ver → $fname"
    else
      rm -f "$part"
      yellow "  ⚠ $label ডাউনলোড ব্যর্থ — স্কিপ"
      return 0
    fi
  fi
  if [ "$LIST_ONLY" -eq 0 ]; then
    if [ -n "$old" ] && [ "$old" != "$fname" ] && [ -f "$PLUGINS/$old" ]; then
      rm -f "$PLUGINS/$old"
      echo "     পুরোনো ভার্সন মুছে ফেলা হয়েছে: $old"
    fi
    manifest_set "$slug" "$fname"
  fi
}

green "Modrinth প্লাগিন:"
for entry in "${MODRINTH_PLUGINS[@]}"; do
  slug="${entry%%|*}"; label="${entry#*|}"
  picked="$(mr_pick "$slug" "$MC_VERSION" || true)"
  if [ -z "$picked" ]; then
    yellow "  ⚠ $label — compatible build পাওয়া যায়নি, স্কিপ"
    continue
  fi
  IFS=$'\t' read -r pver pfname purl <<< "$picked"
  install_one "$slug" "$label" "$pver" "$pfname" "$purl"
done

# ---------- Bedrock (Geyser + Floodgate) ----------
if [ "$INSTALL_BEDROCK" -eq 1 ]; then
  green "Bedrock সাপোর্ট (Geyser + Floodgate):"
  for pair in "geyser|Geyser-Spigot.jar|Geyser" "floodgate|floodgate-spigot.jar|Floodgate"; do
    IFS='|' read -r slug fname label <<< "$pair"
    url="https://download.geysermc.org/v2/projects/${slug}/versions/latest/builds/latest/downloads/spigot"
    install_one "$slug" "$label (latest)" "latest" "$fname" "$url"
  done

  # First run may not have generated Geyser's config yet — patch it if present
  GCONF="$PLUGINS/Geyser-Spigot/config.yml"
  if [ "$LIST_ONLY" -eq 0 ] && [ -f "$GCONF" ] && [ -f "$PLUGINS/floodgate-spigot.jar" ]; then
    if grep -qE '^[[:space:]]*auth-type:' "$GCONF"; then
      sed -i -E 's/^([[:space:]]*)auth-type:.*/\1auth-type: floodgate/' "$GCONF"
      echo "  ✅ Geyser config: auth-type → floodgate"
    fi
  elif [ "$LIST_ONLY" -eq 0 ]; then
    yellow "  ⚠ Geyser-এর config.yml প্রথমবার সার্ভার চালুর পর তৈরি হবে —"
    yellow "    সার্ভার একবার চালু করে বন্ধ করো, তারপর:  sudo bash tune.sh  (auth-type floodgate সেট করবে)"
  fi
fi

if [ "$LIST_ONLY" -eq 0 ]; then
  chown -R "$(stat -c '%U' "$MC_DIR")":"$(stat -c '%G' "$MC_DIR")" "$PLUGINS" 2>/dev/null || true
  green "সম্পন্ন। প্রয়োগ করতে সার্ভার রিস্টার্ট করো:  sudo systemctl restart minecraft"
fi
