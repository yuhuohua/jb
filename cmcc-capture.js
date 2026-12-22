const ENV_NAME = "中国移动·抓包";
const CAPTURE_VERSION = "v3"; 
const KEY_ACCOUNT = "cmcc_account";  
const KEY_ACCOUNTS = "cmcc_accounts"; 
const KEY_LAST_PHONE = "cmcc_last_phone"; 
const KEY_COC3 = "cmcc_coc3_ticket";
const KEY_FEE = "cmcc_fee_session";

// ------------------------------------------------------------ Env 兼容层
function Env(name) {
  this.name = name;
  this.isSurge = typeof $httpClient !== "undefined" && typeof $persistentStore !== "undefined";
  this.isLoon = typeof $loon !== "undefined";
  this.isQX = typeof $task !== "undefined";
  this.isNode = typeof module !== "undefined" && !!module.exports;
  this.data = {};
}
Env.prototype.getdata = function (key) {
  if (this.isSurge || this.isLoon) return $persistentStore.read(key);
  if (this.isQX) return $prefs.valueForKey(key);
  if (this.isNode) return this.data[key];
  return null;
};
Env.prototype.setdata = function (value, key) {
  if (this.isSurge || this.isLoon) return $persistentStore.write(value, key);
  if (this.isQX) return $prefs.setValueForKey(value, key);
  if (this.isNode) { this.data[key] = value; return true; }
  return false;
};
Env.prototype.msg = function (title, subtitle, body) {
  if (this.isSurge || this.isLoon) { try { $notification.post(title, subtitle || "", body || ""); } catch (e) {} }
  else if (this.isQX) { try { $notify(title, subtitle || "", body || ""); } catch (e) {} }
  else if (typeof console !== "undefined") console.log("[" + title + "] " + (subtitle || "") + " " + (body || ""));
};
Env.prototype.log = function () {
  var msg = Array.prototype.map.call(arguments, function (v) {
    return typeof v === "object" ? JSON.stringify(v) : String(v);
  }).join(" ");
  if (typeof console !== "undefined") console.log("[" + this.name + "] " + msg);
};
Env.prototype.done = function (value) {
  if (typeof $done !== "undefined") {
    try { $done(value); } catch (e) { $done(); }
  }
};
var $ = new Env(ENV_NAME);

