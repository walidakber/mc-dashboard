# 🎮 mcdash — Minecraft Server Dashboard

**Oracle Cloud Always Free (Singapore)** VPS-এর জন্য বানানো সম্পূর্ণ প্যাকেজ:
Paper সার্ভার (৫০ জনের জন্য optimized) + সুন্দর ওয়েব ড্যাশবোর্ড + প্রতিদিনের অটো stop/start শিডিউল + অটো ব্যাকআপ।

![Dashboard preview](preview.jpg)

**🇬🇧 English documentation → [README.en.md](README.en.md)**

---

## ✨ কী কী আছে

| ফিচার | বিবরণ |
|---|---|
| 🟢 লাইভ স্ট্যাটাস | Online/Offline, ping, version, MOTD, প্লেয়ার লিস্ট |
| ⚡ পাওয়ার কন্ট্রোল | চালু / বন্ধ / রিস্টার্ট (RCON দিয়ে graceful stop) |
| 📊 সিস্টেম মনিটর | CPU, RAM, Minecraft-এর RAM, ডিস্ক, আপটাইম |
| ⏰ অটো শিডিউল | ডিফল্ট: **রাত ৩:০০-এ বন্ধ → সকাল ৭:০০-এ চালু** (Asia/Dhaka) |
| 💾 অটো ব্যাকআপ | প্রতিদিন **03:15**-এ world/plugins/config-এর `.tar.gz`; শেষ ৭টা রাখে; ড্যাশবোর্ড থেকে "এখনই ব্যাকআপ", সময়/সংখ্যা বদল, ডিলিট |
| 🧩 প্লাগিন ইনস্টলার | `plugins.sh` — EssentialsX, LuckPerms, CoreProtect, Chunky, ViaVersion, ViaBackwards অটো ডাউনলোড; `--bedrock` দিলে Geyser + Floodgate |
| ⚙️ ৫০ প্লেয়ার টিউনিং | `tune.sh` — view/simulation distance, entity limit, explosion/chunk অপটিমাইজেশন |
| 🔓 লগইন নেই | URL খুললেই সরাসরি ড্যাশবোর্ড — কোনো টোকেন/পাসওয়ার্ড লাগে না |
| 📝 অ্যাক্টিভিটি ফিড | কে কখন কী করল |
| 🪶 জিরো ডিপেন্ডেন্সি | শুধু Node.js 18+, কোনো npm প্যাকেজ নেই |

---

## 📁 ফাইল স্ট্রাকচার

```
mc-dashboard/
├── server.js              # ব্যাকএন্ড API + শিডিউলার + ব্যাকআপ ইঞ্জিন + RCON + MC ping
├── config.json            # সব সেটিংস (ইনস্টলার অটো-আপডেট করে)
├── package.json
├── start.sh               # Paper launcher (Aikar's flags, 8GB heap)
├── install.sh             # এক-কমান্ড ইনস্টলার
├── deploy.ps1 / deploy.cmd # Windows থেকে এক কমান্ডে VPS-এ আপলোড + ইনস্টল
├── plugins.sh             # প্লাগিন ইনস্টলার/আপডেটার (Modrinth + GeyserMC)
├── tune.sh                # ৫০ প্লেয়ারের জন্য config টিউনিং
├── public/
│   ├── index.html
│   ├── style.css
│   └── app.js
├── systemd/
│   ├── minecraft.service  # Paper সার্ভারের সার্ভিস
│   └── mcdash.service     # ড্যাশবোর্ডের সার্ভিস
├── preview.jpg
├── README.md              # বাংলা (এই ফাইল)
└── README.en.md           # English (developers)
```

> ব্যাকআপ ফাইলগুলো Minecraft ফোল্ডারের বাইরে `/opt/minecraft-backups/`-এ জমা হয় (ডিফল্ট, `BACKUP_DIR` দিয়ে বদলানো যায়)।

---

