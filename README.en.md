# 🎮 mcdash — Minecraft Server Dashboard

A complete, **free** package for hosting a Paper Minecraft server for ~50 players on **Oracle Cloud Always Free** (Singapore region, best ping from Bangladesh), with a gorgeous web dashboard, power controls, a daily auto stop/start schedule, automatic backups, and helper scripts.

![Dashboard preview](preview.jpg)

**🇧🇩 বাংলা ডকুমেন্টেশন → [README.md](README.md)** · The web UI is in Bengali; this file documents everything in English for developers.

---

## ✨ Features

| Feature | Details |
|---|---|
| 🟢 Live status | Online/offline, latency, version, MOTD, player list (Minecraft Server List Ping) |
| ⚡ Power controls | Start / Stop / Restart with graceful RCON `stop` (systemd fallback) |
| 📊 System monitor | CPU %, RAM, Minecraft JVM RSS, disk usage, uptime |
| ⏰ Auto schedule | Default **stop 03:00 → start 07:00 Asia/Dhaka**; the VM itself never stops |
| 💾 Auto backups | Daily `tar.gz` of worlds/plugins/config at **03:15**, retention (default keep 7), "Backup now" button, editable time/retention, delete from UI |
| 🧩 Plugin installer | `plugins.sh` — EssentialsX, LuckPerms, CoreProtect, Chunky, ViaVersion, ViaBackwards from Modrinth; `--bedrock` adds Geyser + Floodgate |
| ⚙️ 50-player tuning | `tune.sh` — view/simulation distance, entity/explosion limits, chunk unload delay |
| 🔓 No login | Dashboard opens directly — no token, password, or session (explicit design choice) |
| 📝 Activity feed | Timestamped log of every action |
| 🪶 Zero dependencies | Node.js ≥ 18 built-ins only — no `npm install` needed |

---

## 🏗️ Architecture

```
Browser ──HTTP :8080──► server.js (Node, zero deps)
                          ├─ GET  /api/status         → systemctl + MC ping + disk + schedule + backup
                          ├─ POST /api/power          → RCON "stop" → systemctl start/stop/restart
                          ├─ POST /api/schedule       → saves config.json
                          ├─ POST /api/backup(*)      → tar.gz backup engine (RCON save-off/save-on)
                          ├─ GET  /api/logs           → tails logs/latest.log
                          └─ static files from public/
Paper server ──systemd "minecraft.service"──► /opt/minecraft/start.sh (Java 25 + Aikar flags)
mcdash       ──systemd "mcdash.service"────► /opt/mcdash/server.js (runs as root, port 8080)
RCON 127.0.0.1:25575  (password auto-generated into server.properties + config.json)
```

- `systemd/minecraft.service` runs Paper as the `minecraft` user in `/opt/minecraft`; `SuccessExitStatus=0 1` and `Restart=on-failure` keep it tidy.
- `systemd/mcdash.service` runs the dashboard as root (`Restart=always`), so it can call `systemctl`, read the world files for backups, and write to `/opt/minecraft-backups`.
- The dashboard's scheduler and backup engine run inside `server.js` (30 s tick), so no extra cron/daemon is required. State survives restarts via `config.json` and `.backup-state.json`.

---

## 📁 Repository layout

```
mc-dashboard/
├── server.js              # Backend: HTTP API, scheduler, backup engine, RCON, MC ping
├── config.json            # All settings (installer rewrites host-specific fields)
├── package.json           # "type": "commonjs", no dependencies
├── start.sh               # Paper launcher (Aikar's flags, 8GB heap, Java 25)
├── install.sh             # One-command installer (Ubuntu 22.04/24.04, ARM/x64)
├── deploy.ps1 / deploy.cmd # Windows: upload + run install.sh on the VPS in one command
├── plugins.sh             # Plugin installer/updater (Modrinth + GeyserMC)
├── tune.sh                # 50-player config tuning (non-destructive)
├── public/
│   ├── index.html         # Bengali dashboard markup
│   ├── style.css          # Styling (responsive, dark)
│   └── app.js             # Polling, rendering, handlers (no framework)
├── systemd/
│   ├── minecraft.service
│   └── mcdash.service
├── preview.jpg
├── README.md              # Bengali user guide
└── README.en.md           # This file
```

Runtime data (not in the repo):

- `/opt/minecraft/` — Paper jar, worlds, plugins, configs, logs
- `/opt/minecraft-backups/` — backups + `.backup-state.json` (default, configurable via `BACKUP_DIR`)
- `/opt/mcdash/` — deployed dashboard (`server.js`, `public/`, `config.json`)

---

