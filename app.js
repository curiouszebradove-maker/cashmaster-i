(function () {
  "use strict";

  const STORAGE_STATE = "cashmaster_lite_state_v1";
  const STORAGE_TX = "cashmaster_lite_tx_v1";
  const STORAGE_EXPORTED = "cashmaster_lite_exported_ids_v1";
  const STORAGE_LAST_EXPORT = "cashmaster_lite_last_export_v1";

  const DEFAULT_THEME = {
    bg: "#f4f6f8",
    accent: "#0f766e",
    text: "#111827",
    button: "#0f766e",
    card: "#ffffff"
  };

  const DEFAULT_REASONS = [
    "Food & Drink", "Groceries", "Transport", "Bills", "Part-time Pay", "Allowance", "Other"
  ];

  function sanitizeHex(x, fallback) {
    const val = String(x || "").trim();
    return /^#[0-9A-Fa-f]{6}$/.test(val) ? val.toLowerCase() : fallback;
  }

  function normalizeTheme(th) {
    th = th || {};
    return {
      bg: sanitizeHex(th.bg, DEFAULT_THEME.bg),
      accent: sanitizeHex(th.accent, DEFAULT_THEME.accent),
      text: sanitizeHex(th.text, DEFAULT_THEME.text),
      button: sanitizeHex(th.button, DEFAULT_THEME.button),
      card: sanitizeHex(th.card, DEFAULT_THEME.card)
    };
  }

  function uniqueArr(arr) {
    return Array.from(new Set((arr || []).map((v) => String(v)).filter((v) => v.length > 0)));
  }

  function normalizeProfile(p, defaultTheme) {
    p = p || {};
    const cur = String(p.currency || "AUD");
    let locs = uniqueArr(p.locations);
    let archived = uniqueArr(p.archived_locations).filter((l) => !locs.includes(l));
    let allKnown = uniqueArr(locs.concat(archived));
    if (allKnown.length === 0) {
      locs = ["General"];
      allKnown = ["General"];
    }
    const locStores = p.location_stores || {};
    const normLs = {};
    for (const loc of allKnown) {
      normLs[loc] = uniqueArr(locStores[loc] || []);
    }
    const lastLoc = p.last_location && locs.includes(p.last_location)
      ? p.last_location
      : (locs[0] || "");

    return {
      currency: cur,
      locations: locs,
      archived_locations: archived,
      location_stores: normLs,
      last_location: lastLoc,
      tz: String(p.tz || "Australia/Melbourne"),
      theme: normalizeTheme(p.theme || defaultTheme),
      logo_data: String(p.logo_data || "")
    };
  }

  function defaultProfiles() {
    return {
      "Malaysia Trial": normalizeProfile({
        currency: "MYR",
        tz: "Asia/Kuala_Lumpur",
        locations: ["Subang Jaya", "KL", "Petaling Jaya"],
        location_stores: {
          "Subang Jaya": ["SS15 Kopitiam", "Jaya Grocer", "Pharmacy"],
          "KL": ["KLCC Cafe", "Convenience Store"],
          "Petaling Jaya": ["Village Park", "Village Grocer"]
        }
      }, DEFAULT_THEME),
      "Melbourne (Clayton)": normalizeProfile({
        currency: "AUD",
        tz: "Australia/Melbourne",
        locations: ["Clayton", "Oakleigh", "CBD"],
        location_stores: {
          "Clayton": ["Woolworths", "Coles", "Campus Cafe"],
          "Oakleigh": ["Eaton Mall Bakery", "Supermarket"],
          "CBD": ["Melbourne Central", "QV Grocer"]
        }
      }, DEFAULT_THEME),
      "Perth (Bentley)": normalizeProfile({
        currency: "AUD",
        tz: "Australia/Perth",
        locations: ["Bentley", "Victoria Park", "Perth CBD"],
        location_stores: {
          "Bentley": ["Spudshed", "IGA", "Campus Cafe"],
          "Victoria Park": ["Albany Hwy Cafe", "Asian Grocer"],
          "Perth CBD": ["Coles Express", "Bookshop"]
        }
      }, DEFAULT_THEME)
    };
  }

  function isValidTimeZone(tz) {
    try {
      Intl.DateTimeFormat(undefined, { timeZone: tz });
      return true;
    } catch (_) {
      return false;
    }
  }

  function loadState() {
    try {
      const raw = localStorage.getItem(STORAGE_STATE);
      if (raw) {
        const st = JSON.parse(raw);
        if (!st.profiles || Object.keys(st.profiles).length === 0) {
          st.profiles = defaultProfiles();
        }
        st.default_theme = normalizeTheme(st.default_theme);
        for (const nm of Object.keys(st.profiles)) {
          st.profiles[nm] = normalizeProfile(st.profiles[nm], st.default_theme);
        }
        if (!Array.isArray(st.reasons) || st.reasons.length === 0) {
          st.reasons = DEFAULT_REASONS.slice();
        }
        if (!st.active_profile || !st.profiles[st.active_profile]) {
          st.active_profile = Object.keys(st.profiles)[0];
        }
        return st;
      }
    } catch (_) {}
    const fresh = {
      active_profile: "Malaysia Trial",
      default_theme: Object.assign({}, DEFAULT_THEME),
      reasons: DEFAULT_REASONS.slice(),
      profiles: defaultProfiles()
    };
    saveState(fresh);
    return fresh;
  }

  function saveState(st) {
    localStorage.setItem(STORAGE_STATE, JSON.stringify(st));
  }

  function loadTx() {
    try {
      const raw = localStorage.getItem(STORAGE_TX);
      return raw ? JSON.parse(raw) : [];
    } catch (_) {
      return [];
    }
  }

  function saveTx(arr) {
    localStorage.setItem(STORAGE_TX, JSON.stringify(arr));
  }

  function loadExportedSet() {
    try {
      const raw = localStorage.getItem(STORAGE_EXPORTED);
      return new Set(raw ? JSON.parse(raw) : []);
    } catch (_) {
      return new Set();
    }
  }

  function saveExportedSet(setObj) {
    localStorage.setItem(STORAGE_EXPORTED, JSON.stringify(Array.from(setObj)));
  }

  function makeId() {
    const now = new Date();
    const pad = (n) => String(n).padStart(2, "0");
    const stamp =
      now.getUTCFullYear() +
      pad(now.getUTCMonth() + 1) +
      pad(now.getUTCDate()) +
      pad(now.getUTCHours()) +
      pad(now.getUTCMinutes()) +
      pad(now.getUTCSeconds());
    const hex = "0123456789abcdef";
    let rand = "";
    for (let i = 0; i < 8; i++) rand += hex[Math.floor(Math.random() * 16)];
    return stamp + "-" + rand;
  }

  function getTzParts(dateObj, tz) {
    const tzUse = isValidTimeZone(tz) ? tz : "UTC";
    const fmt = new Intl.DateTimeFormat("en-CA", {
      timeZone: tzUse,
      year: "numeric",
      month: "2-digit",
      day: "2-digit",
      hour: "2-digit",
      minute: "2-digit",
      second: "2-digit",
      hour12: false
    });
    const parts = {};
    for (const p of fmt.formatToParts(dateObj)) {
      if (p.type !== "literal") parts[p.type] = p.value;
    }
    const hh = parts.hour === "24" ? "00" : parts.hour;
    return {
      year: Number(parts.year),
      month: Number(parts.month),
      day: Number(parts.day),
      hour: Number(hh),
      minute: Number(parts.minute),
      second: Number(parts.second),
      dateStr: `${parts.year}-${parts.month}-${parts.day}`,
      timeStr: `${hh}:${parts.minute}`,
      display: `${parts.year}-${parts.month}-${parts.day} ${hh}:${parts.minute}`
    };
  }

  function localToUtcIso(dateStr, timeStr, tz) {
    const tzUse = isValidTimeZone(tz) ? tz : "UTC";
    const [y, m, d] = dateStr.split("-").map(Number);
    const tParts = (timeStr || "12:00").split(":").map(Number);
    const hh = tParts[0] || 0;
    const mm = tParts[1] || 0;
    const ss = tParts[2] || 0;
    // Guess UTC timestamp then adjust by the timezone offset at that instant
    const guessUtc = Date.UTC(y, m - 1, d, hh, mm, ss);
    const p = getTzParts(new Date(guessUtc), tzUse);
    const asIfUtc = Date.UTC(p.year, p.month - 1, p.day, p.hour, p.minute, p.second);
    const offsetMs = asIfUtc - guessUtc;
    return new Date(guessUtc - offsetMs).toISOString().replace(/\.\d{3}Z$/, "Z");
  }

  function buildUtcTimestamp(useCustom, dateVal, timeVal, tz) {
    if (!useCustom) {
      return new Date().toISOString().replace(/\.\d{3}Z$/, "Z");
    }
    const nowP = getTzParts(new Date(), tz);
    const dUse = /^\d{4}-\d{2}-\d{2}$/.test(dateVal || "") ? dateVal : nowP.dateStr;
    const tUse = /^\d{2}:\d{2}(:\d{2})?$/.test(timeVal || "") ? timeVal : nowP.timeStr;
    return localToUtcIso(dUse, tUse, tz);
  }

  function fmtAmt(x, cur) {
    if (x === null || x === undefined || Number.isNaN(Number(x))) return "--";
    const prefix = cur === "AUD" ? "A$" : cur === "MYR" ? "RM " : `${cur} `;
    return prefix + Number(x).toLocaleString(undefined, { minimumFractionDigits: 2, maximumFractionDigits: 2 });
  }

  // State
  let state = loadState();
  let txs = loadTx();
  let exportedIds = loadExportedSet();
  let lastSaveTime = 0;

  function activeProfName() { return state.active_profile; }
  function activeProf() { return state.profiles[state.active_profile]; }

  function canSaveNow() {
    const now = Date.now();
    if (now - lastSaveTime < 900) return false;
    lastSaveTime = now;
    return true;
  }

  let toastTimer = null;
  function showToast(msg, type = "info") {
    const el = document.getElementById("cm_toast");
    el.textContent = msg;
    el.className = "cm-toast show" + (type === "error" ? " error" : type === "warning" ? " warning" : "");
    clearTimeout(toastTimer);
    toastTimer = setTimeout(() => { el.classList.remove("show"); }, 2600);
  }

  function applyTheme(th) {
    const t = normalizeTheme(th);
    const r = document.documentElement.style;
    r.setProperty("--bg", t.bg);
    r.setProperty("--card", t.card);
    r.setProperty("--accent", t.accent);
    r.setProperty("--button", t.button);
    r.setProperty("--text", t.text);
    const meta = document.getElementById("meta-theme-color");
    if (meta) meta.setAttribute("content", t.accent);
  }

  function liveThemeFromInputs() {
    const saved = normalizeTheme(activeProf().theme);
    return {
      bg: sanitizeHex(document.getElementById("hex_bg").value, saved.bg),
      card: sanitizeHex(document.getElementById("hex_card").value, saved.card),
      accent: sanitizeHex(document.getElementById("hex_accent").value, saved.accent),
      button: sanitizeHex(document.getElementById("hex_button").value, saved.button),
      text: sanitizeHex(document.getElementById("hex_text").value, saved.text)
    };
  }

  function syncThemeInputs(th) {
    const t = normalizeTheme(th);
    ["bg", "card", "accent", "button", "text"].forEach((k) => {
      document.getElementById("hex_" + k).value = t[k];
      document.getElementById("pick_" + k).value = t[k];
    });
    applyTheme(t);
  }

  function fillSelect(el, items, selected) {
    const prev = selected !== undefined ? selected : el.value;
    el.innerHTML = "";
    items.forEach((v) => {
      const opt = document.createElement("option");
      opt.value = v;
      opt.textContent = v;
      el.appendChild(opt);
    });
    if (items.includes(prev)) {
      el.value = prev;
    } else if (items.length > 0) {
      el.value = items[0];
    }
  }

  function getPendingCount() {
    let count = 0;
    for (const row of txs) {
      if (!exportedIds.has(row.id)) count++;
    }
    return count;
  }

  function renderPendingBadge() {
    const pending = getPendingCount();
    const badge = document.getElementById("pending_badge");
    const bar = document.getElementById("export_status_bar");
    const title = document.getElementById("export_status_title");
    const sub = document.getElementById("export_status_sub");
    const lastExport = localStorage.getItem(STORAGE_LAST_EXPORT);

    if (pending > 0) {
      badge.textContent = `${pending} pending export`;
      badge.classList.remove("clean");
      bar.classList.add("pending");
      title.textContent = `${pending} transaction${pending === 1 ? "" : "s"} pending CSV export`;
    } else {
      badge.textContent = "0 pending export";
      badge.classList.add("clean");
      bar.classList.remove("pending");
      title.textContent = txs.length === 0 ? "No transactions yet" : "All transactions exported";
    }
    sub.textContent = lastExport
      ? `Last exported: ${lastExport}`
      : `${txs.length} total row${txs.length === 1 ? "" : "s"} stored on this device`;
  }

  function renderBanner() {
    const p = activeProf();
    const banner = document.getElementById("top_profile_banner");
    banner.innerHTML = "";
    if (p.logo_data) {
      const img = document.createElement("img");
      img.src = p.logo_data;
      img.alt = activeProfName();
      banner.appendChild(img);
    }
    const span = document.createElement("span");
    span.textContent = `Profile: ${activeProfName()} (${p.currency || ""}) · ${p.tz || "UTC"}`;
    banner.appendChild(span);
  }

  function syncDropdowns() {
    const pName = activeProfName();
    const p = activeProf();
    const showArch = document.getElementById("show_archived_locs").checked;
    const allLocs = uniqueArr(p.locations.concat(p.archived_locations));
    const mainLocs = showArch ? allLocs : p.locations;

    const expLocEl = document.getElementById("exp_location");
    const curLoc = mainLocs.includes(expLocEl.value)
      ? expLocEl.value
      : (mainLocs.includes(p.last_location) ? p.last_location : (mainLocs[0] || ""));

    fillSelect(document.getElementById("active_profile_sel"), Object.keys(state.profiles), pName);
    fillSelect(document.getElementById("exp_reason"), state.reasons);
    fillSelect(document.getElementById("add_reason"), state.reasons);
    fillSelect(expLocEl, mainLocs, curLoc);

    const storesForMain = p.location_stores[curLoc] || [];
    fillSelect(document.getElementById("exp_store"), storesForMain);

    fillSelect(document.getElementById("prof_loc_action_sel"), p.locations);

    const storeLocEl = document.getElementById("prof_store_loc_sel");
    const storeLoc = allLocs.includes(storeLocEl.value)
      ? storeLocEl.value
      : (curLoc || p.locations[0] || "");
    fillSelect(storeLocEl, allLocs, storeLoc);
    fillSelect(document.getElementById("prof_del_store_sel"), p.location_stores[storeLoc] || []);

    document.getElementById("prof_tz").value = p.tz || "UTC";
    document.getElementById("profile_locations_ui").textContent =
      p.locations.length ? p.locations.join(", ") : "No active locations.";

    const archDiv = document.getElementById("archived_locations_ui");
    archDiv.textContent = showArch
      ? (p.archived_locations.length ? "Archived: " + p.archived_locations.join(", ") : "Archived: none")
      : "";

    const unarchWrap = document.getElementById("unarchive_ui");
    if (p.archived_locations.length > 0) {
      unarchWrap.style.display = "flex";
      fillSelect(document.getElementById("prof_unarchive_sel"), p.archived_locations);
    } else {
      unarchWrap.style.display = "none";
    }

    const profStores = p.location_stores[storeLoc] || [];
    document.getElementById("profile_loc_stores_ui").textContent =
      profStores.length ? profStores.join(", ") : "No stores yet for this location.";
  }

  function getActiveProfTx() {
    const pName = activeProfName();
    const tz = activeProf().tz || "UTC";
    return txs
      .filter((r) => r.profile === pName)
      .map((r) => {
        const ms = Date.parse(r.occurred_at_utc);
        const dtObj = Number.isNaN(ms) ? null : new Date(ms);
        const local = dtObj ? getTzParts(dtObj, tz) : null;
        return Object.assign({}, r, {
          ms: Number.isNaN(ms) ? 0 : ms,
          local,
          amountNum: Number(r.amount) || 0,
          signed: r.type === "add" ? (Number(r.amount) || 0) : -(Number(r.amount) || 0)
        });
      })
      .sort((a, b) => a.ms - b.ms || String(a.id).localeCompare(String(b.id)));
  }

  function weekStartKey(y, m, d) {
    const dt = new Date(Date.UTC(y, m - 1, d));
    const day = dt.getUTCDay() || 7; // Mon=1 .. Sun=7
    dt.setUTCDate(dt.getUTCDate() - (day - 1));
    return dt.toISOString().slice(0, 10);
  }

  function quarterKey(y, m) {
    const q = Math.floor((m - 1) / 3) + 1;
    return `${y}-Q${q}`;
  }

  function renderDataTab() {
    const rows = getActiveProfTx();
    const p = activeProf();
    const cur = p.currency || "MYR";
    const tz = p.tz || "UTC";
    const todayP = getTzParts(new Date(), tz);
    const period = document.getElementById("spent_period").value;

    let bal = 0;
    let spent = 0;
    const todayWeek = weekStartKey(todayP.year, todayP.month, todayP.day);
    const todayMonth = `${todayP.year}-${String(todayP.month).padStart(2, "0")}`;
    const todayQ = quarterKey(todayP.year, todayP.month);

    for (const r of rows) {
      bal += r.signed;
      if (r.type === "expense" && r.local) {
        const lp = r.local;
        if (period === "day" && lp.dateStr === todayP.dateStr) spent += r.amountNum;
        else if (period === "week" && weekStartKey(lp.year, lp.month, lp.day) === todayWeek) spent += r.amountNum;
        else if (period === "month" && `${lp.year}-${String(lp.month).padStart(2, "0")}` === todayMonth) spent += r.amountNum;
        else if (period === "quarter" && quarterKey(lp.year, lp.month) === todayQ) spent += r.amountNum;
        else if (period === "year" && lp.year === todayP.year) spent += r.amountNum;
      }
    }

    document.getElementById("data_kpis_2x1").innerHTML = `
      <div class="cm-kpi"><small>Amount in account</small><strong>${fmtAmt(bal, cur)}</strong></div>
      <div class="cm-kpi"><small>Spent this ${period}</small><strong>${fmtAmt(spent, cur)}</strong></div>
    `;

    // Recent entries table (15 newest)
    const tbody = document.getElementById("recent_tx_body");
    tbody.innerHTML = "";
    const recent = rows.slice().reverse().slice(0, 15);
    if (recent.length === 0) {
      const tr = document.createElement("tr");
      tr.innerHTML = `<td colspan="7" style="text-align:center;opacity:0.65;padding:12px;">No transactions for this profile yet</td>`;
      tbody.appendChild(tr);
    } else {
      for (const r of recent) {
        const tr = document.createElement("tr");
        const cells = [
          r.local ? r.local.display : r.occurred_at_utc,
          r.type,
          r.amountNum.toFixed(2),
          r.reason || "",
          r.location || "",
          r.store || "",
          r.notes || ""
        ];
        cells.forEach((txt) => {
          const td = document.createElement("td");
          td.textContent = txt;
          tr.appendChild(td);
        });
        tbody.appendChild(tr);
      }
    }

    renderChart(rows, cur, tz);
    renderPendingBadge();
  }

  function renderChart(rows, cur, tz) {
    const canvas = document.getElementById("balance_canvas");
    const dpr = window.devicePixelRatio || 1;
    const width = canvas.parentElement.clientWidth || 320;
    const height = 240;
    canvas.width = width * dpr;
    canvas.height = height * dpr;
    canvas.style.width = width + "px";
    canvas.style.height = height + "px";
    const ctx = canvas.getContext("2d");
    ctx.scale(dpr, dpr);
    ctx.clearRect(0, 0, width, height);

    const accent = liveThemeFromInputs().accent;
    const textCol = liveThemeFromInputs().text;

    if (rows.length === 0) {
      ctx.fillStyle = textCol;
      ctx.globalAlpha = 0.6;
      ctx.font = "14px sans-serif";
      ctx.textAlign = "center";
      ctx.fillText("No transactions for this profile yet", width / 2, height / 2);
      ctx.globalAlpha = 1;
      return;
    }

    const unit = document.getElementById("graph_interval").value;
    const tf = document.getElementById("graph_timeframe").value;
    const bucketMap = new Map();

    for (const r of rows) {
      if (!r.local) continue;
      const lp = r.local;
      let key;
      if (unit === "hour") key = `${lp.dateStr} ${String(lp.hour).padStart(2, "0")}:00`;
      else if (unit === "day") key = lp.dateStr;
      else if (unit === "week") key = weekStartKey(lp.year, lp.month, lp.day);
      else if (unit === "month") key = `${lp.year}-${String(lp.month).padStart(2, "0")}`;
      else key = quarterKey(lp.year, lp.month);

      if (!bucketMap.has(key)) bucketMap.set(key, { key, net: 0, ms: r.ms });
      const b = bucketMap.get(key);
      b.net += r.signed;
      if (r.ms < b.ms) b.ms = r.ms;
    }

    let series = Array.from(bucketMap.values()).sort((a, b) => a.key.localeCompare(b.key));
    let running = 0;
    series = series.map((b) => {
      running += b.net;
      return { key: b.key, balance: running, ms: b.ms };
    });

    const nowMs = Date.now();
    const tfCutoffMs = {
      day: nowMs - 24 * 3600 * 1000,
      week: nowMs - 7 * 24 * 3600 * 1000,
      month: nowMs - 30 * 24 * 3600 * 1000,
      quarter: nowMs - 90 * 24 * 3600 * 1000,
      year: nowMs - 365 * 24 * 3600 * 1000,
      all: -Infinity
    }[tf];

    const filtered = series.filter((s) => s.ms >= tfCutoffMs);
    const pts = filtered.length > 0 ? filtered : series.slice(-1);

    const padL = 56, padR = 16, padT = 18, padB = 34;
    const plotW = Math.max(40, width - padL - padR);
    const plotH = Math.max(40, height - padT - padB);

    let minY = Math.min(...pts.map((p) => p.balance));
    let maxY = Math.max(...pts.map((p) => p.balance));
    if (minY === maxY) {
      minY -= 10;
      maxY += 10;
    } else {
      const margin = (maxY - minY) * 0.1;
      minY -= margin;
      maxY += margin;
    }

    const xOf = (i) => pts.length === 1 ? padL + plotW / 2 : padL + (i / (pts.length - 1)) * plotW;
    const yOf = (v) => padT + plotH - ((v - minY) / (maxY - minY)) * plotH;

    // Gridlines & Y labels
    ctx.strokeStyle = "rgba(0,0,0,0.1)";
    ctx.fillStyle = textCol;
    ctx.font = "11px sans-serif";
    ctx.textAlign = "right";
    ctx.textBaseline = "middle";
    for (let i = 0; i <= 4; i++) {
      const val = minY + (i / 4) * (maxY - minY);
      const y = yOf(val);
      ctx.beginPath();
      ctx.moveTo(padL, y);
      ctx.lineTo(width - padR, y);
      ctx.stroke();
      ctx.globalAlpha = 0.7;
      ctx.fillText(val.toFixed(0), padL - 6, y);
      ctx.globalAlpha = 1;
    }

    // X labels (first & last)
    ctx.textAlign = "center";
    ctx.textBaseline = "top";
    ctx.globalAlpha = 0.7;
    if (pts.length === 1) {
      ctx.fillText(pts[0].key, xOf(0), padT + plotH + 8);
    } else {
      ctx.textAlign = "left";
      ctx.fillText(pts[0].key, padL, padT + plotH + 8);
      ctx.textAlign = "right";
      ctx.fillText(pts[pts.length - 1].key, width - padR, padT + plotH + 8);
    }
    ctx.globalAlpha = 1;

    // Y axis title
    ctx.save();
    ctx.fillStyle = textCol;
    ctx.globalAlpha = 0.75;
    ctx.font = "11px sans-serif";
    ctx.translate(12, padT + plotH / 2);
    ctx.rotate(-Math.PI / 2);
    ctx.textAlign = "center";
    ctx.fillText(`Balance (${cur})`, 0, 0);
    ctx.restore();

    // Line / Step line
    ctx.strokeStyle = accent;
    ctx.lineWidth = 2.4;
    ctx.beginPath();
    pts.forEach((p, i) => {
      const x = xOf(i);
      const y = yOf(p.balance);
      if (i === 0) ctx.moveTo(x, y);
      else if (unit === "hour") {
        ctx.lineTo(x, yOf(pts[i - 1].balance));
        ctx.lineTo(x, y);
      } else {
        ctx.lineTo(x, y);
      }
    });
    ctx.stroke();

    // Points
    if (unit !== "hour" || pts.length === 1) {
      ctx.fillStyle = accent;
      pts.forEach((p, i) => {
        ctx.beginPath();
        ctx.arc(xOf(i), yOf(p.balance), 3.4, 0, Math.PI * 2);
        ctx.fill();
      });
    }
  }

  // CSV helpers (RStudio friendly, RFC 4180)
  const CSV_COLS = ["id", "occurred_at_utc", "profile", "type", "amount", "reason", "store", "location", "notes"];

  function csvEscape(val) {
    const s = val === null || val === undefined ? "" : String(val);
    if (/[",\r\n]/.test(s)) return `"${s.replace(/"/g, '""')}"`;
    return s;
  }

  function toCsv(rows) {
    const lines = [CSV_COLS.join(",")];
    for (const r of rows) {
      lines.push(CSV_COLS.map((c) => csvEscape(r[c])).join(","));
    }
    return lines.join("\n") + "\n";
  }

  function parseCsv(text) {
    const rows = [];
    let row = [];
    let field = "";
    let inQuotes = false;
    for (let i = 0; i < text.length; i++) {
      const ch = text[i];
      if (inQuotes) {
        if (ch === '"' && text[i + 1] === '"') {
          field += '"';
          i++;
        } else if (ch === '"') {
          inQuotes = false;
        } else {
          field += ch;
        }
      } else {
        if (ch === '"') inQuotes = true;
        else if (ch === ",") { row.push(field); field = ""; }
        else if (ch === "\n") { row.push(field); rows.push(row); row = []; field = ""; }
        else if (ch !== "\r") field += ch;
      }
    }
    if (field.length > 0 || row.length > 0) { row.push(field); rows.push(row); }
    if (rows.length < 2) return [];
    const header = rows[0].map((h) => h.trim());
    const out = [];
    for (let r = 1; r < rows.length; r++) {
      const vals = rows[r];
      if (vals.length === 1 && vals[0].trim() === "") continue;
      const obj = {};
      header.forEach((h, idx) => { obj[h] = vals[idx] !== undefined ? vals[idx] : ""; });
      if (!obj.id) continue;
      out.push({
        id: String(obj.id),
        occurred_at_utc: String(obj.occurred_at_utc || ""),
        profile: String(obj.profile || activeProfName()),
        type: String(obj.type || "expense"),
        amount: Number(obj.amount) || 0,
        reason: String(obj.reason || ""),
        store: String(obj.store || ""),
        location: String(obj.location || ""),
        notes: String(obj.notes || "")
      });
    }
    return out;
  }

  function renderAll() {
    renderBanner();
    syncDropdowns();
    syncThemeInputs(activeProf().theme);
    renderPendingBadge();
    renderDataTab();
  }

  // Tab switching
  function switchTab(name) {
    document.querySelectorAll(".cm-tab-btn").forEach((b) => {
      b.classList.toggle("active", b.dataset.tab === name);
    });
    document.querySelectorAll(".cm-tab-panel").forEach((p) => {
      p.classList.toggle("active", p.id === "tab-" + name);
    });
    if (name === "data") renderDataTab();
  }

  document.querySelectorAll(".cm-tab-btn").forEach((btn) => {
    btn.addEventListener("click", () => switchTab(btn.dataset.tab));
  });
  document.getElementById("pending_badge").addEventListener("click", () => switchTab("data"));

  // Custom date/time toggles
  function wireDtToggle(checkId, wrapId, dateId, timeId) {
    document.getElementById(checkId).addEventListener("change", (e) => {
      const wrap = document.getElementById(wrapId);
      wrap.style.display = e.target.checked ? "grid" : "none";
      if (e.target.checked) {
        const nowP = getTzParts(new Date(), activeProf().tz || "UTC");
        if (!document.getElementById(dateId).value) document.getElementById(dateId).value = nowP.dateStr;
        if (!document.getElementById(timeId).value) document.getElementById(timeId).value = nowP.timeStr;
      }
    });
  }
  wireDtToggle("exp_custom_dt", "exp_dt_wrap", "exp_date", "exp_time");
  wireDtToggle("add_custom_dt", "add_dt_wrap", "add_date", "add_time");

  // Sticky location on Main
  document.getElementById("exp_location").addEventListener("change", (e) => {
    const loc = e.target.value;
    const p = activeProf();
    if (p.locations.includes(loc) && p.last_location !== loc) {
      p.last_location = loc;
      saveState(state);
    }
    fillSelect(document.getElementById("exp_store"), p.location_stores[loc] || []);
  });

  // Add reason helpers
  function addReason(inputId, selectId) {
    const val = document.getElementById(inputId).value.trim();
    if (!val) return;
    if (!state.reasons.includes(val)) {
      state.reasons.push(val);
      saveState(state);
    }
    document.getElementById(inputId).value = "";
    syncDropdowns();
    document.getElementById(selectId).value = val;
  }
  document.getElementById("add_reason_main").addEventListener("click", () => addReason("new_reason_main", "exp_reason"));
  document.getElementById("add_reason_add").addEventListener("click", () => addReason("new_reason_add", "add_reason"));

  // Add location helpers
  function addLocation(inputId) {
    const val = document.getElementById(inputId).value.trim();
    if (!val) return;
    const p = activeProf();
    p.archived_locations = p.archived_locations.filter((l) => l !== val);
    if (!p.locations.includes(val)) p.locations.push(val);
    if (!p.location_stores[val]) p.location_stores[val] = [];
    p.last_location = val;
    saveState(state);
    document.getElementById(inputId).value = "";
    syncDropdowns();
    document.getElementById("exp_location").value = val;
  }
  document.getElementById("add_location").addEventListener("click", () => addLocation("new_location"));
  document.getElementById("prof_add_loc").addEventListener("click", () => addLocation("prof_new_loc"));

  // Add store helpers
  function addStore(loc, inputId) {
    const val = document.getElementById(inputId).value.trim();
    if (!val || !loc) return;
    const p = activeProf();
    const list = p.location_stores[loc] || [];
    if (!list.includes(val)) {
      list.push(val);
      p.location_stores[loc] = list;
      saveState(state);
    }
    document.getElementById(inputId).value = "";
    syncDropdowns();
    if (document.getElementById("exp_location").value === loc) {
      document.getElementById("exp_store").value = val;
    }
  }
  document.getElementById("add_store").addEventListener("click", () =>
    addStore(document.getElementById("exp_location").value, "new_store")
  );
  document.getElementById("prof_add_store").addEventListener("click", () =>
    addStore(document.getElementById("prof_store_loc_sel").value, "prof_new_store")
  );

  // Profiles tab actions
  document.getElementById("active_profile_sel").addEventListener("change", (e) => {
    const nm = e.target.value;
    if (nm && state.profiles[nm] && nm !== state.active_profile) {
      state.active_profile = nm;
      saveState(state);
      renderAll();
    }
  });

  document.getElementById("save_prof_tz").addEventListener("click", () => {
    const tzVal = document.getElementById("prof_tz").value.trim();
    if (!isValidTimeZone(tzVal)) {
      showToast("Invalid IANA timezone.", "error");
      return;
    }
    activeProf().tz = tzVal;
    saveState(state);
    renderAll();
    showToast(`Saved timezone: ${tzVal}`);
  });

  document.getElementById("show_archived_locs").addEventListener("change", syncDropdowns);

  document.getElementById("prof_archive_loc").addEventListener("click", () => {
    const loc = document.getElementById("prof_loc_action_sel").value;
    if (!loc) return;
    const p = activeProf();
    p.locations = p.locations.filter((l) => l !== loc);
    if (!p.archived_locations.includes(loc)) p.archived_locations.push(loc);
    if (p.last_location === loc) p.last_location = p.locations[0] || "";
    saveState(state);
    syncDropdowns();
    showToast(`Archived location (stores kept): ${loc}`);
  });

  document.getElementById("prof_unarchive_loc").addEventListener("click", () => {
    const loc = document.getElementById("prof_unarchive_sel").value;
    if (!loc) return;
    const p = activeProf();
    p.archived_locations = p.archived_locations.filter((l) => l !== loc);
    if (!p.locations.includes(loc)) p.locations.push(loc);
    saveState(state);
    syncDropdowns();
    showToast(`Unarchived location: ${loc}`);
  });

  document.getElementById("prof_delete_loc").addEventListener("click", () => {
    const loc = document.getElementById("prof_loc_action_sel").value;
    if (!loc) return;
    const p = activeProf();
    if (p.locations.length <= 1) {
      showToast("Keep at least one active location in the profile.", "warning");
      return;
    }
    p.locations = p.locations.filter((l) => l !== loc);
    delete p.location_stores[loc];
    if (p.last_location === loc) p.last_location = p.locations[0] || "";
    saveState(state);
    syncDropdowns();
    showToast(`Deleted location: ${loc}`);
  });

  document.getElementById("prof_store_loc_sel").addEventListener("change", syncDropdowns);

  document.getElementById("prof_delete_store").addEventListener("click", () => {
    const loc = document.getElementById("prof_store_loc_sel").value;
    const st = document.getElementById("prof_del_store_sel").value;
    if (!loc || !st) return;
    const p = activeProf();
    p.location_stores[loc] = (p.location_stores[loc] || []).filter((s) => s !== st);
    saveState(state);
    syncDropdowns();
    showToast(`Deleted store: ${st}`);
  });

  document.getElementById("create_profile").addEventListener("click", () => {
    const nm = document.getElementById("new_prof_name").value.trim();
    const cur = (document.getElementById("new_prof_cur").value.trim() || "AUD").toUpperCase();
    let tzv = document.getElementById("new_prof_tz").value.trim() || "UTC";
    if (!nm) { showToast("Enter a profile name.", "error"); return; }
    if (state.profiles[nm]) { showToast("Profile already exists.", "error"); return; }
    if (!isValidTimeZone(tzv)) tzv = "UTC";
    state.profiles[nm] = normalizeProfile({
      currency: cur,
      tz: tzv,
      locations: ["General"],
      location_stores: { "General": [] }
    }, state.default_theme);
    state.active_profile = nm;
    saveState(state);
    document.getElementById("new_prof_name").value = "";
    renderAll();
    showToast(`Created profile: ${nm}`);
  });

  // Save Expense
  document.getElementById("save_expense").addEventListener("click", () => {
    if (!canSaveNow()) return;
    const amt = parseFloat(document.getElementById("exp_amount").value);
    if (!Number.isFinite(amt) || amt <= 0) {
      showToast("Enter a positive amount.", "error");
      return;
    }
    const p = activeProf();
    const useCustom = document.getElementById("exp_custom_dt").checked;
    const tsUtc = buildUtcTimestamp(
      useCustom,
      document.getElementById("exp_date").value,
      document.getElementById("exp_time").value,
      p.tz
    );
    const row = {
      id: makeId(),
      occurred_at_utc: tsUtc,
      profile: activeProfName(),
      type: "expense",
      amount: Math.round(amt * 100) / 100,
      reason: document.getElementById("exp_reason").value || "",
      store: document.getElementById("exp_store").value || "",
      location: document.getElementById("exp_location").value || "",
      notes: document.getElementById("exp_notes").value.trim()
    };
    txs.push(row);
    saveTx(txs);
    document.getElementById("exp_amount").value = "";
    document.getElementById("exp_notes").value = "";
    document.getElementById("exp_custom_dt").checked = false;
    document.getElementById("exp_dt_wrap").style.display = "none";
    renderPendingBadge();
    showToast("Expense saved (UTC).");
  });

  // Save Money
  document.getElementById("save_money").addEventListener("click", () => {
    if (!canSaveNow()) return;
    const amt = parseFloat(document.getElementById("add_amount").value);
    if (!Number.isFinite(amt) || amt <= 0) {
      showToast("Enter a positive amount.", "error");
      return;
    }
    const p = activeProf();
    const useCustom = document.getElementById("add_custom_dt").checked;
    const tsUtc = buildUtcTimestamp(
      useCustom,
      document.getElementById("add_date").value,
      document.getElementById("add_time").value,
      p.tz
    );
    const row = {
      id: makeId(),
      occurred_at_utc: tsUtc,
      profile: activeProfName(),
      type: "add",
      amount: Math.round(amt * 100) / 100,
      reason: document.getElementById("add_reason").value || "",
      store: "",
      location: "",
      notes: document.getElementById("add_notes").value.trim()
    };
    txs.push(row);
    saveTx(txs);
    document.getElementById("add_amount").value = "";
    document.getElementById("add_notes").value = "";
    document.getElementById("add_custom_dt").checked = false;
    document.getElementById("add_dt_wrap").style.display = "none";
    renderPendingBadge();
    showToast("Money added (UTC).");
  });

  // Data tab controls
  ["spent_period", "graph_interval", "graph_timeframe"].forEach((id) => {
    document.getElementById(id).addEventListener("change", renderDataTab);
  });

  document.getElementById("undo_last").addEventListener("click", () => {
    if (!canSaveNow()) return;
    const rows = getActiveProfTx();
    if (rows.length === 0) { showToast("Nothing to undo.", "warning"); return; }
    const target = rows[rows.length - 1];
    txs = txs.filter((r) => r.id !== target.id);
    exportedIds.delete(target.id);
    saveTx(txs);
    saveExportedSet(exportedIds);
    renderDataTab();
    showToast(`Undid ${target.type} (${target.amountNum.toFixed(2)} ${target.reason}).`);
  });

  document.getElementById("export_csv").addEventListener("click", () => {
    const csv = toCsv(txs);
    const blob = new Blob([csv], { type: "text/csv;charset=utf-8;" });
    const url = URL.createObjectURL(blob);
    const a = document.createElement("a");
    const today = new Date().toISOString().slice(0, 10).replace(/-/g, "");
    a.href = url;
    a.download = `cashmaster_utc_${today}.csv`;
    document.body.appendChild(a);
    a.click();
    document.body.removeChild(a);
    URL.revokeObjectURL(url);

    // Mark all currently exported transactions so pending counter resets to 0
    for (const r of txs) exportedIds.add(r.id);
    saveExportedSet(exportedIds);
    const stamp = getTzParts(new Date(), activeProf().tz || "UTC").display;
    localStorage.setItem(STORAGE_LAST_EXPORT, stamp);
    renderPendingBadge();
    showToast(`Exported ${txs.length} row${txs.length === 1 ? "" : "s"} to CSV.`);
  });

  document.getElementById("import_csv").addEventListener("change", (e) => {
    const file = e.target.files[0];
    if (!file) return;
    const reader = new FileReader();
    reader.onload = () => {
      const incoming = parseCsv(String(reader.result || ""));
      const existingIds = new Set(txs.map((r) => r.id));
      let added = 0;
      for (const row of incoming) {
        if (!existingIds.has(row.id)) {
          txs.push(row);
          existingIds.add(row.id);
          // Imported rows are already backed up in CSV, so mark exported
          exportedIds.add(row.id);
          added++;
        }
      }
      saveTx(txs);
      saveExportedSet(exportedIds);
      e.target.value = "";
      renderDataTab();
      showToast(`Imported ${added} new row${added === 1 ? "" : "s"} (${txs.length} total).`);
    };
    reader.readAsText(file);
  });

  // Theme controls
  ["bg", "card", "accent", "button", "text"].forEach((k) => {
    const textEl = document.getElementById("hex_" + k);
    const pickEl = document.getElementById("pick_" + k);
    textEl.addEventListener("input", () => {
      const th = liveThemeFromInputs();
      applyTheme(th);
      if (/^#[0-9A-Fa-f]{6}$/.test(textEl.value.trim())) {
        pickEl.value = textEl.value.trim().toLowerCase();
      }
    });
    pickEl.addEventListener("input", () => {
      textEl.value = pickEl.value.toLowerCase();
      applyTheme(liveThemeFromInputs());
    });
  });

  document.getElementById("save_profile_theme").addEventListener("click", () => {
    activeProf().theme = liveThemeFromInputs();
    saveState(state);
    showToast("Saved theme for profile.");
  });

  document.getElementById("set_default_theme").addEventListener("click", () => {
    const th = liveThemeFromInputs();
    state.default_theme = th;
    activeProf().theme = th;
    saveState(state);
    showToast("Saved as default launch theme.");
  });

  document.getElementById("reset_theme").addEventListener("click", () => {
    state.default_theme = Object.assign({}, DEFAULT_THEME);
    activeProf().theme = Object.assign({}, DEFAULT_THEME);
    saveState(state);
    syncThemeInputs(DEFAULT_THEME);
    showToast("Reset to built-in theme.");
  });

  document.getElementById("png_upload").addEventListener("change", (e) => {
    const file = e.target.files[0];
    if (!file) return;
    const reader = new FileReader();
    reader.onload = () => {
      activeProf().logo_data = String(reader.result || "");
      saveState(state);
      renderBanner();
      e.target.value = "";
      showToast("Updated profile PNG.");
    };
    reader.readAsDataURL(file);
  });

  document.getElementById("clear_png").addEventListener("click", () => {
    activeProf().logo_data = "";
    saveState(state);
    renderBanner();
    showToast("Removed profile PNG.");
  });

  window.addEventListener("resize", () => {
    if (document.getElementById("tab-data").classList.contains("active")) {
      renderDataTab();
    }
  });

  // Register Service Worker for offline PWA
  if ("serviceWorker" in navigator) {
    navigator.serviceWorker.register("./sw.js").catch(() => {});
  }

  renderAll();
})();