## 🚀 ইনস্টল (Oracle Ubuntu VPS-এ)

VPS-এ SSH ঢুকে এই ফোল্ডারটা আপলোড করো (যেমন `scp -r mc-dashboard ubuntu@IP:~/`), তারপর:

```bash
cd mc-dashboard
sudo bash install.sh
```

স্ক্রিপ্ট নিজেই করে:
1. Node.js (>=18), jq, curl, tar ইনস্টল
2. **Java 25 (Temurin)** — ARM/x64 অনুযায়ী সঠিক বিল্ড
3. সর্বশেষ **STABLE Paper** ডাউনলোড (এখন `26.3`)
4. `eula.txt`, `server.properties` (৫০ প্লেয়ার, RCON, view-distance 8), ব্যাকআপ ফোল্ডার তৈরি
5. প্রথমবার সার্ভার চালু → Paper-এর config ফাইল তৈরি হওয়া পর্যন্ত অপেক্ষা
6. **প্লাগিন ইনস্টল** (`plugins.sh`) → **টিউনিং** (`tune.sh`) → রিস্টার্ট
7. `minecraft` + `mcdash` systemd সার্ভিস চালু
8. ফায়ারওয়াল (ufw/iptables) পোর্ট ওপেন — Bedrock চালু থাকলে UDP 19132-ও
9. শেষে **Dashboard URL**, ব্যাকআপ ফোল্ডার ও প্লাগিনের সারসংক্ষেপ প্রিন্ট করে

> প্রথমবার ইনস্টল করতে ৪–৬ মিনিট লাগতে পারে (Java ডাউনলোড + প্রথম boot + প্লাগিন)।

### Windows থেকে এক কমান্ডে ডিপ্লয়

VPS তৈরি হয়ে গেলে পুরো ফোল্ডার ম্যানুয়ালি কপি করার দরকার নেই — `mc-dashboard` ফোল্ডারে PowerShell/cmd খুলে:

```powershell
.\deploy.cmd -ServerIp <VPS-IP>                # সাধারণ ইনস্টল
.\deploy.cmd -ServerIp <VPS-IP> -Bedrock       # মোবাইল/Bedrock (Geyser + Floodgate) সহ
.\deploy.cmd -ServerIp <VPS-IP> -NoPlugins     # প্লাগিন ছাড়া
```

- ডিফল্ট key: `%USERPROFILE%\.ssh\oracle_mc` — অন্য key হলে `-KeyPath "C:\path\to\key"` দাও
- স্ক্রিপ্ট নিজেই SSH টেস্ট করে, ফোল্ডার আপলোড করে, `sudo bash install.sh` চালায়, আর শেষে ড্যাশবোর্ড URL প্রিন্ট করে
- অন্য অপশন: `-RamMb 8192 -MaxPlayers 50 -DashPort 8080 -ServerName "BD Survival" -User ubuntu`

### ইনস্টল শেষে Oracle Console-এ ২টা কাজ

**Networking → VCN → Security List → Add Ingress Rule:**

| Port | Protocol | Source | কীসের জন্য |
|---|---|---|---|
| `25565` | TCP | `0.0.0.0/0` | Minecraft (Java) |
| `8080` | TCP | `0.0.0.0/0` (বা শুধু তোমার IP) | ড্যাশবোর্ড |
| `19132` | UDP | `0.0.0.0/0` | শুধু Bedrock চালু থাকলে (`ENABLE_BEDROCK=1`) |

> পোর্ট না খুললে ping/ping timeout দেখাবে আর ড্যাশবোর্ডও খুলবে না — এটাই সবচেয়ে কমন ভুল।

### অপশনাল env

