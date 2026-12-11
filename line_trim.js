/*
 * LINE trim for Loon (binary-body-mode)
 * Edits LINE's thrift (compact protocol) replies on legy-*.line-apps.com:
 *   /S4      getConfigurations  -> turns off Home feed, News tab, Agent i, Wallet extras
 *   /WALLET4 getModuleLayoutV3  -> Wallet "mini-tab" keeps only MyMini (favorites + recent)
 * Any other method, or any parse error, passes the response through untouched.
 * Settings come from the plugin's [Argument] section; defaults are all on.
 * Built against LINE iOS 26.19.0.
 */

// ---------- settings (plugin [Argument] -> $argument) ----------
const DEFAULTS = { hideHomeFeed: true, hideNewsTab: true, disableAgentI: true, trimWallet: true, logLevel: "info" };
function readArgs() {
  const a = Object.assign({}, DEFAULTS);
  let src = typeof $argument !== "undefined" ? $argument : null;
  if (typeof src === "string") {
    try { src = JSON.parse(src); } catch (e) {
      const o = {}; src.split("&").forEach((p) => { const i = p.indexOf("="); if (i > 0) o[decodeURIComponent(p.slice(0, i))] = decodeURIComponent(p.slice(i + 1)); }); src = o;
    }
  }
  if (src && typeof src === "object") for (const k in DEFAULTS) if (src[k] !== undefined && src[k] !== null && src[k] !== "") a[k] = src[k];
  for (const k of ["hideHomeFeed", "hideNewsTab", "disableAgentI", "trimWallet"]) a[k] = a[k] === true || a[k] === "true" || a[k] === 1 || a[k] === "1";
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
  for (const f of res) {
    if (f.t !== MAP || f.v.kt !== BIN || f.v.vt !== BIN) continue;
    for (const kv of f.v.e) {
      const k = u8dec(kv[0]);
      if (Object.prototype.hasOwnProperty.call(CONFIG_SET, k)) { kv[1] = u8enc(CONFIG_SET[k]); n++; log("debug", "  " + k + " = " + CONFIG_SET[k]); }
      else if (CONFIG_JSON[k]) {
        try { kv[1] = u8enc(JSON.stringify(CONFIG_JSON[k](JSON.parse(u8dec(kv[1]))))); n++; } catch (e) { }
      }
    }
  }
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

// ---------- entry ----------
(function () {
  if (typeof $response === "undefined") {
    console.log("[LINE trim] no $response: run by hand or not as http-response. Open LINE to trigger it on real traffic.");
    return $done({});
  }
  try {
    const url = typeof $request !== "undefined" && $request.url ? $request.url : "?";
    let body = $response.bodyBytes || $response.body;
    log("debug", url + " body=" + (body ? (typeof body === "string" ? "string(" + body.length + ")" : "bytes(" + (body.length || body.byteLength) + ")") : "none"));
    if (!body) return $done({});
    if (typeof body === "string") { log("error", "body is a string: binary_body_mode is not on for " + url); return $done({}); }
    if (!(body instanceof Uint8Array)) body = new Uint8Array(body);
    if (body[0] !== 0x82) { log("debug", "not Thrift compact, skipped: " + url); return $done({}); }
    const m = readMsg(body);
    if (!HANDLED[m.name]) { log("debug", "unhandled method " + m.name + " (" + url + ")"); return $done({}); }
    let n = 0;
    if (m.name === "getConfigurations") n = patchConfig(m);
    else if (m.name === "getModuleLayoutV3" && ARGS.trimWallet) n = patchWalletLayout(m);
    if (!n) { log("info", m.name + ": nothing to change"); return $done({}); }
    log("info", m.name + ": " + n + " edits");
    $done({ body: writeMsg(m) });
  } catch (e) {
    log("error", "pass-through: " + e);
    $done({});
  }
})();
