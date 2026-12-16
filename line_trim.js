/*
 * LINE trim for Loon (binary-body-mode)
 * Edits LINE's thrift (compact protocol) replies on legy-*.line-apps.com:
 *   /S4      getConfigurations  -> turns off Home feed, News tab, Agent i, Wallet extras
 *   /WALLET4 getModuleLayoutV3  -> Wallet "mini-tab" keeps only MyMini (favorites + recent)
 *   GetModulesByPageId -> remove Home feed modules from unary gRPC replies
 * Any other method, or any parse error, passes the response through untouched.
 * Settings come from the plugin's [Argument] section.
 * Optional local log page at http://line-trim.invalid/ (records stay on the phone).
 * Built against LINE iOS 26.19.0.
 */

// ---------- settings (plugin [Argument] -> $argument) ----------
const DEFAULTS = { hideHomeFeed: true, hideNewsTab: true, disableAgentI: true, trimWallet: true, disableAiFriends: true, hideChatBanner: true, hideAlbumAds: true, hideCalendarAds: true, logPage: false, logLevel: "info" };
function readArgs() {
  const a = Object.assign({}, DEFAULTS);
  let src = typeof $argument !== "undefined" ? $argument : null;
  if (typeof src === "string") {
    try { src = JSON.parse(src); } catch (e) {
      const o = {}; src.split("&").forEach((p) => { const i = p.indexOf("="); if (i > 0) o[decodeURIComponent(p.slice(0, i))] = decodeURIComponent(p.slice(i + 1)); }); src = o;
    }
  }
  if (src && typeof src === "object") for (const k in DEFAULTS) if (src[k] !== undefined && src[k] !== null && src[k] !== "") a[k] = src[k];
  for (const k of ["hideHomeFeed", "hideNewsTab", "disableAgentI", "trimWallet", "disableAiFriends", "hideChatBanner", "hideAlbumAds", "hideCalendarAds", "logPage"]) a[k] = a[k] === true || a[k] === "true" || a[k] === 1 || a[k] === "1";
  return a;
}
const ARGS = readArgs();
const LEVELS = { debug: 0, info: 1, error: 2, off: 3 };
function log(level, msg) { if ((LEVELS[level] ?? 1) >= (LEVELS[ARGS.logLevel] ?? 1)) console.log("[LINE trim] " + msg); }

// ---------- edits, grouped by setting ----------
const OFF = "N";
const off = (o) => { o.enabled = false; return o; };
const GROUPS = {
  // 1. Home tab feed (the feed only arrives through GCS; v2 recommendations kept off)
  hideHomeFeed: {
    set: {
      "function.hometab.gcs.enabled": OFF,
      "function.hometab.v2.recommendation.enabled": OFF,
      "function.hometab.v2.recommendation.displaymode": "HIDE",
      "function.hometab.v2.recommendation.displayflex": OFF,
      "function.hometab.recommendation.floating.enabled": OFF,
      "function.hometab.hometab.recommendation.gnbbadge.enabled": OFF,
      "function.lad.home_is_lgfp": OFF,
      "function.lad.container_tracker_home": OFF,
      "function.hometab.ads.displayrate": "0",
    },
  },
  disableAiFriends: {
    set: {
      "function.ai.character.display_button": OFF,
      "function.ai.character.v2.enabled": OFF,
      "function.ai.character.moment.enabled": OFF,
      "function.ai.character.native_migration_v1.update_pop_up": OFF,
    },
  },
  hideChatBanner: {
    set: {
      "function.chattab.talkhead": OFF,
      "function.chattab.smartch.prefetch.enabled": OFF,
      "function.chattab.smartch.fixed_display": OFF,
      "function.chattab.smartch.larger_smartch.enabled": OFF,
    },
  },
  hideAlbumAds: { set: { "function.album.ad.enabled": OFF, "function.moa.album.ad.enabled": OFF } },
  hideCalendarAds: { set: { "function.calendar.ad.enable": OFF } },
  // 2. News tab
  hideNewsTab: {
    set: {
      "main_tab.newstab": OFF,
      "main_tab.newstab.log": OFF,
      "function.maintab.newstab.ipad": OFF,
      "function.maintab.newstab.iab_search_bar": OFF,
      "function.maintab.newstab.tooltip.profile.enabled": OFF,
      "function.maintab.newsrowtab.enable": OFF,
      "function.search.portal_search_rolling_keyword.enabled": OFF,
    },
  },
  // 3. Agent i (Yahoo! AI agent)
  disableAgentI: {
    set: {
      "function.ai.agenti.enabled": OFF,
      "function.ai.service.subscription.agenti.enabled": OFF,
      "function.search.line_ai_entry.enabled": OFF,
      "function.chattab.searchbar.enabled": OFF,
      "function.ai.mention.enabled": OFF,
      "function.ai.mention.agenti.mid": "",
      "function.commercetab.topnavi.agenti.url": "",
      "function.premium.common.home_url.agenti_plus": "",
    },
  },
  // 4. Wallet tab: only MyMini (mini app favorites + recently used)
  trimWallet: {
    set: {
      "function.minitab.module.layout.api.enabled": OFF,
      "function.minitab.module.order": "MyMini",
      "function.minitab.campaign.enabled": OFF,
      "function.wallet.jp.campaign.enabled": OFF,
      "function.wallet.v3.module.order.tab.wallet": "",
      "function.wallet.module.order": "",
      "function.wallet.notification_center.enabled": OFF,
      "function.liff.wallettab_mini_tooltip": OFF,
      "function.lad.wallet_is_lgfp": OFF,
      "function.lad.wallet_videoplayer": OFF,
      "function.lad.container_tracker_wallet": OFF,
    },
    json: {
      "function.wallet.minitab.switching": (o) => { o.moduleOrder = "MyMini"; return o; },
      "function.minitab.common.tutorial": off,
      "function.wallet.common.tutorial": off,
      "function.wallet.jp.v3.quickmenu.coachmark": off,
    },
  },
};
const WALLET_KEEP = /^MyMini/; // MyMini2 = favorites + recently used mini apps