```bash
# প্লাগিন ছাড়া শুধু Paper + ড্যাশবোর্ড
INSTALL_PLUGINS=0 sudo -E bash install.sh

# মোবাইল (Bedrock) প্লেয়ারদের জন্য Geyser + Floodgate সহ
ENABLE_BEDROCK=1 sudo -E bash install.sh

# সব অপশন একসাথে
MC_VERSION=26.3 RAM_MB=8192 MAX_PLAYERS=50 DASH_PORT=8080 BACKUP_DIR=/opt/minecraft-backups \
  SERVER_NAME="BD Survival" ENABLE_BEDROCK=0 INSTALL_PLUGINS=1 sudo -E bash install.sh
```

| env | ডিফল্ট | কাজ |
|---|---|---|
| `MC_VERSION` | সর্বশেষ stable | Paper-এর Minecraft ভার্সন |
| `RAM_MB` | `8192` | Minecraft-এর RAM (heap) |
| `MAX_PLAYERS` | `50` | সর্বোচ্চ প্লেয়ার |
| `DASH_PORT` | `8080` | ড্যাশবোর্ডের পোর্ট |
| `BACKUP_DIR` | `/opt/minecraft-backups` | ব্যাকআপ ফোল্ডার |
| `INSTALL_PLUGINS` | `1` | `0` দিলে প্লাগিন ইনস্টল হবে না |
| `ENABLE_BEDROCK` | `0` | `1` দিলে Geyser + Floodgate + UDP 19132 |
| `SERVER_NAME` / `MOTD` | `BD Survival` | ড্যাশবোর্ড নাম / সার্ভার MOTD |

---

## 🖥️ ড্যাশবোর্ড ব্যবহার

- ব্রাউজারে যাও: `http://<VPS-IP>:8080` — **সরাসরি খুলবে, কোনো লগইন নেই**
- **চালু / বন্ধ / রিস্টার্ট** বাটন → সাথে সাথে কাজ শুরু, ৫ সেকেন্ডে আপডেট
- 🔒 যেহেতু লগইন নেই, যে কেউ URL জানলে সার্ভার বন্ধ/চালু করতে পারবে। তুমি না চাইলে Oracle Security List-এ `8080` পোর্ট শুধু নিজের IP-তে সীমাবদ্ধ রাখো (অথবা VPS ফায়ারওয়ালে)
- **অটো শিডিউল** কার্ড:
  - টগল করে শিডিউল অন/অফ
  - `বন্ধ হবে` / `চালু হবে` সময় বদলালেই সেভ হয়ে যায়
  - কাউন্টডাউন দেখায় কত সময় বাকি
- **ব্যাকআপ** কার্ড:
  - 💾 **এখনই ব্যাকআপ নাও** — সাথে সাথে একটা ব্যাকআপ তৈরি হয়
  - টগল দিয়ে অটো ব্যাকআপ অন/অফ, সময় ও "রাখবে" (৩/৫/৭/১৪/৩০টা) বদলালেই সেভ
  - লিস্ট থেকে ✕ চেপে পুরোনো ব্যাকআপ মুছে ফেলা যায়

### শিডিউলের নিয়ম

- ডিফল্ট: **03:00 (বন্ধ) → 07:00 (চালু)**, টাইমজোন `Asia/Dhaka`
- মাঝরাতে শিডিউল বন্ধের সময় কেউ ম্যানুয়ালি **চালু** করলে → **১৫ মিনিট** শিডিউল স্কিপ হবে (তাড়াহুড়ো করে বন্ধ হবে না)
- ড্যাশবোর্ড/VPS রিবুট হলেও শিডিউল কাজ করে (রিস্টার্টের সময় উইন্ডো চললে সার্ভার বন্ধ থাকবে)
- শুধু Minecraft সার্ভার বন্ধ হয় — **VM কখনো বন্ধ হয় না**, তাই IP ও ডেটা ঠিক থাকে

---

## 💾 ব্যাকআপ ও রিস্টোর

### কীভাবে কাজ করে