// ------------------------------------------------------------ 工具
function getArgument() {
  if (typeof $argument === "undefined") return {};
  if (typeof $argument === "object") return $argument;
  var raw = String($argument || "").trim();
  var obj = {};
  if (!raw) return obj;
  if (raw.charAt(0) === "{") {
    try { obj = JSON.parse(raw); } catch (e) {}
  } else {
    raw.split("&").forEach(function (pair) {
      var i = pair.indexOf("=");
      if (i > 0) obj[decodeURIComponent(pair.slice(0, i))] = decodeURIComponent(pair.slice(i + 1));
    });
  }
  return obj;
}
function reqUrl() {
  try { return String(($request && $request.url) || ""); } catch (e) { return ""; }
}
function reqHeaders() {
  try { return ($request && $request.headers) || {}; } catch (e) { return {}; }
}
function reqBody() {
  try { return ($request && $request.body) || ""; } catch (e) { return ""; }
}
function respUrl() {
  try { return String(($response && $response.url) || reqUrl() || ""); } catch (e) { return ""; }
}
function respBody() {
  try { return ($response && $response.body) || ""; } catch (e) { return ""; }
}
function header(headers, name) {
  var target = name.toLowerCase();
  for (var k in headers) {
    if (k.toLowerCase() === target) return headers[k];
  }
  return "";
}
function phoneFromUserCheckId(v) {
  try { return v ? String(parseInt(String(v), 16)) : ""; } catch (e) { return ""; }
}
function phoneTag(phone) {
  return phone ? ("手机尾号 " + String(phone).slice(-4)) : "未知账号";
}
function parseJSONObjectSafe(v) {
  if (!v) return null;
  if (typeof v === "object") return v;
  try { return JSON.parse(v); } catch (e) { return null; }
}
function loadAccountList() {
  var arr = parseJSONObjectSafe($.getdata(KEY_ACCOUNTS));
  if (!Array.isArray(arr)) {
    var single = parseJSONObjectSafe($.getdata(KEY_ACCOUNT));
    if (Array.isArray(single)) arr = single;
    else if (single && typeof single === "object") arr = [single];
    else arr = [];
  }
  return arr.filter(function (a) { return a && typeof a === "object" && a.token; });
}
function upsertAccount(keep, phone) {
  var list = loadAccountList();
  var idx = -1;
  for (var i = 0; i < list.length; i++) {
    var p = list[i].phone || phoneFromUserCheckId(list[i].userCheckId);
    if (phone && p === phone) { idx = i; break; }
    if (!phone && list[i].token === keep.token) { idx = i; break; }
  }
  var isNew = idx < 0;
  var changed;
  if (isNew) {
    list.push(keep);
    changed = true;
  } else {
    changed = JSON.stringify(list[idx]) !== JSON.stringify(keep);
    list[idx] = keep;
  }
  if (changed) {
    $.setdata(JSON.stringify(list), KEY_ACCOUNTS);
    $.setdata(JSON.stringify(keep), KEY_ACCOUNT);
  }
  return { changed: changed, isNew: isNew, count: list.length };
}
function explicitPhone() {
  var arg = getArgument();
  var p = arg.phone || arg.targetPhone || "";
  return /^\d{4,11}$/.test(String(p)) ? String(p) : "";
}
function ownerPhone() {
  return explicitPhone() || $.getdata(KEY_LAST_PHONE) || "";
}
function scopedKey(base) {
  var phone = ownerPhone();
  return phone ? (base + "_" + String(phone).slice(-4)) : base;
}
function accountTails() {
  var list = loadAccountList();
  var tails = list.map(function (a) {
    var p = a.phone || phoneFromUserCheckId(a.userCheckId);
    return p ? String(p).slice(-4) : "?";
  });
  return tails.length ? tails.join("、") : "无";
}
function saveIfChanged(key, text, notifyTitle, notifyBody) {
  var prev = $.getdata(key) || "";
  if (prev === text) {
    $.log("凭证未变化，跳过：" + key);
    return false;
  }
  $.setdata(text, key);
  $.msg(notifyTitle, "", notifyBody);
  $.log("已更新：" + key);
  return true;
}

const PANEL_PREFIX = "cmcc_panel_";
const PANEL_PENDING_KEY = "cmcc_panel_pending_phone";
const PANEL_PENDING_TS = "cmcc_panel_pending_ts";

function pPanelKey(phone, name) { return PANEL_PREFIX + String(phone) + "_" + name; }
const P_REQ_KEY = { "2": "bAIgvwAuA4tbDr9d", "12": "V0dSUFZtS1NWRnJa", "14": "tVkdaRWRY0ZkV1Vr" };
const P_REQ_IV = { "2": "9791027341711819", "12": "UkdWMVpWTVVWaGVq", "14": "VjFSQ1ZtVkQxRTlQ" };

