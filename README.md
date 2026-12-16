# 🎮 mcdash — Minecraft Server Dashboard

**Oracle Cloud Always Free (Singapore)** VPS-এর জন্য বানানো সম্পূর্ণ প্যাকেজ:
Paper সার্ভার (৫০ জনের জন্য optimized) + সুন্দর ওয়েব ড্যাশবোর্ড + প্রতিদিনের অটো stop/start শিডিউল।

![Dashboard preview](preview.jpg)

---

## ✨ কী কী আছে

| ফিচার | বিবরণ |
|---|---|
| 🟢 লাইভ স্ট্যাটাস | Online/Offline, ping, version, MOTD, প্লেয়ার লিস্ট |
| ⚡ পাওয়ার কন্ট্রোল | চালু / বন্ধ / রিস্টার্ট (RCON দিয়ে graceful stop) |
| 📊 সিস্টেম মনিটর | CPU, RAM, Minecraft-এর RAM, ডিস্ক, আপটাইম |
| ⏰ অটো শিডিউল | ডিফল্ট: **রাত ৩:০০-এ বন্ধ → সকাল ৭:০০-এ চালু** (Asia/Dhaka) |
| 🔓 লগইন নেই | URL খুললেই সরাসরি ড্যাশবোর্ড — কোনো টোকেন/পাসওয়ার্ড লাগে না |
| 📝 অ্যাক্টিভিটি ফিড | কে কখন কী করল |
| 🪶 জিরো ডিপেন্ডেন্সি | শুধু Node.js 18+, কোনো npm প্যাকেজ নেই |

---

## 📁 ফাইল স্ট্রাকচার

```
mc-dashboard/
├── server.js              # ব্যাকএন্ড API + শিডিউলার + RCON + MC ping
├── config.json            # সব সেটিংস (ইনস্টলার অটো-আপডেট করে)
├── package.json
├── start.sh               # Paper launcher (Aikar's flags, 8GB heap)
├── install.sh             # এক-কমান্ড ইনস্টলার
├── public/
│   ├── index.html
│   ├── style.css
│   └── app.js
├── systemd/
│   ├── minecraft.service  # Paper সার্ভারের সার্ভিস
│   └── mcdash.service     # ড্যাশবোর্ডের সার্ভিস
├── preview.jpg
└── README.md
```

---

## 🚀 ইনস্টল (Oracle Ubuntu VPS-এ)

VPS-এ SSH ঢুকে এই ফোল্ডারটা আপলোড করো (যেমন `scp -r mc-dashboard ubuntu@IP:~/`), তারপর:

```bash
cd mc-dashboard
sudo bash install.sh
```

স্ক্রিপ্ট নিজেই করে:
1. Node.js (>=18), jq, curl ইনস্টল
2. **Java 25 (Temurin)** — ARM/x64 অনুযায়ী সঠিক বিল্ড
3. সর্বশেষ **STABLE Paper** ডাউনলোড (এখন `26.3`)
4. `eula.txt`, `server.properties` (৫০ প্লেয়ার, RCON, view-distance 8)
5. `minecraft` + `mcdash` systemd সার্ভিস চালু
6. ফায়ারওয়াল (ufw/iptables) পোর্ট ওপেন
7. শেষে **Dashboard URL** প্রিন্ট করে

### ইনস্টল শেষে Oracle Console-এ ২টা কাজ

**Networking → VCN → Security List → Add Ingress Rule:**

| Port | Protocol | Source | কীসের জন্য |
|---|---|---|---|
| `25565` | TCP | `0.0.0.0/0` | Minecraft |
| `8080` | TCP | `0.0.0.0/0` (বা শুধু তোমার IP) | ড্যাশবোর্ড |

> পোর্ট না খুললে ping/ping timeout দেখাবে আর ড্যাশবোর্ডও খুলবে না — এটাই সবচেয়ে কমন ভুল।

### অপশনাল env

```bash
MC_VERSION=26.3 RAM_MB=8192 MAX_PLAYERS=50 DASH_PORT=8080 SERVER_NAME="BD Survival" sudo -E bash install.sh
```

---

## 🖥️ ড্যাশবোর্ড ব্যবহার