- **অটো ব্যাকআপ:** প্রতিদিন **03:15 (Asia/Dhaka)** — সার্ভার বন্ধ হওয়ার (03:00) পরে, তাই রাতে ল্যাগ হয় না
- **ম্যানুয়াল:** ড্যাশবোর্ডের "এখনই ব্যাকআপ নাও" বাটন, বা CLI:
  ```bash
  sudo node /opt/mcdash/server.js --backup
  ```
- **সার্ভার চলাকালে ব্যাকআপ নিলেও ল্যাগ হয় না:** RCON দিয়ে `save-off` → `save-all flush` → ৩ সেকেন্ড অপেক্ষা → `tar -czf` → `save-on`
- **ফাইল:** `/opt/minecraft-backups/backup-YYYYMMDDHHMMSS.tar.gz` (টেম্প ফাইলে লেখা শেষে rename হয়, তাই অসম্পূর্ণ ব্যাকআপ থাকে না)
- **ভেতরে থাকে:** `world`, `world_nether`, `world_the_end`, `plugins`, `config`, `server.properties`, `eula.txt`, `bukkit.yml`, `spigot.yml`, `commands.yml`, `permissions.yml`, `ops.json`, `whitelist.json`, `banned-players.json`, `banned-ips.json`, `start.sh`
  - আরও কিছু যোগ করতে চাইলে `config.json`-এর `backup.include`-এ নাম দাও
- **রিটেনশন:** শেষ `keep` সংখ্যক ব্যাকআপ রাখে (ডিফল্ট ৭), পুরোনোগুলো অটো মুছে যায়
- **ডুয়াল প্রোটেকশন:** `/opt/minecraft-backups/.backup.lock` ফাইল দিয়ে দুইবার একসাথে ব্যাকআপ শুরু হওয়া আটকায়
- **লগ:** ব্যাকআপ শুরু/সফল/ব্যর্থ সব ড্যাশবোর্ডের অ্যাক্টিভিটি ফিডে ও `journalctl -u mcdash`-এ দেখা যায়

### রিস্টোর (পুরোনো অবস্থায় ফেরা)

```bash
# ১. সার্ভার বন্ধ করো
sudo systemctl stop minecraft

# ২. ব্যাকআপ লিস্ট দেখো
ls -lh /opt/minecraft-backups/

# ৩. ফাইলটা /opt/minecraft-এ এক্সট্রাক্ট করো (পুরোনো ফাইল ওভাররাইট হবে)
cd /opt/minecraft
sudo tar -xzf /opt/minecraft-backups/backup-20261216031500.tar.gz

# ৪. মালিকানা ঠিক করো ও চালু করো
sudo chown -R minecraft:minecraft /opt/minecraft
sudo systemctl start minecraft
```

> ⚠️ রিস্টোর করার আগে চাইলে বর্তমান world-এর ব্যাকআপ নিয়ে রাখো (বা ড্যাশবোর্ড থেকে "এখনই ব্যাকআপ নাও")। রিস্টোর করলে ব্যাকআপে থাকা `plugins` ও `config`-ও ওভাররাইট হবে।

---

## ⚙️ config.json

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

বদলানোর পর: `sudo systemctl restart mcdash`

> ব্যাকআপের সময়/সংখ্যা/অন-অফ ড্যাশবোর্ড থেকেই বদলানো যায় — `config.json` হাতে বদলানোর দরকার নেই (তবে `dir`, `include`, `mcDir` বদলালে রিস্টার্ট লাগবে)।

---

## 🛠️ দরকারি কমান্ড

```bash
systemctl status minecraft          # সার্ভার অবস্থা
journalctl -u minecraft -f          # লাইভ লগ
systemctl restart minecraft         # ম্যানুয়াল রিস্টার্ট
systemctl status mcdash             # ড্যাশবোর্ড অবস্থা
journalctl -u mcdash -f             # ড্যাশবোর্ড লগ
ls /opt/minecraft/plugins           # প্লাগিন ফোল্ডার
```

```bash
sudo node /opt/mcdash/server.js --backup   # এখনই একটা ব্যাকআপ (CLI)
ls -lh /opt/minecraft-backups/             # ব্যাকআপ লিস্ট
```