function pUtf8Bytes(str) {
  const out = [];
  for (let i = 0; i < str.length; i++) {
    let c = str.charCodeAt(i);
    if (c >= 0xd800 && c <= 0xdbff && i + 1 < str.length) {
      const lo = str.charCodeAt(i + 1);
      if (lo >= 0xdc00 && lo <= 0xdfff) {
        c = 0x10000 + ((c - 0xd800) << 10) + (lo - 0xdc00);
        i++;
      }
    }
    if (c < 0x80) out.push(c);
    else if (c < 0x800) out.push(0xc0 | (c >> 6), 0x80 | (c & 0x3f));
    else if (c < 0x10000) out.push(0xe0 | (c >> 12), 0x80 | ((c >> 6) & 0x3f), 0x80 | (c & 0x3f));
    else out.push(0xf0 | (c >> 18), 0x80 | ((c >> 12) & 0x3f), 0x80 | ((c >> 6) & 0x3f), 0x80 | (c & 0x3f));
  }
  return out;
}
function pUtf8String(bytes) {
  let s = "";
  for (let i = 0; i < bytes.length;) {
    const b = bytes[i] & 0xff;
    if (b < 0x80) { s += String.fromCharCode(b); i++; }
    else if ((b & 0xe0) === 0xc0) { s += String.fromCharCode(((b & 0x1f) << 6) | (bytes[i + 1] & 0x3f)); i += 2; }
    else if ((b & 0xf0) === 0xe0) {
      s += String.fromCharCode(((b & 0x0f) << 12) | ((bytes[i + 1] & 0x3f) << 6) | (bytes[i + 2] & 0x3f));
      i += 3;
    } else {
      const c = ((b & 0x07) << 18) | ((bytes[i + 1] & 0x3f) << 12) | ((bytes[i + 2] & 0x3f) << 6) | (bytes[i + 3] & 0x3f);
      const v = c - 0x10000;
      s += String.fromCharCode(0xd800 + (v >> 10), 0xdc00 + (v & 0x3ff));
      i += 4;
    }
  }
  return s;
}
const P_B64MAP = "ABCDEFGHIJKLMNOPQRSTUVWXYZabcdefghijklmnopqrstuvwxyz0123456789+/";
const P_AES_SBOX = [
  0x63,0x7c,0x77,0x7b,0xf2,0x6b,0x6f,0xc5,0x30,0x01,0x67,0x2b,0xfe,0xd7,0xab,0x76,
  0xca,0x82,0xc9,0x7d,0xfa,0x59,0x47,0xf0,0xad,0xd4,0xa2,0xaf,0x9c,0xa4,0x72,0xc0,
  0xb7,0xfd,0x93,0x26,0x36,0x3f,0xf7,0xcc,0x34,0xa5,0xe5,0xf1,0x71,0xd8,0x31,0x15,
  0x04,0xc7,0x23,0xc3,0x18,0x96,0x05,0x9a,0x07,0x12,0x80,0xe2,0xeb,0x27,0xb2,0x75,
  0x09,0x83,0x2c,0x1a,0x1b,0x6e,0x5a,0xa0,0x52,0x3b,0xd6,0xb3,0x29,0xe3,0x2f,0x84,
  0x53,0xd1,0x00,0xed,0x20,0xfc,0xb1,0x5b,0x6a,0xcb,0xbe,0x39,0x4a,0x4c,0x58,0xcf,
  0xd0,0xef,0xaa,0xfb,0x43,0x4d,0x33,0x85,0x45,0xf9,0x02,0x7f,0x50,0x3c,0x9f,0xa8,
  0x51,0xa3,0x40,0x8f,0x92,0x9d,0x38,0xf5,0xbc,0xb6,0xda,0x21,0x10,0xff,0xf3,0xd2,
  0xcd,0x0c,0x13,0xec,0x5f,0x97,0x44,0x17,0xc4,0xa7,0x7e,0x3d,0x64,0x5d,0x19,0x73,
  0x60,0x81,0x4f,0xdc,0x22,0x2a,0x90,0x88,0x46,0xee,0xb8,0x14,0xde,0x5e,0x0b,0xdb,
  0xe0,0x32,0x3a,0x0a,0x49,0x06,0x24,0x5c,0xc2,0xd3,0xac,0x62,0x91,0x95,0xe4,0x79,
  0xe7,0xc8,0x37,0x6d,0x8d,0xd5,0x4e,0xa9,0x6c,0x56,0xf4,0xea,0x65,0x7a,0xae,0x08,
  0xba,0x78,0x25,0x2e,0x1c,0xa6,0xb4,0xc6,0xe8,0xdd,0x74,0x1f,0x4b,0xbd,0x8b,0x8a,
  0x70,0x3e,0xb5,0x66,0x48,0x03,0xf6,0x0e,0x61,0x35,0x57,0xb9,0x86,0xc1,0x1d,0x9e,
  0xe1,0xf8,0x98,0x11,0x69,0xd9,0x8e,0x94,0x9b,0x1e,0x87,0xe9,0xce,0x55,0x28,0xdf,
  0x8c,0xa1,0x89,0x0d,0xbf,0xe6,0x42,0x68,0x41,0x99,0x2d,0x0f,0xb0,0x54,0xbb,0x16];
const P_AES_INV = new Array(256);
for (let pi = 0; pi < 256; pi++) P_AES_INV[P_AES_SBOX[pi]] = pi;
const P_AES_RCON = [0x01, 0x02, 0x04, 0x08, 0x10, 0x20, 0x40, 0x80, 0x1b, 0x36];