- ব্রাউজারে যাও: `http://<VPS-IP>:8080` — **সরাসরি খুলবে, কোনো লগইন নেই**
- **চালু / বন্ধ / রিস্টার্ট** বাটন → সাথে সাথে কাজ শুরু, ৫ সেকেন্ডে আপডেট
- 🔒 যেহেতু লগইন নেই, যে কেউ URL জানলে সার্ভার বন্ধ/চালু করতে পারবে। তুমি না চাইলে Oracle Security List-এ `8080` পোর্ট শুধু নিজের IP-তে সীমাবদ্ধ রাখো (অথবা VPS ফায়ারওয়ালে)
- **অটো শিডিউল** কার্ড:
  - টগল করে শিডিউল অন/অফ
  - `বন্ধ হবে` / `চালু হবে` সময় বদলালেই সেভ হয়ে যায়
  - কাউন্টডাউন দেখায় কত সময় বাকি

### শিডিউলের নিয়ম

- ডিফল্ট: **03:00 (বন্ধ) → 07:00 (চালু)**, টাইমজোন `Asia/Dhaka`
- মাঝরাতে শিডিউল বন্ধের সময় কেউ ম্যানুয়ালি **চালু** করলে → **১৫ মিনিট** শিডিউল স্কিপ হবে (তাড়াহুড়ো করে বন্ধ হবে না)
- ড্যাশবোর্ড/VPS রিবুট হলেও শিডিউল কাজ করে (রিস্টার্টের সময় উইন্ডো চললে সার্ভার বন্ধ থাকবে)
- শুধু Minecraft সার্ভার বন্ধ হয় — **VM কখনো বন্ধ হয় না**, তাই IP ও ডেটা ঠিক থাকে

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
  "logPath": "/opt/minecraft/logs/latest.log",
  "rcon": { "host": "127.0.0.1", "port": 25575, "password": "..." },
  "schedule": {
    "enabled": true,
    "stopAt": "03:00",
    "startAt": "07:00",
    "timezone": "Asia/Dhaka",
    "autoStart": true
  },
  "dashboard": { "port": 8080 }
}
```

বদলানোর পর: `sudo systemctl restart mcdash`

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

**প্লাগিন ইনস্টল:** জার ফাইল `/opt/minecraft/plugins/`-এ রেখে `sudo systemctl restart minecraft`।

---

## 🎯 ৫০ প্লেয়ারের জন্য টিপস

- `start.sh`-এ **Aikar's flags + 8GB heap** আগেই সেট করা আছে (২৪GB ARM VM-এর জন্য আদর্শ)
- `server.properties`: `view-distance=8`, `simulation-distance=6` — ৫০ জনে ল্যাগ কম রাখে
- ভারী প্লাগিন (বড় map, custom mobs) কম রাখো; **Paper** নিজেই বেশ optimized
- **Bedrock প্লেয়ার** (মোবাইল) দরকার হলে `plugins/`-এ **Geyser-Spigot** + **Floodgate** দাও, UDP `19132` খুলে দাও
- **TLauncher/ক্র্যাকড** প্লেয়ার দরকার হলে `server.properties`-এ `online-mode=false` (নিরাপত্তার ঝুঁকি আছে, নিজের দায়িত্বে)

---

## 🩺 ট্রাবলশুটিং

| সমস্যা | সমাধান |
|---|---|
| ড্যাশবোর্ডে "সংযোগ নেই" | Oracle Security List-এ 8080 খোলা আছে? `systemctl status mcdash` |
| সার্ভার "স্টার্ট হচ্ছে…" থেকে যায় | `journalctl -u minecraft -n 50` — Java 25 আছে? `java -version` |
| বাইরে থেকে ping timeout | 25565 Security List + `iptables -L INPUT -n` |
| RCON auth failed | `server.properties`-এর `rcon.password` আর `config.json`-এর `rcon.password` এক কিনা দেখো |
| Paper আপডেট | `FORCE_PAPER=1 sudo -E bash install.sh` (world/প্লাগিন অক্ষত থাকে) |
| IP বদলে গেছে | ইনস্টলার নতুন IP সেট করে; বা DuckDNS/playit.gg ব্যবহার করো |

---

## 🧪 লোকালি টেস্ট (Windows/যেকোনো OS)

```bash
cd mc-dashboard
node server.js
# → http://localhost:8080  (systemctl নেই বলে অফলাইন দেখাবে, UI দেখা যাবে)
```

> 💡 **মনে রাখো:** VM ২৪/৭ চালু রাখো, শুধু Minecraft বন্ধ হয়। Oracle কনসোলে কখনো **Terminate** চাপবে না — শুধু ড্যাশবোর্ড/`systemctl` ব্যবহার করো।