## 🚀 Install (Oracle Ubuntu VPS)

1. Create an **Always Free** Oracle Cloud account and launch an **Ampere A1 (ARM, 4 OCPU / 24 GB)** or **AMD (1 GB+)** instance with **Ubuntu 22.04/24.04** in **Singapore** (best latency for Bangladesh).
2. Upload this folder: `scp -r mc-dashboard ubuntu@<IP>:~/`
3. SSH in and run:

```bash
cd mc-dashboard
sudo bash install.sh
```

What `install.sh` does:

1. Installs base packages (`curl`, `jq`, `ca-certificates`, `tar`) and Node.js ≥ 18 (NodeSource 20.x fallback).
2. Installs **Temurin Java 25 JRE** (architecture-aware: aarch64 / x64) into `/opt/java`.
3. Resolves the latest **STABLE Paper** build via the Paper Fill v3 API (`fill.papermc.io/v3`) and downloads it to `/opt/minecraft/paper.jar`.
4. Creates the `minecraft` user, backup folder `/opt/minecraft-backups` (mode 700), `eula.txt`, and `server.properties` (RCON enabled, 50 players).
5. Installs `start.sh` and both systemd units; deploys the dashboard to `/opt/mcdash` and writes `serverAddress`, RCON password, `mcDir`, `backup.dir`, port and `maxPlayers` into `config.json` via `jq`.
6. Starts Paper once, waits for it to generate configs (`spigot.yml`, `config/paper-world-defaults.yml`), stops it, installs plugins (`plugins.sh`), applies tuning (`tune.sh`), and starts it again.
7. Opens TCP `25565` and `DASH_PORT` in ufw/iptables (plus UDP `19132` if Bedrock is enabled).
8. Prints a summary with the dashboard URL, plugin list, backup directory, and the Oracle ingress rules you still need to add.

### One-command deploy from Windows

Once the instance is running, open PowerShell/cmd in the `mc-dashboard` folder:

```powershell
.\deploy.cmd -ServerIp <VPS-IP>                # standard install
.\deploy.cmd -ServerIp <VPS-IP> -Bedrock       # + Geyser/Floodgate (mobile players)
.\deploy.cmd -ServerIp <VPS-IP> -NoPlugins     # Paper + dashboard only
```

- `deploy.cmd` just runs `deploy.ps1` with `-ExecutionPolicy Bypass`. It checks SSH, uploads the folder with `scp` (replacing `~/mc-dashboard`), then runs `sudo env ... bash install.sh` remotely.
- Default private key: `%USERPROFILE%\.ssh\oracle_mc` (override with `-KeyPath`); default user `ubuntu`.
- Extra parameters: `-RamMb 8192 -MaxPlayers 50 -DashPort 8080 -ServerName "BD Survival"`.
- Requires the Windows OpenSSH client (`ssh`/`scp`). The `/etc/os-release` check in the script's first step shows the remote OS.

### Oracle Cloud ingress rules (manual, one time)

**Networking → VCN → Security List → Add Ingress Rule:**

| Port | Protocol | Source | Purpose |
|---|---|---|---|
| `25565` | TCP | `0.0.0.0/0` | Minecraft Java |
| `8080` | TCP | `0.0.0.0/0` or **your IP only** | Dashboard (no auth — restrict if you care) |
| `19132` | UDP | `0.0.0.0/0` | Only if Bedrock is enabled (`ENABLE_BEDROCK=1`) |

> Forgetting these rules is the #1 reason for "ping timeout" and an unreachable dashboard.

### Installer environment variables

```bash
# Minimal: Paper + dashboard only (no plugins)
INSTALL_PLUGINS=0 sudo -E bash install.sh

# With mobile/Bedrock support (Geyser + Floodgate)
ENABLE_BEDROCK=1 sudo -E bash install.sh

# Everything
MC_VERSION=26.3 RAM_MB=8192 MAX_PLAYERS=50 DASH_PORT=8080 BACKUP_DIR=/opt/minecraft-backups \
  SERVER_NAME="BD Survival" INSTALL_PLUGINS=1 ENABLE_BEDROCK=0 sudo -E bash install.sh
```

| Variable | Default | Purpose |
|---|---|---|
| `MC_VERSION` | latest stable | Paper Minecraft version (e.g. `26.3`) |
| `RAM_MB` | `8192` | JVM heap for Minecraft |
| `MAX_PLAYERS` | `50` | `max-players` in `server.properties` |
| `DASH_PORT` | `8080` | Dashboard HTTP port |
| `BACKUP_DIR` | `/opt/minecraft-backups` | Where backups are stored |
| `INSTALL_PLUGINS` | `1` | Set `0` to skip `plugins.sh` |
| `ENABLE_BEDROCK` | `0` | Set `1` for Geyser + Floodgate (+ UDP 19132) |
| `SERVER_NAME` / `MOTD` | `BD Survival` | Dashboard title / server MOTD |
| `FORCE_PAPER` | `0` | Set `1` to re-download Paper even if `paper.jar` exists |