function pKeyExpand(keyBytes) {
  const Nk = 4, Nr = 10, W = new Array(4 * (Nr + 1));
  for (let i = 0; i < Nk; i++) {
    W[i] = (keyBytes[4 * i] << 24) | (keyBytes[4 * i + 1] << 16) | (keyBytes[4 * i + 2] << 8) | keyBytes[4 * i + 3];
  }
  for (let i = Nk; i < 4 * (Nr + 1); i++) {
    let t = W[i - 1];
    if (i % Nk === 0) {
      t = ((P_AES_SBOX[(t >> 16) & 0xff] << 24) | (P_AES_SBOX[(t >> 8) & 0xff] << 16) | (P_AES_SBOX[t & 0xff] << 8) | P_AES_SBOX[(t >> 24) & 0xff])
        ^ (P_AES_RCON[i / Nk - 1] << 24);
    }
    W[i] = (W[i - Nk] ^ t) >>> 0;
  }
  return W;
}
function pGmul(a, b) {
  let p = 0;
  for (let i = 0; i < 8; i++) {
    if (b & 1) p ^= a;
    const hi = a & 0x80;
    a = (a << 1) & 0xff;
    if (hi) a ^= 0x1b;
    b >>= 1;
  }
  return p;
}
function pAddRoundKey(s, W, round) {
  for (let c = 0; c < 4; c++) {
    const w = W[round * 4 + c];
    s[c * 4 + 0] ^= (w >>> 24) & 0xff;
    s[c * 4 + 1] ^= (w >>> 16) & 0xff;
    s[c * 4 + 2] ^= (w >>> 8) & 0xff;
    s[c * 4 + 3] ^= w & 0xff;
  }
}
function pInvSubBytes(s) { for (let i = 0; i < 16; i++) s[i] = P_AES_INV[s[i]]; }
function pInvShiftRows(s) {
  const t = s.slice();
  for (let r = 0; r < 4; r++) {
    for (let c = 0; c < 4; c++) s[((c + r) % 4) * 4 + r] = t[c * 4 + r];
  }
}
function pInvMixColumns(s) {
  for (let c = 0; c < 4; c++) {
    const a = [s[c * 4], s[c * 4 + 1], s[c * 4 + 2], s[c * 4 + 3]];
    const b = [pGmul(a[0], 14) ^ pGmul(a[1], 11) ^ pGmul(a[2], 13) ^ pGmul(a[3], 9),
      pGmul(a[0], 9) ^ pGmul(a[1], 14) ^ pGmul(a[2], 11) ^ pGmul(a[3], 13),
      pGmul(a[0], 13) ^ pGmul(a[1], 9) ^ pGmul(a[2], 14) ^ pGmul(a[3], 11),
      pGmul(a[0], 11) ^ pGmul(a[1], 13) ^ pGmul(a[2], 9) ^ pGmul(a[3], 14)];
    for (let r = 0; r < 4; r++) s[c * 4 + r] = b[r];
  }
}
function pDecryptBlock(block16, W) {
  const s = block16.slice();
  pAddRoundKey(s, W, 10);
  for (let r = 9; r >= 1; r--) {
    pInvShiftRows(s); pInvSubBytes(s); pAddRoundKey(s, W, r); pInvMixColumns(s);
  }
  pInvShiftRows(s); pInvSubBytes(s); pAddRoundKey(s, W, 0);
  return s;
}
function pAesCbcDecrypt(cipherBytes, keyStr, ivStr) {
  const key = pUtf8Bytes(keyStr).slice(0, 16);
  const iv = pUtf8Bytes(ivStr).slice(0, 16);
  const W = pKeyExpand(key);
  let prev = iv;
  const out = [];
  for (let off = 0; off < cipherBytes.length; off += 16) {
    const block = cipherBytes.slice(off, off + 16);
    const dec = pDecryptBlock(block, W);
    for (let i = 0; i < 16; i++) out.push(dec[i] ^ prev[i]);
    prev = block;
  }
  const pad = out[out.length - 1];
  if (pad < 1 || pad > 16) throw new Error("bad padding");
  for (let i = 0; i < pad; i++) {
    if (out[out.length - 1 - i] !== pad) throw new Error("bad padding");
  }
  return out.slice(0, out.length - pad);
}
function pCmDecrypt(b64Str, keyStr, ivStr) {
  const raw = String(b64Str).replace(/[^A-Za-z0-9+/=]/g, "");
  const bytes = [];
  for (let i = 0; i < raw.length; i += 4) {
    const c = [0, 1, 2, 3].map((k) => (raw[i + k] === "=" || !raw[i + k] ? 0 : P_B64MAP.indexOf(raw[i + k])));
    const n = (c[0] << 18) | (c[1] << 12) | (c[2] << 6) | c[3];
    bytes.push((n >> 16) & 0xff, (n >> 8) & 0xff, n & 0xff);
  }
  const padCount = (raw.match(/=+$/) || [""])[0].length;
  return pUtf8String(pAesCbcDecrypt(bytes.slice(0, bytes.length - padCount), keyStr, ivStr || "9791027341711819"));
}