---

## 🧩 প্লাগিন (`plugins.sh`)

ডিফল্ট প্লাগিনগুলো **Modrinth API** থেকে অটো ডাউনলোড হয় (Paper-এর জন্য, সার্ভারের MC ভার্সনের সাথে মিলিয়ে; নির্দিষ্ট ভার্সন না পেলে সর্বশেষ release):

| প্লাগিন | কাজ |
|---|---|
| **EssentialsX** | `/home`, `/tpa`, `/kit`, warp, অর্থনীতি |
| **LuckPerms** | পারমিশন ও rank ম্যানেজমেন্ট |
| **CoreProtect** | কে কী ব্লক ভাঙল/রাখল লগ রাখে, grief রোলব্যাক |
| **Chunky** | আগে থেকে world pre-generate করে (ল্যাগ কমে) |
| **ViaVersion + ViaBackwards** | পুরোনো/নতুন MC ক্লায়েন্টের প্লেয়াররাও ঢুকতে পারে |

```bash
sudo bash plugins.sh              # রেকমেন্ডেড প্লাগিন ইনস্টল/আপডেট (পুরোনো ভার্সন অটো মুছে দেয়)
sudo bash plugins.sh --bedrock    # + Geyser + Floodgate (মোবাইল/Bedrock প্লেয়ারদের জন্য)
sudo bash plugins.sh --list       # কী ইনস্টল হবে দেখো (কিছু ডাউনলোড হয় না)
```

- ইনস্টল করা ফাইলের হিসাব `plugins/.mcdash-plugins.tsv`-এ থাকে, তাই আপডেট করলে পুরোনো জার অটো মুছে যায়
- প্লাগিন বদলানোর পর: `sudo systemctl restart minecraft`
- **Bedrock (মোবাইল) সাপোর্ট:** `ENABLE_BEDROCK=1 sudo -E bash install.sh` অথবা পরে `sudo bash plugins.sh --bedrock`
  - Geyser-এর `config.yml`-এ `auth-type: floodgate` সেট করা হয় (Bedrock প্লেয়াররা Floodgate দিয়ে জাভা অ্যাকাউন্ট ছাড়াই ঢুকতে পারে)
  - Oracle Security List + ফায়ারওয়ালে **UDP 19132** খুলতে হবে
  - Bedrock প্লেয়ারদের কানেক্ট অ্যাড্রেস: `<VPS-IP>:19132`

### ৫০ প্লেয়ারের জন্য টিউনিং (`tune.sh`)

`install.sh` চলার সময়ই একবার চলে; পরে আবার চালাতে:

```bash
sudo bash tune.sh
sudo systemctl restart minecraft
```

যা বদলায় (শুধু config ফাইলে আগে থেকে থাকা key-গুলোই, বাকি সব অক্ষত):

| ফাইল | সেটিং |
|---|---|
| `server.properties` | `view-distance=8`, `simulation-distance=6`, `max-players=50`, `network-compression-threshold=256`, `pause-when-empty-seconds=60` (ফাঁকা থাকলে সার্ভার নিজেকে pause করে CPU বাঁচায়), `sync-chunk-writes=false`, `use-native-transport=true` |
| `spigot.yml` | `max-entity-collisions=2`, `mob-spawn-range=6`, `item-despawn-rate=6000`, `arrow-despawn-rate=1200` |
| `config/paper-world-defaults.yml` | `optimize-explosions=true`, `max-joins-per-tick=8`, `delay-chunk-unloads-by=10s` |
| `plugins/Geyser-Spigot/config.yml` | Floodgate থাকলে `auth-type: floodgate` |

---

## 🎯 ৫০ প্লেয়ারের জন্য টিপস