// Build the active edit tables from the enabled groups
const CONFIG_SET = {}, CONFIG_JSON = {};
for (const g in GROUPS) if (ARGS[g]) { Object.assign(CONFIG_SET, GROUPS[g].set || {}); Object.assign(CONFIG_JSON, GROUPS[g].json || {}); }
const HANDLED = { getConfigurations: true, getModuleLayoutV3: true };

// ---------- UTF-8 (no TextEncoder in some JSC builds) ----------
function u8dec(b) {
  let s = "", i = 0;
  while (i < b.length) {
    let c = b[i++];
    if (c >= 0xf0) { c = ((c & 7) << 18) | ((b[i++] & 63) << 12) | ((b[i++] & 63) << 6) | (b[i++] & 63); c -= 0x10000; s += String.fromCharCode(0xd800 + (c >> 10), 0xdc00 + (c & 1023)); }
    else if (c >= 0xe0) s += String.fromCharCode(((c & 15) << 12) | ((b[i++] & 63) << 6) | (b[i++] & 63));
    else if (c >= 0xc0) s += String.fromCharCode(((c & 31) << 6) | (b[i++] & 63));
    else s += String.fromCharCode(c);
  }
  return s;
}
function u8enc(s) {
  const a = [];
  for (let i = 0; i < s.length; i++) {
    let c = s.charCodeAt(i);
    if (c >= 0xd800 && c < 0xdc00 && i + 1 < s.length) { c = 0x10000 + ((c - 0xd800) << 10) + (s.charCodeAt(++i) - 0xdc00); }
    if (c < 0x80) a.push(c);
    else if (c < 0x800) a.push(0xc0 | (c >> 6), 0x80 | (c & 63));
    else if (c < 0x10000) a.push(0xe0 | (c >> 12), 0x80 | ((c >> 6) & 63), 0x80 | (c & 63));
    else a.push(0xf0 | (c >> 18), 0x80 | ((c >> 12) & 63), 0x80 | ((c >> 6) & 63), 0x80 | (c & 63));
  }
  return Uint8Array.from(a);
}