// ------------------------------------------------------------ ④ 面板参数抓取（autoLogin / refreshSession）
function capturePanelIsAutoLogin(url) {
  if (!url) return false;
  var clean = String(url).replace(/\?.*$/, "");
  if (/10086\.online-cmcc\.cn/.test(clean)) return /(autoLogin|refreshSession|\/login)/i.test(clean);
  return /client\.app\.coc\.10086\.cn/.test(clean) && /\/biz-orange\/[A-Za-z]{2}\/.*(autoLogin|refreshSession)/i.test(clean);
}
function panelExtractPhone(plain, obj) {
  function norm(v) {
    if (v == null) return "";
    var s = String(v).trim();
    var m = s.match(/(?:^|\D)(1[3-9]\d{9})(?:\D|$)/);
    if (m) return m[1];
    if (/^[0-9a-fA-F]{8,16}$/.test(s)) {
      try {
        var dec = String(parseInt(s, 16));
        if (/^1[3-9]\d{9}$/.test(dec)) return dec;
      } catch (e) {}
    }
    return "";
  }
  var cands = [];
  try {
    var o = obj || {};
    if (o.reqBody && typeof o.reqBody === "object") {
      ["cellNum", "phone", "mobile", "phoneNum", "userPhone", "msisdn", "tel"].forEach(function (k) { cands.push(o.reqBody[k]); });
    }
    ["cellNum", "phone", "mobile", "phoneNum", "userPhone", "msisdn", "tel"].forEach(function (k) { cands.push(o[k]); });
  } catch (e) {}
  for (var i = 0; i < cands.length; i++) {
    var p = norm(cands[i]);
    if (p) return p;
  }
  var text = typeof plain === "string" ? plain : "";
  var found = {}, only = "", n = 0;
  var re = /1[3-9]\d{9}/g, m;
  while ((m = re.exec(text))) {
    if (!found[m[0]]) { found[m[0]] = 1; only = m[0]; n++; }
  }
  return n === 1 ? only : "";
}
function readPanelPendingPhone() {
  var p = String($.getdata(PANEL_PENDING_KEY) || "");
  var ts = parseInt(String($.getdata(PANEL_PENDING_TS) || "0"), 10);
  if (/^1[3-9]\d{9}$/.test(p) && Date.now() - ts < 120000) return p;
  return "";
}
function capturePanelParams() {
  var url = reqUrl();
  if (!capturePanelIsAutoLogin(url)) return;
  var headers = reqHeaders();
  var xqen = String(header(headers, "x-qen") || "").trim();
  if (!P_REQ_KEY[xqen]) return;
  var body = reqBody();
  if (!body || String(body).length < 16) return;

  var plain = null, usedQen = null;
  var order = [xqen, "2", "12", "14"].filter(function (v, i, a) { return P_REQ_KEY[v] && a.indexOf(v) === i; });
  for (var i = 0; i < order.length; i++) {
    try {
      var p = pCmDecrypt(body, P_REQ_KEY[order[i]], P_REQ_IV[order[i]]);
      JSON.parse(p);
      plain = p; usedQen = order[i]; break;
    } catch (e) {}
  }
  if (!plain) { $.log("面板参数解密失败（x-qen=" + xqen + "），跳过"); return; }
  var obj = null;
  try { obj = JSON.parse(plain); } catch (e) { return; }

  var phone = panelExtractPhone(plain, obj);
  if (!phone) {
    var keys = "";
    try { keys = Object.keys(obj || {}).join(","); } catch (e) {}
    $.log("面板参数未识别到手机号，已跳过（明文长度 " + String(plain).length + "，顶层字段：" + keys + "）");
    return;
  }

  var encKey = pPanelKey(phone, "enc");
  var oldEnc = $.getdata(encKey) || "";
  var isNew = !oldEnc;
  $.setdata(body, encKey);
  $.setdata(usedQen, pPanelKey(phone, "xqen"));
  $.setdata(url, pPanelKey(phone, "url"));
  $.setdata(String(Date.now()), pPanelKey(phone, "login_ts"));
  $.setdata(phone, KEY_LAST_PHONE);
  $.setdata(phone, PANEL_PENDING_KEY);
  $.setdata(String(Date.now()), PANEL_PENDING_TS);

  var cookie = String(header(headers, "cookie") || "").trim();
  if (cookie) $.setdata(cookie, pPanelKey(phone, "cookie"));

  var keepH = {};
  for (var k in headers) {
    if (/^(cookie|content-length|connection|accept-encoding)$/i.test(k)) continue;
    keepH[k] = Array.isArray(headers[k]) ? headers[k].join(", ") : String(headers[k]);
  }
  try { $.setdata(JSON.stringify(keepH), pPanelKey(phone, "headers")); } catch (e) {}

  var cleanPath = String(url).replace(/\?.*$/, "");
  if (/^https:\/\/client\.app\.coc\.10086\.cn\//i.test(cleanPath) && /\/autoLogin$/i.test(cleanPath)) {
    if (obj && obj.xk && obj.reqBody && obj.reqBody.cellNum) {
      $.setdata(plain, "cmcc_applogin_" + phone + "_plain");
      $.setdata(url, "cmcc_applogin_" + phone + "_url");
      var ua = String(header(headers, "user-agent") || "").trim();
      if (ua) $.setdata(ua, "cmcc_applogin_" + phone + "_ua");
      $.log("一键登录模板已更新：尾号 " + phone.slice(-4) + "（可用于 app_token 失效自动续签）");
    }
  }

  if (oldEnc !== body) {
    $.log("面板参数已更新：尾号 " + phone.slice(-4) + "（x-qen=" + usedQen + "）");
    if (isNew) {
      $.msg("✅ 中国移动面板参数已更新", "", "👤 手机尾号 " + phone.slice(-4) + "\n面板将显示该账号的话费/流量/语音。");
    }
  }
}
function capturePanelCookie() {
  var url = reqUrl();
  if (!capturePanelIsAutoLogin(url)) return;
  var phone = readPanelPendingPhone();
  if (!phone) return;
  var respH = (typeof $response !== "undefined" && $response && $response.headers) || {};
  var sc = header(respH, "set-cookie");
  if (Array.isArray(sc)) sc = sc.join("; ");
  sc = String(sc || "").trim();
  if (!sc || sc.indexOf("JSESSIONID=") < 0) return;
  if (($.getdata(pPanelKey(phone, "cookie")) || "") !== sc) {
    $.setdata(sc, pPanelKey(phone, "cookie"));
    $.log("面板 Cookie 已更新：尾号 " + phone.slice(-4));
  }
  $.setdata("", PANEL_PENDING_KEY);
  $.setdata("0", PANEL_PENDING_TS);
}

