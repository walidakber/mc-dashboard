(function () {
  'use strict';

  const $ = (s) => document.querySelector(s);
  const $$ = (s) => Array.from(document.querySelectorAll(s));

  let busy = false;
  let refreshing = false;

  /* ---------------- helpers ---------------- */

  function esc(s) {
    return String(s).replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
  }

  function fmtBytes(n) {
    if (!n) return '—';
    const u = ['B', 'KB', 'MB', 'GB', 'TB'];
    let i = 0;
    while (n >= 1024 && i < u.length - 1) { n /= 1024; i++; }
    return (n >= 10 ? n.toFixed(0) : n.toFixed(1)) + ' ' + u[i];
  }

  function fmtDur(s) {
    if (s == null) return '—';
    const d = Math.floor(s / 86400);
    const h = Math.floor((s % 86400) / 3600);
    const m = Math.floor((s % 3600) / 60);
    if (d) return d + ' দিন ' + h + ' ঘ';
    if (h) return h + ' ঘ ' + m + ' মি';
    return m + ' মি';
  }

  function fmtMins(m) {
    if (m == null) return '—';
    if (m <= 0) return 'এখনই';
    const h = Math.floor(m / 60);
    const mm = m % 60;
    return h ? h + ' ঘ ' + mm + ' মি' : mm + ' মি';
  }

  let toastTimer = null;
  function toast(msg) {
    const t = $('#toast');
    t.textContent = msg;
    t.classList.add('show');
    clearTimeout(toastTimer);
    toastTimer = setTimeout(() => t.classList.remove('show'), 2600);
  }

  /* ---------------- api ---------------- */

  async function api(path, opts) {
    opts = opts || {};
    const headers = Object.assign({ 'content-type': 'application/json' }, opts.headers || {});
    const res = await fetch(path, Object.assign({}, opts, { headers, cache: 'no-store' }));
    if (!res.ok) throw new Error('HTTP ' + res.status);
    return res.json();
  }

  /* ---------------- render ---------------- */

  function render(s) {
    document.title = s.name + ' — Dashboard';
    $('#serverName').textContent = s.name;
    $('#serverAddr').textContent = s.address;

    const pill = $('#statusPill');
    pill.className = 'status-pill ' + (s.online ? 'on' : (s.serviceActive ? 'warn' : 'off'));
    $('#statusText').textContent = s.online ? 'অনলাইন' : (s.serviceActive ? 'স্টার্ট হচ্ছে…' : 'অফলাইন');

    const heroTitle = $('#heroTitle');
    if (s.online) {
      heroTitle.textContent = 'সার্ভার অনলাইন';
      heroTitle.style.color = '#6ee7b7';
    } else if (s.serviceActive) {
      heroTitle.textContent = 'স্টার্ট হচ্ছে…';
      heroTitle.style.color = '#fcd34d';
    } else {
      heroTitle.textContent = 'সার্ভার অফলাইন';
      heroTitle.style.color = '';
    }

    $('#heroSub').textContent = s.online
      ? s.players.online + ' জন প্লেয়ার এখন অনলাইনে • ' + s.latency + ' ms ping'
      : (s.serviceActive ? 'ওয়ার্ল্ড লোড হচ্ছে, একটু অপেক্ষা করো…' : 'চালু করলে প্লেয়াররা ঢুকতে পারবে');

    $('#chipVersion').textContent = s.version ? 'v' + s.version : '—';
    $('#chipPing').textContent = s.online ? s.latency + ' ms' : '— ms';
    $('#chipMoTD').textContent = (s.motd || '—').slice(0, 34);

    const max = s.maxPlayers || (s.players && s.players.max) || 50;
    const on = s.players ? s.players.online : 0;
    $('#pOnline').textContent = on;
    $('#pMax').textContent = max;
    const pct = Math.max(0, Math.min(100, Math.round((on / max) * 100)));
    $('#ring').style.setProperty('--p', pct + '%');
    $('#playerBadge').textContent = on + ' / ' + max;

    // system stats
    const sys = s.system || {};
    $('#hostLabel').textContent = sys.hostname || '—';
    $('#cpuVal').textContent = (sys.cpu != null ? sys.cpu : 0) + '%';
    $('#cpuBar').style.width = Math.min(100, sys.cpu || 0) + '%';
    const memPct = sys.memTotal ? Math.round((sys.memUsed / sys.memTotal) * 100) : 0;
    $('#ramVal').textContent = fmtBytes(sys.memUsed) + ' / ' + fmtBytes(sys.memTotal);
    $('#ramBar').style.width = memPct + '%';
    $('#mcMemVal').textContent = sys.mcMem ? fmtBytes(sys.mcMem) : '—';
    $('#diskVal').textContent = sys.disk ? sys.disk.percent + '%' : '—';
    $('#diskBar').style.width = (sys.disk ? sys.disk.percent : 0) + '%';
    $('#uptimeVal').textContent = fmtDur(sys.uptime);

    // players
    const list = $('#playerList');
    const names = (s.players && s.players.sample) || [];
    if (names.length) {
      list.innerHTML = names.map((n) => {
        const safe = esc(n);
        return '<div class="pchip"><span class="avatar">' + (safe[0] || '?') + '</span><span>' + safe + '</span></div>';
      }).join('');
    } else {
      list.innerHTML = '<div class="empty"><span class="big">🎮</span>' +
        (s.online ? 'এখন কেউ খেলছে না' : 'সার্ভার অফলাইন — কেউ নেই') + '</div>';
    }

    // schedule
    const sch = s.schedule || {};
    $('#schedToggle').checked = !!sch.enabled;
    if (document.activeElement !== $('#stopAt')) $('#stopAt').value = sch.stopAt || '03:00';
    if (document.activeElement !== $('#startAt')) $('#startAt').value = sch.startAt || '07:00';
    $('#nextStop').textContent = sch.enabled ? fmtMins(sch.nextStopIn) : 'বন্ধ';
    $('#nextStart').textContent = sch.enabled ? fmtMins(sch.nextStartIn) : 'বন্ধ';
    $('#schedHint').textContent = sch.enabled
      ? 'টাইমজোন: ' + sch.timezone + ' • এখন ' + sch.now + (sch.inWindow ? ' • 🌙 বন্ধের সময় চলছে' : '')
      : 'শিডিউল বন্ধ আছে — সার্ভার ম্যানুয়ালি চলবে';

    // backup
    const bk = s.backup || {};
    $('#backupToggle').checked = !!bk.enabled;
    if (document.activeElement !== $('#backupAt')) $('#backupAt').value = bk.at || '03:15';
    const keepSel = $('#backupKeep');
    const keepStr = String(bk.keep || 7);
    if (!Array.from(keepSel.options).some((o) => o.value === keepStr)) {
      const o = document.createElement('option');
      o.value = keepStr;
      o.textContent = keepStr + 'টি';
      keepSel.appendChild(o);
    }
    if (document.activeElement !== keepSel) keepSel.value = keepStr;
    const bbtn = $('#backupNow');
    bbtn.disabled = !!bk.running || busy;
    bbtn.textContent = bk.running ? '⏳ ব্যাকআপ চলছে…' : '💾 এখনই ব্যাকআপ নাও';
    const blist = $('#backupList');
    const bks = bk.backups || [];
    if (bks.length) {
      blist.innerHTML = bks.map((b) => {
        let when;
        try {
          when = new Intl.DateTimeFormat('en-GB', {
            timeZone: bk.timezone || 'Asia/Dhaka', day: '2-digit', month: 'short',
            hour: '2-digit', minute: '2-digit', hour12: false
          }).format(new Date(b.mtime));
        } catch (_) { when = new Date(b.mtime).toLocaleString(); }
        return '<div class="brow"><div class="bmain"><span class="bname">' + esc(b.name) + '</span><span class="bmeta">' +
          esc(when) + ' • ' + fmtBytes(b.size) + '</span></div>' +
          '<button class="bdel" type="button" data-name="' + esc(b.name) + '" title="মুছে ফেলো">✕</button></div>';
      }).join('');
    } else {
      blist.innerHTML = '<div class="empty">এখনো কোনো ব্যাকআপ নেই</div>';
    }
    if (bk.running) $('#backupHint').textContent = 'ব্যাকআপ তৈরি হচ্ছে… সার্ভার ল্যাগ হবে না';
    else if (bk.enabled) $('#backupHint').textContent = 'প্রতিদিন ' + bk.at + ' (' + bk.timezone + ') • পরবর্তী: ' + fmtMins(bk.nextIn);
    else $('#backupHint').textContent = 'অটো ব্যাকআপ বন্ধ — ম্যানুয়ালি নিতে পারো';

    // activity feed
    const feed = $('#feed');
    const act = s.activity || [];
    if (act.length) {
      feed.innerHTML = act.map((a) => {
        const d = new Date(a.t);
        let hh, mm;
        try {
          const parts = new Intl.DateTimeFormat('en-GB', { timeZone: sch.timezone || 'Asia/Dhaka', hour: '2-digit', minute: '2-digit', hour12: false }).formatToParts(d);
          hh = parts.find((p) => p.type === 'hour').value;
          mm = parts.find((p) => p.type === 'minute').value;
          if (hh === '24') hh = '00';
        } catch (_) {
          hh = String(d.getHours()).padStart(2, '0');
          mm = String(d.getMinutes()).padStart(2, '0');
        }
        return '<li><span class="fdot"></span><div><time>' + hh + ':' + mm + '</time>' + esc(a.msg) + '</div></li>';
      }).join('');
    } else {
      feed.innerHTML = '<li class="empty">এখনো কোনো অ্যাক্টিভিটি নেই</li>';
    }

    // power buttons
    $$('[data-action]').forEach((b) => {
      const a = b.dataset.action;
      if (a === 'start') b.disabled = busy || s.serviceActive;
      if (a === 'stop') b.disabled = busy || !s.serviceActive;
      if (a === 'restart') b.disabled = busy || !s.serviceActive;
    });
  }

  async function refresh() {
    if (refreshing) return;
    refreshing = true;
    try {
      const s = await api('/api/status');
      render(s);
    } catch (e) {
      $('#statusText').textContent = 'সংযোগ নেই';
      $('#statusPill').className = 'status-pill off';
    } finally {
      refreshing = false;
    }
  }

  /* ---------------- power buttons ---------------- */

  function setBusy(v) {
    busy = v;
    $$('[data-action]').forEach((b) => { if (v) b.disabled = true; });
  }

  $$('[data-action]').forEach((btn) => {
    btn.addEventListener('click', async () => {
      const action = btn.dataset.action;
      const label = action === 'start' ? 'চালু' : action === 'stop' ? 'বন্ধ' : 'রিস্টার্ট';
      if (action === 'stop' && !confirm('সার্ভার বন্ধ করবে? খেলোয়াড়রা বেরিয়ে যাবে।')) return;
      if (action === 'restart' && !confirm('সার্ভার রিস্টার্ট করবে?')) return;
      setBusy(true);
      try {
        await api('/api/power', { method: 'POST', body: JSON.stringify({ action }) });
        toast('⏳ ' + label + ' কমান্ড পাঠানো হয়েছে…');
        setTimeout(refresh, 1800);
        setTimeout(refresh, 5000);
      } catch (e) {
        toast('❌ কমান্ড ব্যর্থ: ' + e.message);
      } finally {
        setBusy(false);
        refresh();
      }
    });
  });

  /* ---------------- copy address ---------------- */

  $('#copyAddr').addEventListener('click', async () => {
    const text = $('#serverAddr').textContent;
    try {
      await navigator.clipboard.writeText(text);
      toast('📋 কপি হয়েছে: ' + text);
    } catch (_) {
      toast('কপি করা যায়নি — ম্যানুয়ালি সিলেক্ট করো');
    }
  });

  /* ---------------- schedule ---------------- */

  async function saveSchedule() {
    const body = {
      enabled: $('#schedToggle').checked,
      stopAt: $('#stopAt').value || '03:00',
      startAt: $('#startAt').value || '07:00'
    };
    try {
      await api('/api/schedule', { method: 'POST', body: JSON.stringify(body) });
      toast('✅ শিডিউল সেভ হয়েছে');
      refresh();
    } catch (e) {
      toast('❌ ' + e.message);
    }
  }

  $('#schedToggle').addEventListener('change', saveSchedule);
  $('#stopAt').addEventListener('change', saveSchedule);
  $('#startAt').addEventListener('change', saveSchedule);

  /* ---------------- backup ---------------- */

  async function saveBackupConfig(partial) {
    try {
      await api('/api/backup/config', { method: 'POST', body: JSON.stringify(partial) });
      toast('✅ ব্যাকআপ সেটিংস সেভ হয়েছে');
      refresh();
    } catch (e) {
      toast('❌ ' + e.message);
    }
  }

  $('#backupToggle').addEventListener('change', () => saveBackupConfig({ enabled: $('#backupToggle').checked }));
  $('#backupAt').addEventListener('change', () => saveBackupConfig({ at: $('#backupAt').value || '03:15' }));
  $('#backupKeep').addEventListener('change', () => saveBackupConfig({ keep: Number($('#backupKeep').value) }));

  $('#backupNow').addEventListener('click', async () => {
    try {
      await api('/api/backup', { method: 'POST', body: JSON.stringify({ action: 'now' }) });
      toast('💾 ব্যাকআপ শুরু হয়েছে…');
      setTimeout(refresh, 1200);
      setTimeout(refresh, 4000);
      setTimeout(refresh, 9000);
    } catch (e) {
      toast('❌ ' + e.message);
    }
  });

  $('#backupList').addEventListener('click', async (ev) => {
    const btn = ev.target.closest('.bdel');
    if (!btn) return;
    const name = btn.getAttribute('data-name');
    if (!name || !confirm('এই ব্যাকআপটা মুছে ফেলবে?\n' + name)) return;
    try {
      await api('/api/backup/delete', { method: 'POST', body: JSON.stringify({ name }) });
      toast('🗑️ মুছে ফেলা হয়েছে');
      refresh();
    } catch (e) {
      toast('❌ ' + e.message);
    }
  });

  /* ---------------- boot ---------------- */

  refresh();
  setInterval(refresh, 5000);
})();