// ---------- Thrift compact codec (ints kept as raw varint bytes; no BigInt) ----------
const TRUE = 1, FALSE = 2, BYTE = 3, I16 = 4, I32 = 5, I64 = 6, DOUBLE = 7, BIN = 8, LIST = 9, SET = 10, MAP = 11, STRUCT = 12;
function Rd(b) { this.b = b; this.i = 0; }
Rd.prototype.u8 = function () { if (this.i >= this.b.length) throw "eof"; return this.b[this.i++]; };
Rd.prototype.vraw = function () { const s = this.i; while (this.u8() & 0x80); return this.b.subarray(s, this.i); };
Rd.prototype.vnum = function () { let r = 0, m = 1, c; do { c = this.u8(); r += (c & 0x7f) * m; m *= 128; } while (c & 0x80); return r; };
Rd.prototype.take = function (n) { if (this.i + n > this.b.length) throw "eof"; const v = this.b.subarray(this.i, this.i + n); this.i += n; return v; };
function rv(r, t) {
  switch (t) {
    case BYTE: return r.u8();
    case I16: case I32: case I64: return r.vraw();
    case DOUBLE: return r.take(8);
    case BIN: return r.take(r.vnum());
    case LIST: case SET: {
      const h = r.u8(), et = h & 15; let n = h >> 4; if (n === 15) n = r.vnum();
      const a = []; for (let k = 0; k < n; k++) a.push(et === TRUE || et === FALSE ? r.u8() === 1 : rv(r, et));
      return { et: et, a: a };
    }
    case MAP: {
      const n = r.vnum(); if (!n) return { kt: 0, vt: 0, e: [] };
      const kv = r.u8(), kt = kv >> 4, vt = kv & 15, e = [];
      for (let k = 0; k < n; k++) e.push([rv(r, kt), rv(r, vt)]);
      return { kt: kt, vt: vt, e: e };
    }
    case STRUCT: return rs(r);
  }
  throw "type " + t;
}
function rs(r) {
  const f = []; let last = 0;
  for (;;) {
    const h = r.u8(); if (h === 0) break;
    const t = h & 15, d = h >> 4; let id;
    if (d) id = last + d; else { const z = r.vnum(); id = (z % 2) ? -(z + 1) / 2 : z / 2; }
    last = id;
    f.push({ id: id, t: t, v: (t === TRUE || t === FALSE) ? t === TRUE : rv(r, t) });
  }
  return f;
}
function Wr() { this.p = []; this.n = 0; }
Wr.prototype.u8 = function (x) { this.p.push([x]); this.n++; };
Wr.prototype.raw = function (u) { this.p.push(u); this.n += u.length; };
Wr.prototype.vnum = function (x) { const a = []; do { let c = x % 128; x = Math.floor(x / 128); if (x) c |= 0x80; a.push(c); } while (x); this.raw(a); };
Wr.prototype.out = function () { const o = new Uint8Array(this.n); let i = 0; for (const u of this.p) { o.set(u, i); i += u.length; } return o; };
function wv(w, t, v) {
  switch (t) {
    case BYTE: return w.u8(v);
    case I16: case I32: case I64: case DOUBLE: return w.raw(v);
    case BIN: w.vnum(v.length); return w.raw(v);
    case LIST: case SET: {
      const n = v.a.length; if (n < 15) w.u8((n << 4) | v.et); else { w.u8(0xf0 | v.et); w.vnum(n); }
      for (const x of v.a) { if (v.et === TRUE || v.et === FALSE) w.u8(x ? 1 : 2); else wv(w, v.et, x); }
      return;
    }
    case MAP: {
      w.vnum(v.e.length); if (!v.e.length) return;
      w.u8((v.kt << 4) | v.vt); for (const kv of v.e) { wv(w, v.kt, kv[0]); wv(w, v.vt, kv[1]); }
      return;
    }
    case STRUCT: return ws(w, v);
  }
}
function ws(w, f) {
  let last = 0;
  for (const x of f) {
    const isB = x.t === TRUE || x.t === FALSE, bt = isB ? (x.v ? TRUE : FALSE) : x.t, d = x.id - last;
    if (d > 0 && d <= 15) w.u8((d << 4) | bt); else { w.u8(bt); w.vnum(x.id >= 0 ? x.id * 2 : -x.id * 2 - 1); }
    last = x.id;
    if (!isB) wv(w, x.t, x.v);
  }
  w.u8(0);
}
function readMsg(b) {
  const r = new Rd(b);
  if (r.u8() !== 0x82) throw "not compact";
  const vt = r.u8(), seq = r.vraw(), name = u8dec(r.take(r.vnum()));
  const body = rs(r);
  return { vt: vt, seq: seq, name: name, body: body, rest: b.subarray(r.i) };
}
function writeMsg(m) {
  const w = new Wr(); w.u8(0x82); w.u8(m.vt); w.raw(m.seq);
  const nb = u8enc(m.name); w.vnum(nb.length); w.raw(nb);
  ws(w, m.body); w.raw(m.rest);
  return w.out();
}
const success = (m) => { for (const f of m.body) if (f.id === 0 && f.t === STRUCT) return f.v; return null; };

// ---------- patches ----------
function patchConfig(m) {
  const res = success(m); if (!res) return 0;
  let n = 0;
  const seen = {};
  for (const f of res) {
    if (f.t !== MAP || f.v.kt !== BIN || f.v.vt !== BIN) continue;
    for (const kv of f.v.e) {
      const k = u8dec(kv[0]);
      if (Object.prototype.hasOwnProperty.call(CONFIG_SET, k)) { seen[k] = 1; kv[1] = u8enc(CONFIG_SET[k]); n++; log("debug", "  " + k + " = " + CONFIG_SET[k]); }
      else if (CONFIG_JSON[k]) {
        seen[k] = 1;
        try { kv[1] = u8enc(JSON.stringify(CONFIG_JSON[k](JSON.parse(u8dec(kv[1]))))); n++; } catch (e) { }
      }
    }
  }
  // keys we wanted to change that the server no longer sends (LINE renamed or removed them)
  RUN.missing = Object.keys(CONFIG_SET).concat(Object.keys(CONFIG_JSON)).filter((k) => !seen[k]);
  return n;
}
function patchWalletLayout(m) {
  const res = success(m); if (!res) return 0;
  let n = 0;
  for (const top of res) {
    if (top.t !== STRUCT) continue;
    for (const f of top.v) {
      if (f.t !== LIST || f.v.et !== STRUCT) continue;
      const before = f.v.a.length;
      f.v.a = f.v.a.filter((mod) => mod.some((x) => x.id === 1 && x.t === BIN && WALLET_KEEP.test(u8dec(x.v))));
      n += before - f.v.a.length;
    }
  }
  return n;
}