// ------------------------------------------------------------ 三类抓取
function captureAppToken() {
  var body = reqBody();
  $.log("抓包脚本 " + CAPTURE_VERSION + " 命中 appTokenLogin");
  if (!body) { $.log("appTokenLogin 无请求体，跳过"); return; }
  var obj = null;
  try { obj = JSON.parse(body); } catch (e) {}
  if (!obj || typeof obj !== "object" || !obj.token) {
    $.log("appTokenLogin 请求体不是预期 JSON（无 token），跳过");
    return;
  }
  var keep = {};
  ["token", "userCheckId", "provinceCode", "cityCode", "carrierOperator", "appVersionCode"].forEach(function (k) {
    if (obj[k] != null) keep[k] = obj[k];
  });
  var phone = phoneFromUserCheckId(obj.userCheckId);
  if (phone) keep.phone = phone;
  $.log("解析到手机号：" + (phone || "空（userCheckId=" + obj.userCheckId + "）"));
  var res = upsertAccount(keep, phone);
  if (phone) $.setdata(phone, KEY_LAST_PHONE);
  if (res.changed && phone) {
    try {
      var mk = "cmcc_mint_" + String(phone).slice(-4);
      var mst = parseJSONObjectSafe($.getdata(mk)) || {};
      mst.blocked_until = 0; mst.blocked_code = ""; mst.cookie = ""; mst.ts = 0; mst.dead_streak = 0;
      $.setdata(JSON.stringify(mst), mk);
      $.log("已清除尾号 " + String(phone).slice(-4) + " 的续签静默状态（新票据已抓取）");
    } catch (e) {}
  }
  if (res.changed) {
    var tails = accountTails();
    var msgBody = "👤 " + phoneTag(phone) + "\n" +
      (res.isNew ? "已新增账号" : "已更新账号") + "，当前共 " + res.count + " 个账号（尾号：" + tails + "）。\n签到脚本下次运行将使用新凭证。";
    $.msg("✅ 中国移动签到凭证已更新", "", msgBody);
    $.log("签到凭证 token 前 24 字：" + String(keep.token).slice(0, 24) + "..." +
      "（账号数 " + res.count + "，尾号：" + tails + "）");
  } else {
    $.log("凭证未变化：" + phoneTag(phone) + "（当前账号尾号：" + accountTails() + "）");
  }
}