- `start.sh`-এ **Aikar's flags + 8GB heap** আগেই সেট করা আছে (২৪GB ARM VM-এর জন্য আদর্শ)
- `tune.sh` আগেই চালানো থাকে — `view-distance=8`, `simulation-distance=6`, entity/explosion limit ৫০ জনে ল্যাগ কম রাখে
- **Chunky দিয়ে world pre-generate করো:** ইন-গেমে op হয়ে `/chunky radius 5000` তারপর `/chunky start` — প্লেয়ার ঘোরার সময় নতুন chunk জেনারেট হওয়ার ল্যাগ কমবে
- ভারী প্লাগিন (বড় map, custom mobs) কম রাখো; **Paper** নিজেই বেশ optimized
- **Bedrock প্লেয়ার** (মোবাইল) দরকার হলে `sudo bash plugins.sh --bedrock` + UDP `19132` খোলা (উপরে দেখো)
- **CoreProtect** দিয়ে grief হলে `/co rollback u:<player> t:1d` — তাই সবার জন্য op দিও না, LuckPerms দিয়ে শুধু দরকারি permission দাও
- **TLauncher/ক্র্যাকড** প্লেয়ার দরকার হলে `server.properties`-এ `online-mode=false` (নিরাপত্তার ঝুঁকি আছে, নিজের দায়িত্বে)

---

## 🩺 ট্রাবলশুটিং

| সমস্যা | সমাধান |
|---|---|
| ড্যাশবোর্ডে "সংযোগ নেই" | Oracle Security List-এ 8080 খোলা আছে? `systemctl status mcdash` |
| সার্ভার "স্টার্ট হচ্ছে…" থেকে যায় | `journalctl -u minecraft -n 50` — Java 25 আছে? `java -version` |
| বাইরে থেকে ping timeout | 25565 Security List + `iptables -L INPUT -n` |
| RCON auth failed | `server.properties`-এর `rcon.password` আর `config.json`-এর `rcon.password` এক কিনা দেখো |
| ব্যাকআপ ব্যর্থ হচ্ছে | `journalctl -u mcdash -n 30` দেখো; `sudo node /opt/mcdash/server.js --backup` হাতে চালাও; ডিস্ক ফাঁকা আছে? `df -h`; `/opt/minecraft-backups` ফোল্ডার আছে? |
| ব্যাকআপ লিস্টে কিছু নেই | ড্যাশবোর্ডের ব্যাকআপ কার্ডে টগল অন আছে? `config.json`-এ `backup.enabled=true`? |
| Bedrock কানেক্ট হচ্ছে না | UDP 19132 Security List + `ufw status`; `plugins/Geyser-Spigot/config.yml`-এ `auth-type: floodgate`; প্লাগিন আছে? `ls /opt/minecraft/plugins` |
| প্লাগিন আপডেট | `sudo bash plugins.sh` (Bedrock সহ: `--bedrock`), তারপর `sudo systemctl restart minecraft` |
| টিউনিং রিসেট হয়ে গেছে | `sudo bash tune.sh && sudo systemctl restart minecraft` |
| Paper আপডেট | `FORCE_PAPER=1 sudo -E bash install.sh` (world/প্লাগিন অক্ষত থাকে) |
| IP বদলে গেছে | ইনস্টলার নতুন IP সেট করে; বা DuckDNS/playit.gg ব্যবহার করো |

---

## 🧪 লোকালি টেস্ট (Windows/যেকোনো OS)

```bash
cd mc-dashboard
node server.js
# → http://localhost:8080  (systemctl নেই বলে অফলাইন দেখাবে, UI দেখা যাবে)

node server.js --backup
# → config.json-এর backup.dir-এ একটা ব্যাকআপ বানায় (Windows-এও কাজ করে)
```

> 💡 **মনে রাখো:** VM ২৪/৭ চালু রাখো, শুধু Minecraft বন্ধ হয়। Oracle কনসোলে কখনো **Terminate** চাপবে না — শুধু ড্যাশবোর্ড/`systemctl` ব্যবহার করো।