// GCS shares its page endpoint with Commerce. Copy retained protobuf fields
// byte-for-byte. Only inspect the module ID (field 2) of repeated field 1.
function scanProto(b, visit) {
  const r = new Rd(b);
  while (r.i < b.length) {
    const start = r.i, tag = r.vnum();
    if (!(tag >= 8 && tag <= 0xffffffff)) throw Error("Invalid protobuf tag");
    let value = null;
    switch (tag & 7) {
      case 0: r.vraw(); break;
      case 1: r.take(8); break;
      case 2: value = r.take(r.vnum()); break;
      case 5: r.take(4); break;
      default: throw Error("Unknown protobuf wire type");
    }
    visit(tag, value, start, r.i);
  }
}
function trimHomePage(b, byCursor) {
  // Only a single uncompressed gRPC data frame is supported.
  if (b.length < 5 || b[0] !== 0 ||
      new DataView(b.buffer, b.byteOffset, 5).getUint32(1) !== b.length - 5) return null;
  const page = b.subarray(5), w = new Wr();
  w.raw(new Uint8Array(5));
  let edits = 0, keepFrom = 0;
  scanProto(page, (tag, moduleBytes, start, end) => {
    // Next cursor is field 6 on the first page and field 3 on later pages.
    // Field 3 on the initial page is a separate identifier. Preserve it.
    if (tag === (byCursor ? 26 : 50) && moduleBytes.length <= 4096 &&
        /^lastModuleIndex:.*\bHOME_FEED(?:_AUTO)?:/.test(u8dec(moduleBytes))) {
      w.raw(page.subarray(keepFrom, start));
      keepFrom = end;
      edits++;
      return;
    }
    if (tag !== 10) return;
    let id = "";
    scanProto(moduleBytes, (key, value) => {
      if (key === 18 && value.length <= 512) id = u8dec(value);
    });
    if (!/^(home-feed-module_|linenews_news-breaking-topics$|home-activity-module_home-activity-ai-module$)/.test(id)) return;
    w.raw(page.subarray(keepFrom, start));
    keepFrom = end;
    edits++;
  });
  if (!edits) return null;
  w.raw(page.subarray(keepFrom));
  const body = w.out();
  new DataView(body.buffer).setUint32(1, body.length - 5);
  return { body, edits };
}