---

## 🖥️ Dashboard

Open `http://<VPS-IP>:8080` — it loads directly, **there is no authentication**.

- **Power buttons** — start/stop/restart; the API answers `202` immediately and performs the action in the background. Stop sends RCON `stop` first and falls back to `systemctl stop` after 30 s.
- **Schedule card** — toggle, edit stop/start times (`HH:MM`), save on change; shows countdowns.
  - Default: stop 03:00 → start 07:00, timezone `Asia/Dhaka`.
  - If someone manually starts the server during the stop window, the scheduler skips it for 15 minutes.
  - If the machine or dashboard reboots during the off-window, the server is kept stopped. Only the Minecraft service stops — the VM stays on, so the IP and data are preserved.
- **Backup card** — "Backup now" button, auto-backup toggle, daily time, retention select (3/5/7/14/30), list of recent backups with size/date and delete (✕) buttons, next-run countdown.
- **Activity feed** — recent actions with Bengali labels (all backend log lines are in Bengali too).

### Security note

Because there is **no login by design**, anyone who knows the URL can stop/start the server, change schedules, create backups, or delete backups. Mitigations:

- Restrict TCP `8080` in the Oracle Security List to your own IP (and/or teammates' IPs).
- Or front it with a private network / VPN / SSH tunnel (`ssh -L 8080:127.0.0.1:8080 ubuntu@IP`).
- The dashboard itself never exposes shell execution: paths, time formats and backup names are validated (e.g. `../server.js` is rejected with HTTP 400).

---

## 🔌 HTTP API

Base URL: `http://<host>:8080`. All request/response bodies are JSON. No auth headers.

| Method & path | Body | Response | Notes |
|---|---|---|---|
| `GET /api/status` | — | `{ name, address, online, latency, version, motd, players, serviceActive, system, schedule, backup, activity, now }` | Polled by the UI every few seconds |
| `POST /api/power` | `{ "action": "start" \| "stop" \| "restart" }` | `202 { ok: true, accepted }` | `400` on invalid action |
| `POST /api/schedule` | `{ "enabled"?: bool, "stopAt"?: "HH:MM", "startAt"?: "HH:MM" }` | `{ ok: true, schedule }` | `400` on invalid time |
| `POST /api/backup` | `{ "action": "now" }` | `202 { ok: true, accepted: "backup" }` | `409` if a backup is already running |
| `POST /api/backup/config` | `{ "enabled"?: bool, "at"?: "HH:MM", "keep"?: 1..60 }` | `{ ok: true, backup }` | `400` on invalid values |
| `POST /api/backup/delete` | `{ "name": "backup-YYYYMMDDHHMMSS.tar.gz" }` | `{ ok: true }` | `400` invalid name, `404` missing |
| `GET /api/logs?lines=60` | — | `{ lines: [...] }` | Tail of `logPath` (1–300 lines) |

`/api/status` → `backup` object:

```json
{
  "enabled": true, "at": "03:15", "keep": 7, "dir": "/opt/minecraft-backups",
  "timezone": "Asia/Dhaka", "running": false, "nextIn": 420,
  "lastResult": { "ok": true, "file": "backup-20261216031500.tar.gz", "size": 52428800, "at": 1765844100000, "secs": 42 },
  "backups": [{ "name": "backup-20261216031500.tar.gz", "size": 52428800, "mtime": 1765844100000 }]
}
```

---

## 💾 Backups

### How it works

- **Scheduled**: daily at `backup.at` (default `03:15` local timezone `Asia/Dhaka`) — right after the default nightly stop, so it does not compete with players. A 10-minute catch-up window applies after a reboot; failed runs retry at most every 2 minutes.
- **Manual**: dashboard "Backup now" button, API, or CLI:
  ```bash
  sudo node /opt/mcdash/server.js --backup
  ```
- **Hot backups without lag**: if the server is running and RCON is configured, the engine sends `save-off`, then `save-all flush`, waits 3 s, runs `tar -czf`, and re-enables saving with `save-on` in a `finally` block.
- **Atomic output**: archive is written to `.backup-XXXX.tar.gz.tmp` then renamed; a crash never leaves a half-written backup in the list.
- **Locking**: `.backup.lock` in the backup dir prevents concurrent runs; stale locks older than 2 hours are reclaimed.
- **Contents**: existing items among `world`, `world_nether`, `world_the_end`, `plugins`, `config`, `server.properties`, `eula.txt`, `bukkit.yml`, `spigot.yml`, `commands.yml`, `permissions.yml`, `ops.json`, `whitelist.json`, `banned-players.json`, `banned-ips.json`, `start.sh`; plus any extra names in `config.backup.include`.
- **Retention**: keeps the newest `keep` archives (clamped 1–60, default 7); older ones are removed after a successful backup.
- **State**: `.backup-state.json` stores `{ lastDate, lastResult }` so the daily run doesn't repeat after a dashboard restart. `.backup.lock` and `.backup-state.json` are hidden files ignored by the list regex.
- **Logging**: start/success/failure appear in the activity feed and `journalctl -u mcdash`.

### Restore

```bash
sudo systemctl stop minecraft
ls -lh /opt/minecraft-backups/

cd /opt/minecraft
sudo tar -xzf /opt/minecraft-backups/backup-20261216031500.tar.gz

sudo chown -R minecraft:minecraft /opt/minecraft
sudo systemctl start minecraft
```

> Take a fresh backup first if you might want the current state back. Extracting overwrites worlds, plugins and configs that are present in the archive; files not in the archive (e.g. `paper.jar`, logs, newly installed plugins) remain untouched.

---

## 🧩 Plugins (`plugins.sh`)

Downloads plugins from the **Modrinth API** (`api.modrinth.com/v2`, `loaders=["paper"]`) using the server's MC version (detected from `version_history.json` or `MC_VERSION` env). It prefers an exact `game_versions` match, otherwise the newest release for Paper (with a warning). Download URLs are read from the version's `files[]` (primary preferred).

| Plugin | Purpose |
|---|---|
| EssentialsX | `/home`, `/tpa`, `/kit`, warps, economy |
| LuckPerms | Permissions and rank management |
| CoreProtect | Block/container logging and grief rollback |
| Chunky | World pre-generation (`/chunky radius 5000` → `/chunky start` in-game) |
| ViaVersion + ViaBackwards | Let clients on other MC versions connect |
| Geyser + Floodgate (`--bedrock`) | Bedrock Edition / mobile players via UDP 19132 |

```bash
sudo bash plugins.sh              # recommended Java plugins (install/update)
sudo bash plugins.sh --bedrock    # + Geyser + Floodgate
sudo bash plugins.sh --list       # dry run: show chosen versions/files
MC_VERSION=26.3 sudo -E bash plugins.sh
```

- Uses a manifest at `plugins/.mcdash-plugins.tsv` (`slug<TAB>filename`) so updating removes the previous jar.
- Geyser/Floodgate downloads come from `download.geysermc.org/v2/...`. Geyser's `config.yml` is generated on first server start; if both jars exist, `auth-type` is patched to `floodgate` (by `plugins.sh` if config exists, otherwise by `tune.sh` after the next boot / installer handles this automatically).
- Spark is intentionally omitted: Modrinth currently returns no Paper builds for it.
- Restart after changes: `sudo systemctl restart minecraft`.

---

## 🎛️ Tuning (`tune.sh`)

Safely edits config values **only where the key already exists** (YAML keys: first occurrence, indentation preserved; `.properties`: updated or appended). Idempotent — a second run reports "already optimized". Run after the server has booted at least once:

```bash
sudo bash tune.sh && sudo systemctl restart minecraft
```

| File | Values |
|---|---|
| `server.properties` | `view-distance=8`, `simulation-distance=6`, `max-players=50`, `network-compression-threshold=256`, `pause-when-empty-seconds=60`, `sync-chunk-writes=false`, `use-native-transport=true` |
| `spigot.yml` | `max-entity-collisions=2`, `mob-spawn-range=6`, `item-despawn-rate=6000`, `arrow-despawn-rate=1200` |
| `config/paper-world-defaults.yml` | `optimize-explosions=true`, `max-joins-per-tick=8`, `delay-chunk-unloads-by=10s` |
| `plugins/Geyser-Spigot/config.yml` | `auth-type: floodgate` (only if `floodgate-spigot.jar` is installed) |

`tune.sh` also `chown`s `/opt/minecraft` back to its original owner (usually `minecraft:minecraft`) because it must run as root.

---

## ⚙️ config.json reference

```json
{
  "serverName": "BD Survival",
  "serverAddress": "play.example.com:25565",
  "mcHost": "127.0.0.1",
  "mcPort": 25565,
  "maxPlayers": 50,
  "serviceName": "minecraft",
  "mcDir": "/opt/minecraft",
  "logPath": "/opt/minecraft/logs/latest.log",
  "rcon": { "host": "127.0.0.1", "port": 25575, "password": "..." },
  "schedule": {
    "enabled": true,
    "stopAt": "03:00",
    "startAt": "07:00",
    "timezone": "Asia/Dhaka",
    "autoStart": true
  },
  "backup": {
    "enabled": true,
    "at": "03:15",
    "keep": 7,
    "dir": "/opt/minecraft-backups",
    "timezone": "Asia/Dhaka",
    "include": []
  },
  "dashboard": { "port": 8080 }
}
```

- Missing keys are filled from `DEFAULTS` in `server.js` via deep merge, so older config files keep working.
- Schedule time/backup time/retention/enabled are editable from the dashboard and saved back to `/opt/mcdash/config.json`.
- Restart the dashboard after manual edits: `sudo systemctl restart mcdash`.

---

## 🛠️ Operations cheatsheet

```bash
systemctl status minecraft            # server service state
journalctl -u minecraft -f            # live Minecraft log
systemctl restart minecraft           # manual restart
systemctl status mcdash               # dashboard state
journalctl -u mcdash -f               # dashboard/backup/scheduler log
ls -lh /opt/minecraft-backups         # backups
sudo node /opt/mcdash/server.js --backup   # one-shot backup (CLI)
sudo bash plugins.sh [--bedrock] [--list]  # install/update plugins
sudo bash tune.sh                     # re-apply tuning
FORCE_PAPER=1 sudo -E bash install.sh # update Paper (keeps world/plugins)
```

---

## 🩺 Troubleshooting

| Symptom | Fix |
|---|---|
| Dashboard unreachable | Oracle Security List TCP `8080`; `systemctl status mcdash`; `journalctl -u mcdash -n 50` |
| Server stuck on "starting" | `journalctl -u minecraft -n 80`; `java -version` must be 25 |
| Ping timeout from outside | Oracle Security List TCP `25565`; `iptables -L INPUT -n`; `systemctl status minecraft` |
| RCON auth failed | RCON password in `/opt/minecraft/server.properties` must match `/opt/mcdash/config.json` → restart `mcdash` |
| Backup fails | `journalctl -u mcdash -n 40`; run `sudo node /opt/mcdash/server.js --backup`; check `df -h` and that `backup.dir` exists/is writable by root |
| No backups listed | Auto-backup toggle on? `backup.enabled` true? Check `ls -la /opt/minecraft-backups` |
| Bedrock cannot connect | UDP `19132` in Oracle Security List + `ufw status`; `plugins/Geyser-Spigot/config.yml` has `auth-type: floodgate`; jars exist |
| Plugin update | `sudo bash plugins.sh` (or `--bedrock`) then `sudo systemctl restart minecraft` |
| Paper update | `FORCE_PAPER=1 sudo -E bash install.sh` — worlds, plugins and configs are preserved |
| IP changed | Re-run the installer or edit `serverAddress` in `config.json` (a DuckDNS name is nicer) |

---

## 🧪 Local development / testing

Any OS with Node.js ≥ 18:

```bash
cd mc-dashboard
node server.js
# → http://localhost:8080   (systemctl is missing locally, so status shows offline but the UI works)

node server.js --backup
# → one-shot backup using config.backup.dir (works on Windows too; point mcDir/backup.dir at a test folder)
```

Script syntax checks: `bash -n install.sh start.sh plugins.sh tune.sh` (use Git Bash/WSL on Windows).

---

## 🎯 Notes for ~50 players on Oracle Always Free

- `start.sh` uses **Aikar's flags** with an 8 GB heap — ideal for the 24 GB Ampere A1 free tier (you can raise `RAM_MB` up to ~12 GB if you have no other services).
- Keep the free-tier ARM instance in **Singapore** for the lowest latency from Bangladesh.
- Pre-generate the world with Chunky so exploration doesn't cause chunk-generation lag spikes.
- Avoid heavy plugins (big maps, custom mobs); Paper + the included set is already well optimized.
- Never click **Terminate** in the Oracle console — stop/start only the Minecraft service; the VM and IP stay alive.
- If you need cracked/TLauncher players, `online-mode=false` in `server.properties` is possible but insecure (your call).

---

## 🤝 Contributing

Issues and pull requests are welcome. Please keep the zero-dependency, no-build-step approach (plain Node.js + vanilla JS/CSS) and keep user-facing strings in Bengali (the UI) with English docs. MIT licensed — see [LICENSE](LICENSE).