function captureCoc3() {
  var cookie = header(reqHeaders(), "cookie");
  if (!cookie || cookie.indexOf("JSESSIONID") < 0) {
    $.log("coc3 请求无有效 Cookie，跳过");
    return;
  }
  var text = String(cookie).trim();
  var scoped = scopedKey(KEY_COC3);
  if (saveIfChanged(scoped, text, "✅ 中国移动 AI豆苗凭证已更新",
      "👤 " + phoneTag(ownerPhone()) + "\nAI豆苗脚本下次运行将使用新凭证（Cookie 已保存）。")) {
    $.setdata(text, KEY_COC3);
    $.log("coc3 Cookie 长度：" + text.length + "，键：" + scoped);
  }
}

function captureFee() {
  var cookie = header(reqHeaders(), "cookie");
  if (!cookie) { $.log("touch 请求无 Cookie，跳过"); return; }
  var m = String(cookie).match(/jsessionid-cmcc=([^;]+)/i);
  if (!m || !m[1]) { $.log("未找到 jsessionid-cmcc，跳过"); return; }
  var text = m[1].trim();
  var scoped = scopedKey(KEY_FEE);
  if (saveIfChanged(scoped, text, "✅ 中国移动话费查询凭证已更新",
      "👤 " + phoneTag(ownerPhone()) + "\n话费查询脚本下次运行将使用新会话。")) {
    $.setdata(text, KEY_FEE);
    $.log("jsessionid-cmcc 前 16 字：" + text.slice(0, 16) + "，键：" + scoped);
  }
}

// ------------------------------------------------------------ 分流主逻辑
function main() {
  var arg = getArgument();
  var capture = String(arg.capture == null ? "true" : arg.capture).toLowerCase();
  if (capture === "false" || capture === "0" || capture === "off" || capture === "no") {
    $.log("抓包开关已关闭，跳过");
    $.done();
    return;
  }
  var isResp = typeof $response !== "undefined";
  var url = isResp ? respUrl() : reqUrl();
  if (isResp) {
    if (capturePanelIsAutoLogin(url)) capturePanelCookie();
    $.done();
    return;
  }
  var matched = false;
  if (/qwhdsso\/appTokenLogin/i.test(url)) { captureAppToken(); matched = true; }
  if (/client\.app\.coc\.10086\.cn/i.test(url)) { captureCoc3(); matched = true; }
  if (capturePanelIsAutoLogin(url)) { capturePanelParams(); matched = true; }
  if (/touch\.10086\.cn/i.test(url)) { captureFee(); matched = true; }
  if (!matched) $.log("未匹配到需抓取的 URL：" + url);
  $.done();
}

if (typeof module !== "undefined" && module.exports) {
  module.exports = {
    main: main, captureAppToken: captureAppToken,
    captureCoc3: captureCoc3, captureFee: captureFee,
    capturePanelParams: capturePanelParams, capturePanelCookie: capturePanelCookie,
    capturePanelIsAutoLogin: capturePanelIsAutoLogin, pCmDecrypt: pCmDecrypt
  };
} else {
  main();
}