// ---------- local log (stored on the phone only, off unless logPage is on) ----------
const SCRIPT_VERSION = "1.4.1";
const LOG_KEY = "line-trim.logs.v1";
const NOTICE_KEY = "line-trim.notice.v1";
const LOG_LIMIT = 200;
const PAGE_URL = "http://line-trim.invalid/";
const LOCAL_RE = /^http:\/\/line-trim\.invalid(?::80)?(\/[^#]*)?$/;
const RUN = { missing: null };

const OUTCOMES = {
  modified: "Edited", unchanged: "Nothing to change", unhandled: "Other method",
  not_thrift: "Not Thrift", string_body: "Binary mode off", error: "Error, passed through",
};
const ALL_KEYS = (() => {
  const k = {};
  for (const g in GROUPS) { for (const x in GROUPS[g].set || {}) k[x] = 1; for (const x in GROUPS[g].json || {}) k[x] = 1; }
  return k;
})();
const store = {
  ok: typeof $persistentStore !== "undefined" && $persistentStore && typeof $persistentStore.read === "function",
  read(key) { try { return this.ok ? $persistentStore.read(key) : null; } catch (e) { return null; } },
  write(val, key) { try { return this.ok ? $persistentStore.write(val, key) === true : false; } catch (e) { return false; } },
};
const int = (v, max) => (Number.isSafeInteger(v) && v >= 0 && v <= (max || 1e9) ? v : 0);
const ver = (v) => (typeof v === "string" && /^\d{1,3}(\.\d{1,3}){1,3}$/.test(v) ? v : "");

// Re-project every record through an allowlist, on write and on read, so the page and the export
// can only ever contain these fields: no bodies, tokens, user IDs, or arbitrary strings.
function safeEvent(e) {
  if (!e || typeof e !== "object" || !OUTCOMES[e.outcome]) return null;
  const r = {
    time: typeof e.time === "string" && /^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}:\d{2}\.\d{3}Z$/.test(e.time) ? e.time : "",
    outcome: e.outcome,
    endpoint: e.endpoint === "GCS" || e.endpoint === "S4" || e.endpoint === "WALLET4" ? e.endpoint : "other",
    method: typeof e.method === "string" && /^[A-Za-z0-9_]{1,64}$/.test(e.method) ? e.method : "",
    edits: int(e.edits, 100000),
    size_in: int(e.size_in, 64 * 1024 * 1024), size_out: int(e.size_out, 64 * 1024 * 1024),
    line: ver(e.line), ios: ver(e.ios), script: ver(e.script),
    groups: {},
  };
  for (const g in GROUPS) if (e.groups && typeof e.groups[g] === "boolean") r.groups[g] = e.groups[g];
  if (Array.isArray(e.missing)) r.missing = e.missing.filter((k) => ALL_KEYS[k] === 1).slice(0, 80);
  if (typeof e.error === "string" && /^[A-Za-z][A-Za-z0-9 _.:-]{0,59}$/.test(e.error)) r.error = e.error;
  return r;
}
function emptyLog() { return { events: [], unhandled: {}, evicted: 0 }; }
function readLog() {
  const raw = store.read(LOG_KEY);
  if (!raw) return emptyLog();
  try {
    const v = JSON.parse(raw), out = emptyLog();
    if (Array.isArray(v.events)) out.events = v.events.map(safeEvent).filter(Boolean).slice(-LOG_LIMIT);
    if (v.unhandled && typeof v.unhandled === "object")
      for (const k in v.unhandled) if (/^[A-Za-z0-9_]{1,64}$/.test(k) && Object.keys(out.unhandled).length < 40) out.unhandled[k] = int(v.unhandled[k]);
    out.evicted = int(v.evicted);
    return out;
  } catch (e) { return emptyLog(); }
}
function saveLog(st) { return store.write(JSON.stringify(st), LOG_KEY); }
function clearLog() { const raw = store.read(LOG_KEY); if (raw && raw !== JSON.stringify(emptyLog())) saveLog(emptyLog()); }
function record(ev) {
  if (!ARGS.logPage) return;
  try {
    const st = readLog();
    if (ev.outcome === "unhandled") {
      // frequent methods like noop/sync are counted, not stored as records
      const k = /^[A-Za-z0-9_]{1,64}$/.test(ev.method || "") ? ev.method : "unknown";
      if (st.unhandled[k] !== undefined || Object.keys(st.unhandled).length < 40) st.unhandled[k] = (st.unhandled[k] || 0) + 1;
    } else {
      const s = safeEvent(ev); if (!s) return;
      st.events.push(s);
      while (st.events.length > LOG_LIMIT) { st.events.shift(); st.evicted++; }
    }
    saveLog(st);
  } catch (e) { /* logging must never affect the rewrite */ }
}
// Clear stored records once the switch is turned off; notify once when it is turned on.
function syncLogSwitch(manual) {
  if (!ARGS.logPage) { clearLog(); if (store.read(NOTICE_KEY) === "on") store.write("off", NOTICE_KEY); }
  if (typeof $notification === "undefined" || !$notification || typeof $notification.post !== "function") return;
  const fresh = ARGS.logPage && store.read(NOTICE_KEY) !== "on";
  if (!manual && !fresh) return;
  if (ARGS.logPage) store.write("on", NOTICE_KEY);
  $notification.post("LINE Trim", ARGS.logPage ? "Log is on" : "Log is off",
    ARGS.logPage ? "Tap to open the log page. Reopen LINE to record a launch." : "Tap to open the log page. Turn on \"Record log page\" in the plugin to start recording.",
    { openUrl: PAGE_URL });
}
function newEvent(url, body) {
  const h = (typeof $request !== "undefined" && $request && $request.headers) || {};
  const get = (n) => { const k = Object.keys(h).find((x) => x.toLowerCase() === n); return k ? String(h[k]) : ""; };
  const app = get("x-line-application").split("\t");
  const groups = {}; for (const g in GROUPS) groups[g] = !!ARGS[g];
  return {
    time: new Date().toISOString(),
    endpoint: /\/WALLET4(\?|$)/.test(url) ? "WALLET4" : /\/S4(\?|$)/.test(url) ? "S4" : "other",
    size_in: body && body.length ? body.length : 0, line: app[1] || "", ios: app[3] || "", script: SCRIPT_VERSION, groups,
  };
}

// ---------- the page ----------
function esc(v) { return String(v).replace(/[&<>"']/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[c])); }
function localTime(iso) {
  const t = Date.parse(iso); if (!Number.isFinite(t)) return "unknown time";
  const d = new Date(t - new Date(t).getTimezoneOffset() * 60000);
  return d.toISOString().slice(5, 19).replace("T", " ");
}
const LABELS = { hideHomeFeed: "Home feed", hideNewsTab: "News tab", disableAgentI: "Agent i", trimWallet: "Wallet", disableAiFriends: "AI Friends", hideChatBanner: "Chat banner", hideAlbumAds: "Album ads", hideCalendarAds: "Calendar ads" };
function renderPage(st, notice) {
  const ev = st.events;
  const edits = ev.reduce((a, e) => a + e.edits, 0);
  const problems = ev.filter((e) => e.outcome === "error" || e.outcome === "string_body" || e.outcome === "not_thrift").length;
  const lastCfg = ev.slice().reverse().find((e) => e.method === "getConfigurations" && e.missing);
  const missing = lastCfg ? lastCfg.missing : null;
  const rows = ev.slice(-20).reverse().map((e) => {
    const bad = e.outcome === "error" || e.outcome === "string_body" || e.outcome === "not_thrift";
    const on = Object.keys(LABELS).filter((g) => e.groups[g]).map((g) => LABELS[g]).join(", ") || "none";
    return '<article class="rec"><div class="rh"><time>' + esc(localTime(e.time)) + '</time><span class="tag' + (bad ? " bad" : e.outcome === "modified" ? " ok" : "") + '">' + esc(OUTCOMES[e.outcome]) + "</span></div>" +
      '<p class="mono">/' + esc(e.endpoint) + (e.method ? " · " + esc(e.method) : "") + "</p>" +
      '<p class="meta">' + (e.outcome === "modified" ? esc(e.edits) + " edits · " : "") + esc(e.size_in) + " → " + esc(e.size_out || e.size_in) + " bytes" +
      (e.line ? " · LINE " + esc(e.line) : "") + (e.error ? " · " + esc(e.error) : "") + "</p>" +
      '<p class="meta">Switches on: ' + esc(on) + "</p></article>";
  }).join("");
  const unhandled = Object.keys(st.unhandled).sort((a, b) => st.unhandled[b] - st.unhandled[a])
    .map((k) => "<tr><td class=\"mono\">" + esc(k) + "</td><td>" + esc(st.unhandled[k]) + "</td></tr>").join("");
  const status = ARGS.logPage ? '<span class="pill on">● Recording</span>' : '<span class="pill">○ Off</span>';
  return `<!doctype html><html lang="en"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><meta name="color-scheme" content="light dark"><title>LINE Trim log</title>
<style>
:root{color-scheme:light dark;--bg:#f5f7f6;--panel:#fff;--text:#1d2420;--muted:#6b746f;--line:#e4e9e6;--accent:#06c755;--soft:#e9f9ef;--bad:#c23a3a;--badsoft:#fdeeee}
@media (prefers-color-scheme:dark){:root{--bg:#111513;--panel:#1b201d;--text:#e8ede9;--muted:#9aa49e;--line:#2a312d;--soft:#16301f;--badsoft:#3a1d1d}}
*{box-sizing:border-box}body{margin:0;background:var(--bg);color:var(--text);font:15px/1.5 -apple-system,system-ui,sans-serif}main{max-width:640px;margin:0 auto;padding:20px 16px 40px}
header{display:flex;align-items:center;justify-content:space-between;margin-bottom:16px}h1{font-size:22px;margin:0}.sub{color:var(--accent);font-weight:700;font-size:12px;letter-spacing:.08em}
.pill{font-size:13px;padding:4px 10px;border-radius:999px;background:var(--line);color:var(--muted)}.pill.on{background:var(--soft);color:var(--accent)}
.stats{display:grid;grid-template-columns:repeat(4,1fr);gap:8px;margin-bottom:12px}.stat{background:var(--panel);border:1px solid var(--line);border-radius:14px;padding:12px}.stat strong{display:block;font-size:22px}.stat span{font-size:12px;color:var(--muted)}
.panel{background:var(--panel);border:1px solid var(--line);border-radius:16px;padding:16px;margin-bottom:12px}h2{font-size:16px;margin:0 0 10px}h2 small{font-size:12px;color:var(--muted);font-weight:400}
.actions{display:grid;grid-template-columns:1fr 1fr;gap:8px}.actions a,.actions button{display:block;text-align:center;padding:11px;border-radius:12px;border:1px solid var(--line);background:var(--panel);color:var(--text);font:inherit;font-weight:600;text-decoration:none}
.actions .primary{background:var(--accent);border-color:var(--accent);color:#fff}form{grid-column:1/-1;margin:0}.actions button{width:100%;background:var(--badsoft);color:var(--bad);border-color:transparent}
.note{color:var(--muted);font-size:13px;margin:10px 0 0}.ok-msg{background:var(--soft);color:var(--accent);border-radius:12px;padding:10px 12px;margin-bottom:12px}
.rec{border-top:1px solid var(--line);padding:10px 0}.rec:first-of-type{border-top:0}.rh{display:flex;justify-content:space-between;color:var(--muted);font-size:13px}
.tag{font-weight:600}.tag.ok{color:var(--accent)}.tag.bad{color:var(--bad)}.mono{font:13px ui-monospace,Menlo,monospace;margin:4px 0;word-break:break-all}.meta{color:var(--muted);font-size:13px;margin:2px 0}
table{width:100%;border-collapse:collapse}td{padding:6px 0;border-top:1px solid var(--line)}td:last-child{text-align:right;color:var(--muted)}
.warn{color:var(--bad)}details summary{font-weight:600;cursor:pointer}.empty{color:var(--muted)}footer{text-align:center;color:var(--muted);font-size:12px}
@media (max-width:420px){.stats{grid-template-columns:repeat(2,1fr)}}
</style></head><body><main>
<header><div><div class="sub">LINE TRIM</div><h1>Log</h1></div>${status}</header>
${notice ? '<div class="ok-msg" role="status">' + esc(notice) + "</div>" : ""}
<section class="stats"><div class="stat"><strong>${ev.length}</strong><span>Records</span></div><div class="stat"><strong>${edits}</strong><span>Edits applied</span></div><div class="stat"><strong${problems ? ' class="warn"' : ""}>${problems}</strong><span>Problems</span></div><div class="stat"><strong${missing && missing.length ? ' class="warn"' : ""}>${missing ? missing.length : "–"}</strong><span>Missing keys</span></div></section>
<section class="panel"><h2>Manage</h2><div class="actions"><a class="primary" href="/export" download="line-trim.log">Export log</a><a href="/">Refresh</a><form method="post" action="/clear"><button type="submit">Clear records</button></form></div>
<p class="note">${ARGS.logPage ? "Each LINE launch adds a record. Export before turning the switch off: turning it off clears the records." : 'Recording is off. Turn on "Record log page" in the plugin settings, then reopen LINE.'}</p></section>
<section class="panel"><h2>Recent <small>last 20</small></h2>${rows || '<p class="empty">No records yet. ' + (ARGS.logPage ? "Force-quit and reopen LINE." : "Recording is off.") + "</p>"}</section>
<section class="panel"><h2>Missing keys <small>from the latest config</small></h2>${missing === null ? '<p class="empty">No config recorded yet.</p>' : missing.length ? '<p class="note warn" style="margin:0 0 8px">LINE no longer sends these keys, so the edit has no effect. They may have been renamed in a LINE update.</p>' + missing.map((k) => '<p class="mono">' + esc(k) + "</p>").join("") : '<p class="empty">None: every key line-trim edits is still present.</p>'}</section>
<section class="panel"><h2>Other methods seen <small>counted, not edited</small></h2>${unhandled ? "<table>" + unhandled + "</table>" : '<p class="empty">None yet.</p>'}</section>
<section class="panel"><details><summary>Privacy and scope</summary><p class="note">Records stay on this phone in Loon's storage, up to ${LOG_LIMIT}${st.evicted ? " (" + esc(st.evicted) + " older ones dropped)" : ""}. Each record keeps only: time, endpoint, Thrift method name, outcome, edit count, body sizes, LINE and iOS version numbers, and which switches were on. Response bodies, config values, tokens and account IDs are never stored. This page is generated by the plugin on the phone; line-trim.invalid is not a real website.</p></details></section>
<footer>Times are this phone's local time · LINE Trim ${SCRIPT_VERSION}</footer>
</main></body></html>`;
}
function servePage(m) {
  const path = (m[1] || "/").split("?")[0];
  const method = (($request && $request.method) || "GET").toUpperCase();
  const respond = (status, type, body, extra) => $done({ response: { status, headers: Object.assign({
    "Content-Type": type + "; charset=utf-8", "Cache-Control": "no-store", "X-Content-Type-Options": "nosniff", "Referrer-Policy": "no-referrer",
    "Content-Security-Policy": "default-src 'none'; style-src 'unsafe-inline'; form-action 'self'; frame-ancestors 'none'; base-uri 'none'",
  }, extra || {}), body } });
  try {
    syncLogSwitch(false);
    if (path === "/clear") {
      if (method !== "POST") return respond(405, "text/plain", "Use the Clear button on the log page.", { Allow: "POST" });
      const h = $request.headers || {}, k = Object.keys(h).find((x) => x.toLowerCase() === "origin"), o = k ? h[k] : "";
      if (o && o !== "null" && o !== "http://line-trim.invalid" && o !== "http://line-trim.invalid:80") return respond(403, "text/plain", "Clear from the log page.");
      saveLog(emptyLog());
      return respond(200, "text/html", renderPage(emptyLog(), "Records cleared." + (ARGS.logPage ? " Recording is still on." : "")));
    }
    const st = readLog();
    if (path === "/" && method === "GET") return respond(200, "text/html", renderPage(st));
    if (path === "/export" && method === "GET") {
      const head = { format: "line-trim-log", version: 1, script: SCRIPT_VERSION, exported: new Date().toISOString(), count: st.events.length, evicted: st.evicted, unhandled: st.unhandled };
      return respond(200, "text/plain", [head].concat(st.events).map((x) => JSON.stringify(x)).join("\n") + "\n", { "Content-Disposition": 'attachment; filename="line-trim.log"' });
    }
    return respond(404, "text/plain", "Not found.");
  } catch (e) { return respond(503, "text/plain", "Log storage is unavailable."); }
}

// ---------- entry ----------
(function () {
  const req = typeof $request !== "undefined" && $request ? $request : null;
  const res = typeof $response !== "undefined" && $response ? $response : null;
  const url = req && req.url ? String(req.url) : "";
  const local = LOCAL_RE.exec(url);
  if (local && !res) return servePage(local);
  if (!res) {
    // run from the "Open LINE Trim log" button (or by hand): post a notification that opens the page
    syncLogSwitch(true);
    log("info", "log page: " + PAGE_URL);
    return $done({});
  }
  let ev = null;
  const finish = (result, outcome, extra) => {
    if (ev) { Object.assign(ev, extra || {}); ev.outcome = outcome; record(ev); }
    return $done(result);
  };
  try {
    syncLogSwitch(false);
    let body = res.bodyBytes || res.body;
    ev = newEvent(url, body);
    log("debug", url + " body=" + (body ? (typeof body === "string" ? "string(" + body.length + ")" : "bytes(" + (body.length || body.byteLength) + ")") : "none"));
    if (!body) return finish({}, "unchanged");
    if (typeof body === "string") { log("error", "body is a string: binary_body_mode is not on for " + url); return finish({}, "string_body"); }
    if (!(body instanceof Uint8Array)) body = new Uint8Array(body);
    ev.size_in = body.length;
    if (/\/ext\/lgfp\/lad\/v2(?:\?|$)/.test(url)) {
      if (!ARGS.hideAlbumAds) return $done({});
      ev.method = "AlbumAds";
      const payload = JSON.parse(u8dec(body));
      let edits = 0;
      // Album list and end placements only. Leave other inventory intact.
      if (Array.isArray(payload.invs)) for (const inv of payload.invs) {
        if (!inv || !["l.YtJXzLH3fbc", "l.rrh6pX1M61Q"].includes(inv.adUnit) || !Array.isArray(inv.ads)) continue;
        edits += inv.ads.length;
        inv.ads = [];
      }
      if (!edits) return $done({});
      const clean = u8enc(JSON.stringify(payload));
      return finish({ body: clean }, "modified", { edits, size_out: clean.length });
    }
    const gcs = /\/line\.gcs\.GcsModuleService\/(GetModulesByPageId|GetModulesByCursor)(?:\?|$)/.exec(url);
    if (gcs) {
      ev.method = gcs[1];
      ev.endpoint = "GCS";
      const page = ARGS.hideHomeFeed && trimHomePage(body, ev.method === "GetModulesByCursor");
      if (!page) return finish({}, "unchanged");
      log("info", ev.method + ": removed " + page.edits + " Home fields");
      return finish({ body: page.body }, "modified", { edits: page.edits, size_out: page.body.length });
    }
    if (body[0] !== 0x82) { log("debug", "not Thrift compact, skipped: " + url); return finish({}, "not_thrift"); }
    const m = readMsg(body);
    ev.method = m.name;
    if (!HANDLED[m.name]) { log("debug", "unhandled method " + m.name + " (" + url + ")"); return finish({}, "unhandled"); }
    let n = 0;
    if (m.name === "getConfigurations") n = patchConfig(m);
    else if (m.name === "getModuleLayoutV3" && ARGS.trimWallet) n = patchWalletLayout(m);
    const missing = RUN.missing ? { missing: RUN.missing } : {};
    if (RUN.missing && RUN.missing.length) log("info", "keys not in config (renamed?): " + RUN.missing.join(", "));
    if (!n) { log("info", m.name + ": nothing to change"); return finish({}, "unchanged", missing); }
    const out = writeMsg(m);
    log("info", m.name + ": " + n + " edits");
    return finish({ body: out }, "modified", Object.assign({ edits: n, size_out: out.length }, missing));
  } catch (e) {
    log("error", "pass-through: " + e);
    return finish({}, "error", { error: String((e && e.name) || e).slice(0, 60) });
  }
})();
