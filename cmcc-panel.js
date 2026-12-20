const PANEL_TITLE = "中国移动";
const PANEL_PREFIX = "cmcc_panel_";

// ------------------------------------------------------------ 存储键（按手机号隔离）
function panelKey(phone, name) {
  return PANEL_PREFIX + String(phone) + "_" + name;
}
function readStore(key) {
  try {
    if (typeof $persistentStore !== "undefined") return $persistentStore.read(key) || "";
    if (typeof $prefs !== "undefined") return $prefs.valueForKey(key) || "";
  } catch (e) {}
  if (typeof global !== "undefined" && global.__PANEL_STORE__) {
    return Object.prototype.hasOwnProperty.call(global.__PANEL_STORE__, key) ? String(global.__PANEL_STORE__[key]) : "";
  }
  return "";
}
function writeStore(value, key) {
  try {
    if (typeof $persistentStore !== "undefined") return $persistentStore.write(String(value), key);
    if (typeof $prefs !== "undefined") return $prefs.setValueForKey(String(value), key);
  } catch (e) {}
  if (typeof global !== "undefined" && global.__PANEL_STORE__) {
    global.__PANEL_STORE__[key] = String(value);
    return true;
  }
  return false;
}

// ------------------------------------------------------------ UTF-8 / Base64 / MD5 / AES-128-CBC
function utf8Bytes(str) {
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
function utf8String(bytes) {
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
function bytesToHex(bytes) {
  return bytes.map((b) => ("0" + (b & 0xff).toString(16)).slice(-2)).join("");
}

const B64MAP = "ABCDEFGHIJKLMNOPQRSTUVWXYZabcdefghijklmnopqrstuvwxyz0123456789+/";
function base64Encode(bytes) {
  let s = "";
  for (let i = 0; i < bytes.length; i += 3) {
    const b0 = bytes[i], b1 = i + 1 < bytes.length ? bytes[i + 1] : 0, b2 = i + 2 < bytes.length ? bytes[i + 2] : 0;
    const n = (b0 << 16) | (b1 << 8) | b2;
    s += B64MAP[(n >> 18) & 63] + B64MAP[(n >> 12) & 63]
      + (i + 1 < bytes.length ? B64MAP[(n >> 6) & 63] : "=")
      + (i + 2 < bytes.length ? B64MAP[n & 63] : "=");
  }
  return s;
}

function md5Hex(str) {
  const msg = utf8Bytes(str);
  const bitLen = msg.length * 8;
  msg.push(0x80);
  while (msg.length % 64 !== 56) msg.push(0);
  for (let i = 0; i < 8; i++) msg.push((bitLen / Math.pow(2, i * 8)) & 0xff);

  let a0 = 0x67452301, b0 = 0xefcdab89, c0 = 0x98badcfe, d0 = 0x10325476;
  const S = [7, 12, 17, 22, 7, 12, 17, 22, 7, 12, 17, 22, 7, 12, 17, 22,
    5, 9, 14, 20, 5, 9, 14, 20, 5, 9, 14, 20, 5, 9, 14, 20,
    4, 11, 16, 23, 4, 11, 16, 23, 4, 11, 16, 23, 4, 11, 16, 23,
    6, 10, 15, 21, 6, 10, 15, 21, 6, 10, 15, 21, 6, 10, 15, 21];
  const K = [];
  for (let i = 0; i < 64; i++) K.push(Math.floor(Math.abs(Math.sin(i + 1)) * 4294967296) >>> 0);

  const add = (x, y) => (x + y) >>> 0;
  const rol = (x, n) => ((x << n) | (x >>> (32 - n))) >>> 0;

  for (let off = 0; off < msg.length; off += 64) {
    const M = [];
    for (let i = 0; i < 16; i++) {
      M.push((msg[off + i * 4] | (msg[off + i * 4 + 1] << 8) | (msg[off + i * 4 + 2] << 16) | (msg[off + i * 4 + 3] << 24)) >>> 0);
    }
    let A = a0, B = b0, C = c0, D = d0;
    for (let i = 0; i < 64; i++) {
      let F, g;
      if (i < 16) { F = (B & C) | (~B & D); g = i; }
      else if (i < 32) { F = (D & B) | (~D & C); g = (5 * i + 1) % 16; }
      else if (i < 48) { F = B ^ C ^ D; g = (3 * i + 5) % 16; }
      else { F = C ^ (B | ~D); g = (7 * i) % 16; }
      F = add(add(add(F, A), K[i]), M[g]);
      A = D; D = C; C = B;
      B = add(B, rol(F, S[i]));
    }
    a0 = add(a0, A); b0 = add(b0, B); c0 = add(c0, C); d0 = add(d0, D);
  }
  const le = (x) => [x & 0xff, (x >> 8) & 0xff, (x >> 16) & 0xff, (x >> 24) & 0xff];
  return bytesToHex([].concat(le(a0), le(b0), le(c0), le(d0)));
}

const AES_SBOX = [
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
const AES_INV_SBOX = new Array(256);
for (let i = 0; i < 256; i++) AES_INV_SBOX[AES_SBOX[i]] = i;
const AES_RCON = [0x01, 0x02, 0x04, 0x08, 0x10, 0x20, 0x40, 0x80, 0x1b, 0x36];

function aesKeyExpand(keyBytes) {
  const Nk = 4, Nr = 10;
  const W = new Array(4 * (Nr + 1));
  for (let i = 0; i < Nk; i++) {
    W[i] = (keyBytes[4 * i] << 24) | (keyBytes[4 * i + 1] << 16) | (keyBytes[4 * i + 2] << 8) | keyBytes[4 * i + 3];
  }
  for (let i = Nk; i < 4 * (Nr + 1); i++) {
    let t = W[i - 1];
    if (i % Nk === 0) {
      t = ((AES_SBOX[(t >> 16) & 0xff] << 24) | (AES_SBOX[(t >> 8) & 0xff] << 16) | (AES_SBOX[t & 0xff] << 8) | AES_SBOX[(t >> 24) & 0xff])
        ^ (AES_RCON[i / Nk - 1] << 24);
    }
    W[i] = (W[i - Nk] ^ t) >>> 0;
  }
  return W;
}
function gmul(a, b) {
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
function aesAddRoundKey(s, W, round) {
  for (let c = 0; c < 4; c++) {
    const w = W[round * 4 + c];
    s[c * 4 + 0] ^= (w >>> 24) & 0xff;
    s[c * 4 + 1] ^= (w >>> 16) & 0xff;
    s[c * 4 + 2] ^= (w >>> 8) & 0xff;
    s[c * 4 + 3] ^= w & 0xff;
  }
}
function aesSubBytes(s, inv) {
  const box = inv ? AES_INV_SBOX : AES_SBOX;
  for (let i = 0; i < 16; i++) s[i] = box[s[i]];
}
function aesShiftRows(s, inv) {
  const t = s.slice();
  for (let r = 0; r < 4; r++) {
    for (let c = 0; c < 4; c++) {
      const shift = inv ? (4 - r) % 4 : r;
      s[c * 4 + r] = t[((c + shift) % 4) * 4 + r];
    }
  }
}
function aesMixColumns(s, inv) {
  for (let c = 0; c < 4; c++) {
    const a = [s[c * 4], s[c * 4 + 1], s[c * 4 + 2], s[c * 4 + 3]];
    let b;
    if (!inv) {
      b = [gmul(a[0], 2) ^ gmul(a[1], 3) ^ a[2] ^ a[3],
        a[0] ^ gmul(a[1], 2) ^ gmul(a[2], 3) ^ a[3],
        a[0] ^ a[1] ^ gmul(a[2], 2) ^ gmul(a[3], 3),
        gmul(a[0], 3) ^ a[1] ^ a[2] ^ gmul(a[3], 2)];
    } else {
      b = [gmul(a[0], 14) ^ gmul(a[1], 11) ^ gmul(a[2], 13) ^ gmul(a[3], 9),
        gmul(a[0], 9) ^ gmul(a[1], 14) ^ gmul(a[2], 11) ^ gmul(a[3], 13),
        gmul(a[0], 13) ^ gmul(a[1], 9) ^ gmul(a[2], 14) ^ gmul(a[3], 11),
        gmul(a[0], 11) ^ gmul(a[1], 13) ^ gmul(a[2], 9) ^ gmul(a[3], 14)];
    }
    for (let r = 0; r < 4; r++) s[c * 4 + r] = b[r];
  }
}
function aesEncryptBlock(block16, W) {
  const s = block16.slice();
  aesAddRoundKey(s, W, 0);
  for (let r = 1; r < 10; r++) {
    aesSubBytes(s, false); aesShiftRows(s, false); aesMixColumns(s, false); aesAddRoundKey(s, W, r);
  }
  aesSubBytes(s, false); aesShiftRows(s, false); aesAddRoundKey(s, W, 10);
  return s;
}
function aesDecryptBlock(block16, W) {
  const s = block16.slice();
  aesAddRoundKey(s, W, 10);
  for (let r = 9; r >= 1; r--) {
    aesShiftRows(s, true); aesSubBytes(s, true); aesAddRoundKey(s, W, r); aesMixColumns(s, true);
  }
  aesShiftRows(s, true); aesSubBytes(s, true); aesAddRoundKey(s, W, 0);
  return s;
}
function aesCbcEncrypt(plainStr, keyStr, ivStr) {
  const key = utf8Bytes(keyStr).slice(0, 16);
  const iv = utf8Bytes(ivStr).slice(0, 16);
  const data = utf8Bytes(plainStr);
  const pad = 16 - (data.length % 16);
  for (let i = 0; i < pad; i++) data.push(pad);
  const W = aesKeyExpand(key);
  let prev = iv;
  const out = [];
  for (let off = 0; off < data.length; off += 16) {
    const block = [];
    for (let i = 0; i < 16; i++) block.push(data[off + i] ^ prev[i]);
    const enc = aesEncryptBlock(block, W);
    out.push(...enc);
    prev = enc;
  }
  return out;
}
function aesCbcDecrypt(cipherBytes, keyStr, ivStr) {
  const key = utf8Bytes(keyStr).slice(0, 16);
  const iv = utf8Bytes(ivStr).slice(0, 16);
  const W = aesKeyExpand(key);
  let prev = iv;
  const out = [];
  for (let off = 0; off < cipherBytes.length; off += 16) {
    const block = cipherBytes.slice(off, off + 16);
    const dec = aesDecryptBlock(block, W);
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

const REQ_KEY = { "2": "bAIgvwAuA4tbDr9d", "12": "V0dSUFZtS1NWRnJa", "14": "tVkdaRWRY0ZkV1Vr" };
const REQ_IV = { "2": "9791027341711819", "12": "UkdWMVpWTVVWaGVq", "14": "VjFSQ1ZtVkQxRTlQ" };
const REQ1_KEY = "foorettD7vcBawt3";
const TOK_KEY = "bAIgvwAuA4tbDr9d";
const RESP1_KEY = "UVic06tpXgMNiApm";
const RESP2_KEY = "GS7VelkJl5IT1uwQ";
const RESP14_KEY = "RYV0hCV1lV25KYVJ";
const RESP14_IV = "VjFSQ1ZtVkQxRTlQ";
const DEFAULT_IV = "9791027341711819";

const UA_WAP = "Mozilla/5.0 (iPhone; CPU iPhone OS 17_3_1 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko) Mobile/15E148/wkwebview leadeon/9.2.5/CMCCIT";

function cmEncrypt(plainStr, keyStr, ivStr) {
  return base64Encode(aesCbcEncrypt(plainStr, keyStr, ivStr || DEFAULT_IV));
}
function cmDecrypt(b64Str, keyStr, ivStr) {
  const raw = String(b64Str).replace(/[^A-Za-z0-9+/=]/g, "");
  const bytes = [];
  for (let i = 0; i < raw.length; i += 4) {
    const c = [0, 1, 2, 3].map((k) => (raw[i + k] === "=" || !raw[i + k] ? 0 : B64MAP.indexOf(raw[i + k])));
    const n = (c[0] << 18) | (c[1] << 12) | (c[2] << 6) | c[3];
    bytes.push((n >> 16) & 0xff, (n >> 8) & 0xff, n & 0xff);
  }
  const padCount = (raw.match(/=+$/) || [""])[0].length;
  const trimmed = bytes.slice(0, bytes.length - padCount);
  return utf8String(aesCbcDecrypt(trimmed, keyStr, ivStr || DEFAULT_IV));
}
function cmMd5(str) { return md5Hex(str); }

// ------------------------------------------------------------ 小工具
function pad2(n) { return n < 10 ? "0" + n : "" + n; }
function fmtTime(ts) {
  const d = new Date(ts);
  return pad2(d.getMonth() + 1) + "-" + pad2(d.getDate()) + " " + pad2(d.getHours()) + ":" + pad2(d.getMinutes());
}
function randomDigits(n) {
  let s = "";
  for (let i = 0; i < n; i++) s += Math.floor(Math.random() * 10);
  return s;
}
function getHeader(headers, name) {
  if (!headers) return "";
  const want = String(name).toLowerCase();
  for (const k of Object.keys(headers)) {
    if (String(k).toLowerCase() === want) {
      const v = headers[k];
      if (Array.isArray(v)) {
        const parts = v.map((x) => (x && typeof x === "object") ? (x.value || "") : String(x));
        return parts.join("; ");
      }
      return v || "";
    }
  }
  return "";
}
function httpPost(options) {
  const reqTimeout = options.timeout || 15000;
  return new Promise((resolve, reject) => {
    if (typeof $httpClient === "undefined" || !$httpClient.post) return reject(new Error("$httpClient 不可用"));
    $httpClient.post(Object.assign({}, options, { timeout: reqTimeout }), (err, resp, body) => {
      if (err) return reject(new Error(typeof err === "string" ? err : (err.message || JSON.stringify(err))));
      resolve({ status: resp ? resp.status : 0, headers: (resp && resp.headers) || {}, body });
    });
  });
}

function httpGet(options) {
  const reqTimeout = options.timeout || 15000;
  return new Promise((resolve, reject) => {
    if (typeof $httpClient === "undefined" || !$httpClient.get) return reject(new Error("$httpClient 不可用"));
    $httpClient.get(Object.assign({}, options, { timeout: reqTimeout }), (err, resp, body) => {
      if (err) return reject(new Error(typeof err === "string" ? err : (err.message || JSON.stringify(err))));
      resolve({ status: resp ? resp.status : 0, headers: (resp && resp.headers) || {}, body });
    });
  });
}

const FEE_TOUCH_KEY = "043AOQGK6ykklyZA";
const FEE_TOUCH_BASE = "https://touch.10086.cn";

function base64ToBytes(b64) {
  const raw = String(b64).replace(/[^A-Za-z0-9+/=]/g, "");
  const bytes = [];
  for (let i = 0; i < raw.length; i += 4) {
    const c = [0, 1, 2, 3].map((k) => (raw[i + k] === "=" || !raw[i + k] ? 0 : B64MAP.indexOf(raw[i + k])));
    const n = (c[0] << 18) | (c[1] << 12) | (c[2] << 6) | c[3];
    bytes.push((n >> 16) & 0xff, (n >> 8) & 0xff, n & 0xff);
  }
  const padCount = (raw.match(/=+$/) || [""])[0].length;
  return bytes.slice(0, bytes.length - padCount);
}
function feeEncPhone(phone) {
  const ct = aesCbcEncrypt(String(phone), FEE_TOUCH_KEY, FEE_TOUCH_KEY);
  const b1 = base64Encode(ct);
  const b1bytes = [];
  for (let i = 0; i < b1.length; i++) b1bytes.push(b1.charCodeAt(i) & 0xff);
  return base64Encode(b1bytes);
}
function feeDecOutParam(nested) {
  const b1bytes = base64ToBytes(nested);
  let b1 = "";
  for (let i = 0; i < b1bytes.length; i++) b1 += String.fromCharCode(b1bytes[i]);
  const ct = base64ToBytes(b1);
  return JSON.parse(utf8String(aesCbcDecrypt(ct, FEE_TOUCH_KEY, FEE_TOUCH_KEY)));
}
function feeTime16() {
  const n = new Date();
  return "" + n.getFullYear() + n.getMonth() + n.getDate() + pad2(n.getHours()) + pad2(n.getMinutes()) + pad2(n.getSeconds()) + pad2(Math.floor(n.getMilliseconds() / 10));
}
function accountProvince(phone) {
  const candidates = [];
  function scan(raw) {
    if (!raw) return;
    if (typeof raw === "string") { try { raw = JSON.parse(raw); } catch (e) { return; } }
    if (Array.isArray(raw)) { raw.forEach(scan); return; }
    if (raw && typeof raw === "object") {
      if (Array.isArray(raw.accounts)) { raw.accounts.forEach(scan); return; }
      let p = String(raw.phone || "").trim();
      if (!p && raw.userCheckId) {
        try { p = String(parseInt(String(raw.userCheckId), 16)); } catch (e) {}
      }
      if (p === phone) candidates.push(raw);
      if (Array.isArray(raw.list)) raw.list.forEach(scan);
    }
  }
  scan(readStore("cmcc_accounts"));
  scan(readStore("cmcc_account"));
  for (const a of candidates) {
    const pc = a.province_code || a.provinceCode;
    if (pc != null && String(pc).trim()) return String(pc).trim();
  }
  return "";
}
function feeSessionCookie(phone) {
  const tail = String(phone).slice(-4);
  return readStore("cmcc_fee_session_" + tail) || readStore("cmcc_fee_session") || "";
}
async function fetchTouchFee(phone) {
  const cookie = feeSessionCookie(phone);
  if (!cookie) return "";
  try {
    const token = feeEncPhone(phone);
    const prov = accountProvince(phone);
    const headers = {
      "user-agent": UA_WAP,
      "payphoneno": token + String(phone).slice(5, 7),
      "referer": FEE_TOUCH_BASE + "/i/reapp/v2.0/pages/recharge/recharge.html",
      "accept": "*/*",
      "cookie": "jsessionid-cmcc=" + cookie
    };
    if (prov) headers["provcode"] = prov;
    const resp = await httpGet({
      url: FEE_TOUCH_BASE + "/i/v1/fee/real/" + token + "?time=" + feeTime16() + "&channel=11",
      headers,
      timeout: 15000
    });
    if (!resp || resp.status !== 200) return "";
    let obj = null;
    try { obj = JSON.parse(String(resp.body || "")); } catch (e) { return ""; }
    if (!obj || String(obj.retCode) !== "000000") return "";
    const outParam = (obj.data && obj.data.outParam) || "";
    if (!outParam) return "";
    const fee = feeDecOutParam(outParam);
    const keys = ["realBalanceFee", "balanceFee", "balance", "acctBalance", "availBalance"];
    for (const k of keys) {
      if (fee && fee[k] != null && fee[k] !== "") {
        const n = parseFloat(fee[k]);
        return Number.isFinite(n) ? n.toFixed(2) : "";
      }
    }
  } catch (e) {}
  return "";
}

// ------------------------------------------------------------ 查询链路（app.10086.cn）
function buildQuery(phone, params, kind, targetPhone) {
  const cookie = readStore(panelKey(phone, "cookie")) || "";
  const ts = Date.now();
  const nonce = randomDigits(8);
  const pathname = kind === "fee"
    ? "/biz-orange/BN/realFeeQuery/getRealFee"
    : "/biz-orange/BH/newPlanRemainQry/getNewPlanRemainQry";

  const bodyObj = Object.assign({}, params, { reqBody: { cellNum: targetPhone }, t: cookie });
  if (kind === "fee") bodyObj.nt = "5";
  const encBody = cmEncrypt(JSON.stringify(bodyObj), REQ1_KEY, DEFAULT_IV);

  const xk = params.xk || "";
  const tokenEnc = cmEncrypt(xk + "_" + pathname + "_" + ts + "_" + nonce, REQ1_KEY, DEFAULT_IV);

  const m = cookie.match(/JSESSIONID=(.+?);/) || cookie.match(/JSESSIONID=([^;\s]+)/);
  const jsid = m ? m[1] : "null";
  const xsign = cmMd5(tokenEnc + "_" + ts + "_" + nonce + "_" + jsid);

  const headers = {
    "Host": "app.10086.cn",
    "x-qen": "1",
    "Content-Type": "application/x-www-form-urlencoded",
    "Accept": "application/json",
    "x-sign": xsign,
    "x-nonce": nonce,
    "x-token": tokenEnc,
    "Sec-Fetch-Mode": "cors",
    "Origin": "https://h.app.coc.10086.cn",
    "User-Agent": UA_WAP,
    "x-time": String(ts),
    "Sec-Fetch-Des": "empty"
  };
  return {
    url: "https://app.10086.cn" + pathname + "?" + encodeURI(cookie),
    headers,
    body: encBody
  };
}

function absorbSetCookie(phone, headers) {
  const sc = String(getHeader(headers, "set-cookie") || "").trim();
  if (sc && /JSESSIONID=/i.test(sc) && readStore(panelKey(phone, "cookie")) !== sc) {
    writeStore(sc, panelKey(phone, "cookie"));
    return true;
  }
  return false;
}

function decodeRespText(text, xpen) {
  if (xpen === "1") return JSON.parse(cmDecrypt(JSON.parse(text).body, RESP1_KEY, DEFAULT_IV));
  if (xpen === "2") return JSON.parse(cmDecrypt(text, RESP2_KEY, DEFAULT_IV));
  if (xpen === "14") return JSON.parse(cmDecrypt(text, RESP14_KEY, RESP14_IV));
  return JSON.parse(text);
}

function resignHeaders(headers, url, xk, jsid) {
  const ts = Date.now();
  const nonce = randomDigits(8);
  let pathname = "";
  try { pathname = url.replace(/^https?:\/\/[^/]+/, "").replace(/\?.*$/, ""); } catch (e) {}
  const out = {};
  for (const k of Object.keys(headers || {})) {
    if (/^(x-sign|x-nonce|x-time|x-token)$/i.test(k)) continue;
    out[k] = headers[k];
  }
  const tokenEnc = cmEncrypt(xk + "_" + pathname + "_" + ts + "_" + nonce, TOK_KEY, DEFAULT_IV);
  out["x-token"] = tokenEnc;
  out["x-nonce"] = nonce;
  out["x-time"] = String(ts);
  out["x-sign"] = cmMd5(tokenEnc + "_" + ts + "_" + nonce + "_" + jsid);
  return out;
}
function renewOk(rc, got) {
  return got || rc === "0" || rc === "000000" || rc === "200";
}

// 会话续期：用捕获的 autoLogin 请求重签（多账号按手机号各自的参数/头/cookie）
async function autoRefreshSession(phone, force) {
  const url = readStore(panelKey(phone, "url")) || "";
  const body = readStore(panelKey(phone, "enc")) || "";
  const xqen = (readStore(panelKey(phone, "xqen")) || "2").trim();
  if (!url || !body) return false;

  const last = parseInt(readStore(panelKey(phone, "refresh_ts")) || "0", 10);
  const cooldown = force ? 15 * 1000 : 5 * 60 * 1000;
  if (Date.now() - last < cooldown) return false;
  writeStore(String(Date.now()), panelKey(phone, "refresh_ts"));

  const base = {};
  try {
    const parsedH = JSON.parse(readStore(panelKey(phone, "headers")) || "{}");
    for (const k of Object.keys(parsedH)) {
      if (!/^(cookie|content-length|connection|accept-encoding)$/i.test(k)) base[k] = parsedH[k];
    }
  } catch (e) {}
  if (!Object.keys(base).some((k) => /^x-qen$/i.test(k))) base["x-qen"] = xqen || "2";
  if (!Object.keys(base).some((k) => /^content-type$/i.test(k))) base["Content-Type"] = "application/json";
  if (!Object.keys(base).some((k) => /^user-agent$/i.test(k))) base["User-Agent"] = UA_WAP;

  const oldCookie = readStore(panelKey(phone, "cookie")) || "";
  if (oldCookie) base["Cookie"] = oldCookie;
  const jm = oldCookie.match(/JSESSIONID=(.+?)(;|$)/);
  const jsid = jm ? jm[1] : "null";

  let params = {};
  try {
    if (REQ_KEY[xqen]) params = JSON.parse(cmDecrypt(body, REQ_KEY[xqen], REQ_IV[xqen]));
  } catch (e) {}
  const xk = params.xk || "";

  const variants = [
    { n: "sign", b: body, j: jsid },
    { n: "nulljs", b: body, j: "null" }
  ];
  if (oldCookie && REQ_KEY[xqen] && params && Object.keys(params).length) {
    try {
      const nb = cmEncrypt(JSON.stringify(Object.assign({}, params, { t: oldCookie })), REQ_KEY[xqen], REQ_IV[xqen]);
      variants.push({ n: "rebody", b: nb, j: jsid });
    } catch (e) {}
  }

  for (const v of variants) {
    try {
      const headers = resignHeaders(base, url, xk, v.j);
      const resp = await httpPost({ url, headers, body: v.b, timeout: 15000 });
      const got = !!resp && absorbSetCookie(phone, resp.headers);
      let rc = "", rd = "";
      try {
        const text = String((resp && resp.body) || "");
        const d = decodeRespText(text, String(getHeader(resp && resp.headers, "x-pen") || "").trim());
        rc = String((d && (d.retCode || (d.body && d.body.retCode))) || "");
        rd = String((d && (d.retDesc || (d.body && d.body.retDesc))) || "").slice(0, 30);
      } catch (e) {
        rc = "undecodable";
      }
      if (resp && resp.status === 200 && renewOk(rc, got)) {
        writeStore(String(Date.now()), panelKey(phone, "renew_ok_ts"));
        return true;
      }
      if (rc && rc !== "950102" && rc !== "950202" && rc !== "-9999" && rc !== "undecodable" && !/sign|token|解密/i.test(rd)) {
        break;
      }
    } catch (e) {}
  }
  return false;
}

async function queryKind(phone, kind) {
  const enc = readStore(panelKey(phone, "enc")) || "";
  const xqen = (readStore(panelKey(phone, "xqen")) || "").trim();
  if (!enc || !REQ_KEY[xqen]) {
    const e = new Error("no-params");
    e.stage = "capture";
    throw e;
  }
  let params;
  try {
    params = JSON.parse(cmDecrypt(enc, REQ_KEY[xqen], REQ_IV[xqen]));
  } catch (err) {
    const e = new Error("decrypt-params");
    e.stage = "capture";
    throw e;
  }
  const q = buildQuery(phone, params, kind, phone);
  const resp = await httpPost({ url: q.url, headers: q.headers, body: q.body, timeout: 15000 });
  if (!resp || resp.status !== 200) {
    const e = new Error("HTTP " + (resp ? resp.status : "no-response"));
    e.stage = "network";
    throw e;
  }
  absorbSetCookie(phone, resp.headers);
  const text = String(resp.body || "");
  const xpen = String(getHeader(resp.headers, "x-pen") || "").trim();
  try {
    return decodeRespText(text, xpen);
  } catch (e) {
    const err = new Error("decrypt-failed");
    err.stage = "decrypt";
    throw err;
  }
}

// ------------------------------------------------------------ 响应结构解析（多字段兜底）
function toFlowUnit(remain, unit) {
  if (unit === "03") {
    return remain >= 1024
      ? { number: (remain / 1024).toFixed(2), unit: "GB" }
      : { number: remain.toFixed(2), unit: "MB" };
  }
  if (unit === "04") return { number: remain.toFixed(2), unit: "GB" };
  return { number: remain.toFixed(2), unit: String(unit || "MB") };
}
function deepFindArrays(obj, keyName, out, seen) {
  if (!obj || typeof obj !== "object") return;
  if (seen.has(obj)) return;
  seen.add(obj);
  if (Array.isArray(obj)) {
    if (obj.length && obj[0] && typeof obj[0] === "object" && keyName in obj[0]) out.push(obj);
    for (const item of obj) deepFindArrays(item, keyName, out, seen);
  } else {
    for (const k of Object.keys(obj)) deepFindArrays(obj[k], keyName, out, seen);
  }
}
function parseMobile(feeData, planData) {
  const feeInfo = (feeData && (feeData.rspBody || (feeData.body && feeData.body.rspBody))) || {};
  const planBody = (planData && (planData.rspBody || (planData.body && planData.body.rspBody))) || {};
  const planInfo = planBody.newPlanRemainQryRes || planBody;

  const rawFee = feeInfo.realBalanceFee != null ? feeInfo.realBalanceFee : feeInfo.curFee;
  const feeNum = parseFloat(rawFee);
  const fee = {
    title: "剩余话费",
    number: (rawFee != null && rawFee !== "" && Number.isFinite(feeNum)) ? feeNum.toFixed(2) : "",
    unit: "元"
  };

  const flowArrDirect = Array.isArray(planInfo.planRemianFlowListRes) ? planInfo.planRemianFlowListRes
    : Array.isArray(planInfo.planRemianFlowRes) ? planInfo.planRemianFlowRes : [];
  let flowArrAll = flowArrDirect;
  let flows = flowArrDirect.filter((f) => f && f.flowtype == 0);
  if (!flows.length && planData) {
    const found = [];
    deepFindArrays(planData, "flowRemainNum", found, new Set());
    const arr = Array.isArray(found[0]) ? found[0] : [];
    if (arr.length) flowArrAll = arr;
    flows = arr.filter((f) => f && f.flowtype == 0);
    if (!flows.length && arr.length) flows = arr.slice(0, 1);
  }

  let otherFlow = { title: "定向", number: "--", unit: "", percent: 0 };
  const otherItems = flowArrAll.filter((f) => f && f.flowtype != 0);
  if (otherItems.length) {
    let totalMb = 0, sumMb = 0;
    for (const f of otherItems) {
      const remain = parseFloat(f.flowRemainNum || "0");
      if (!Number.isFinite(remain)) continue;
      const k = String(f.unit || "03") === "04" ? 1024 : 1;
      totalMb += remain * k;
      const s = parseFloat(f.flowSumNum || "0");
      if (Number.isFinite(s)) sumMb += s * k;
    }
    const u = totalMb >= 1024
      ? { number: (totalMb / 1024).toFixed(2), unit: "GB" }
      : { number: totalMb.toFixed(2), unit: "MB" };
    otherFlow = {
      title: "定向",
      number: u.number,
      unit: u.unit,
      percent: sumMb > 0 ? Math.max(0, Math.min(1, totalMb / sumMb)) : 0
    };
  }

  let flow = { title: "通用", number: "--", unit: "", percent: 0 };
  if (flows.length) {
    const remain = parseFloat(flows[0].flowRemainNum || "0");
    const u = toFlowUnit(remain, String(flows[0].unit || "03"));
    flow = { title: "通用", number: u.number, unit: u.unit, percent: 0 };
    const sum = parseFloat(flows[0].flowSumNum || "0");
    if (Number.isFinite(sum) && sum > 0) flow.percent = Math.max(0, Math.min(1, remain / sum));
  }

  const voiceArr = Array.isArray(planInfo.planRemianVoiceListRes) ? planInfo.planRemianVoiceListRes : [];
  let voices = voiceArr.filter((v) => v && v.voicetype == 0);
  if (!voices.length && planData) {
    const found = [];
    deepFindArrays(planData, "voiceRemainNum", found, new Set());
    const arr = Array.isArray(found[0]) ? found[0] : [];
    voices = arr.filter((v) => v && v.voicetype == 0);
    if (!voices.length && arr.length) voices = arr.slice(0, 1);
  }
  let voice = { title: "语音", number: "--", unit: "分钟", percent: 0 };
  if (voices.length) {
    const remain = parseInt(voices[0].voiceRemainNum || "0", 10);
    voice.number = String(Number.isFinite(remain) ? remain : 0);
    const vs = parseInt(voices[0].voiceSumNum || "0", 10);
    if (Number.isFinite(vs) && vs > 0) voice.percent = Math.max(0, Math.min(1, remain / vs));
  }

  return { fee, flow, otherFlow, voice, updatedAt: Date.now() };
}

// ------------------------------------------------------------ 加载一个账号的数据（带缓存兜底）
async function loadOne(phone) {
  if (!/^\d{11}$/.test(phone)) return { configured: false, reason: "phone" };
  const hasParams = !!readStore(panelKey(phone, "enc"));

  const fetchApp = async () => {
    let feeData = null, planData = null, lastErr = null;
    try { feeData = await queryKind(phone, "fee"); } catch (e) { lastErr = e; }
    try { planData = await queryKind(phone, "plan"); } catch (e) { if (!lastErr) lastErr = e; }
    if (!feeData && !planData) throw (lastErr || new Error("fetch-failed"));
    return parseMobile(feeData || {}, planData || {});
  };

  try {
    let ds = null;
    let lastErr = null;
    if (hasParams) {
      try { ds = await fetchApp(); } catch (e) { lastErr = e; }
      // 仅当话费没取到（可能登录态过期）时才尝试续期重试；余量为空不重复刷接口，避免触发风控
      if (!ds || !ds.fee || !ds.fee.number) {
        if (await autoRefreshSession(phone, false)) {
          try { ds = await fetchApp(); lastErr = null; } catch (e) { lastErr = e; }
        }
      }
    }
    // 话费兜底：touch.10086.cn 的 jsessionid-cmcc（主脚本抓包已有）
    if (!ds || !ds.fee || !ds.fee.number) {
      const touchFee = await fetchTouchFee(phone);
      if (touchFee) {
        if (!ds) {
          ds = {
            fee: { title: "剩余话费", number: touchFee, unit: "元" },
            flow: { title: "通用", number: "--", unit: "", percent: 0 },
            otherFlow: { title: "定向", number: "--", unit: "", percent: 0 },
            voice: { title: "语音", number: "--", unit: "分钟", percent: 0 },
            updatedAt: Date.now()
          };
        } else {
          ds.fee = { title: "剩余话费", number: touchFee, unit: "元" };
        }
        if (!ds.updatedAt) ds.updatedAt = Date.now();
      }
    }
    if (!ds || !ds.fee || !ds.fee.number) {
      let cached = null;
      try { cached = JSON.parse(readStore(panelKey(phone, "ds")) || "null"); } catch (err) {}
      if (cached && cached.fee && cached.fee.number) {
        return { configured: true, ds: cached, fromCache: true, error: lastErr ? String(lastErr.message || lastErr) : "" };
      }
      if (!hasParams) return { configured: false, reason: "capture" };
      const e = lastErr || new Error("未取到话费");
      return {
        configured: true,
        ds: null,
        error: String((e && e.message) || e),
        stage: (e && e.stage) || "session"
      };
    }
    ds.phone = phone;
    writeStore(JSON.stringify(ds), panelKey(phone, "ds"));
    return { configured: true, ds: ds, fromCache: false };
  } catch (e) {
    let cached = null;
    try { cached = JSON.parse(readStore(panelKey(phone, "ds")) || "null"); } catch (err) {}
    if (cached && (!cached.fee || !cached.fee.number)) cached = null;
    return {
      configured: true,
      ds: cached,
      fromCache: !!cached,
      error: String((e && e.message) || e),
      stage: (e && e.stage) || ""
    };
  }
}

// ------------------------------------------------------------ 账号列表（来自 cmcc_accounts / cmcc_account）
function listPhones() {
  const out = [], seen = {};
  function add(p) {
    p = String(p || "").trim();
    if (/^1\d{10}$/.test(p) && !seen[p]) { seen[p] = 1; out.push(p); }
  }
  function scan(raw) {
    if (!raw) return;
    if (typeof raw === "string") { try { raw = JSON.parse(raw); } catch (e) { return; } }
    if (Array.isArray(raw)) { raw.forEach(scan); return; }
    if (typeof raw === "object") {
      if (Array.isArray(raw.accounts)) { raw.accounts.forEach(scan); return; }
      if (raw.phone) { add(raw.phone); return; }
      if (raw.userCheckId) {
        try { add(String(parseInt(String(raw.userCheckId), 16))); } catch (e) {}
      }
    }
  }
  scan(readStore("cmcc_accounts"));
  scan(readStore("cmcc_account"));
  return out;
}

// ------------------------------------------------------------ 今日用量 / 日均（按手机号隔离快照）
function toMB(d) {
  const n = parseFloat(d && d.number);
  if (!Number.isFinite(n)) return null;
  return d.unit === "GB" ? n * 1024 : n;
}
function fmtMB(mb) {
  if (mb == null || !Number.isFinite(mb)) return "--";
  return mb >= 1024 ? (mb / 1024).toFixed(2) + "GB" : mb.toFixed(0) + "MB";
}
function calculateInsights(phone, ds) {
  const now = new Date();
  const dayKey = now.getFullYear() + "-" + pad2(now.getMonth() + 1) + "-" + pad2(now.getDate());
  const dim = new Date(now.getFullYear(), now.getMonth() + 1, 0).getDate();
  const daysLeft = dim - now.getDate() + 1;

  const _g = toMB(ds.flow), _o = toMB(ds.otherFlow);
  const flowMB = (_g == null && _o == null) ? null : ((_g || 0) + (_o || 0));

  let todayMB = null;
  const snapKey = panelKey(phone, "daysnap");
  if (flowMB != null) {
    let snap = null;
    try { snap = JSON.parse(readStore(snapKey) || "null"); } catch (e) {}
    if (!snap || snap.date !== dayKey || flowMB > snap.start + 1) {
      snap = { date: dayKey, start: flowMB };
      writeStore(JSON.stringify(snap), snapKey);
    }
    todayMB = Math.max(0, snap.start - flowMB);
  }

  return {
    daysLeft,
    todayMB,
    dailyMB: flowMB != null ? flowMB / daysLeft : null,
    lowFee: parseFloat(ds.fee.number) < 10
  };
}

function getVisualWidth(str) {
  let len = 0;
  for (let i = 0; i < str.length; i++) {
    const c = str.charCodeAt(i);
    if ((c >= 0x4e00 && c <= 0x9fa5) || (c >= 0xff00 && c <= 0xffef)) len += 2;
    else len += 1;
  }
  return len;
}
function padRight(str, targetWidth) {
  let cur = getVisualWidth(str);
  while (cur < targetWidth) {
    str += " ";
    cur += 1;
  }
  return str;
}

// ------------------------------------------------------------ 面板渲染
function renderBlock(phone, r) {
  const masked = phone.length >= 7 ? phone.slice(0, 3) + "****" + phone.slice(7) : phone;
  const head = "👤 " + masked;

  if (r.reason === "phone") return head + "\n⚠️ 手机号无效";
  if (!r.configured) {
    return head + "\n⚠️ 未抓取面板参数\n打开中国移动 App 登录一次，自动捕获后即可显示";
  }
  if (!r.ds) {
    const hint = r.stage === "session" ? "（登录态过期，打开 App 刷新一次）"
      : r.stage === "capture" ? "（参数失效，打开 App 重新捕获）"
        : "";
    return head + "\n⚠️ 拉取失败: " + (r.error || "登录过期") + hint;
  }

  const ds = r.ds;
  const ins = calculateInsights(phone, ds);

  const feeStr = "¥" + ds.fee.number;
  const voiceStr = ds.voice ? ds.voice.number + " 分钟" : "--";
  const flowStr = ds.flow.number !== "--" ? ds.flow.number + " " + ds.flow.unit : "--";
  const otherFlowStr = ds.otherFlow.number !== "--" ? ds.otherFlow.number + " " + ds.otherFlow.unit : "--";
  const todayStr = fmtMB(ins.todayMB);
  const dailyStr = fmtMB(ins.dailyMB);

  const col1 = padRight("💰 话费: " + feeStr, 18) + "📞 语音: " + voiceStr;
  const col2 = padRight("📶 通用: " + flowStr, 18) + "🌐 定向: " + otherFlowStr;
  const col3 = padRight("📊 今日: " + todayStr, 18) + "⏳ 日均: " + dailyStr;
  const col4 = padRight("🗓️ 剩余: " + ins.daysLeft + " 天", 18) + "🕒 更新: " + fmtTime(ds.updatedAt);

  return head + (r.fromCache ? "（缓存）" : "") + "\n" + [col1, col2, col3, col4].join("\n");
}

async function renderPanel() {
  const phones = listPhones();
  if (!phones.length) {
    return {
      title: PANEL_TITLE,
      content: "⚠️ 未配置账号\n先打开中国移动 App 登录一次（抓包会自动记录账号）",
      icon: "exclamationmark.triangle",
      "icon-color": "#FF9F0A"
    };
  }

  const blocks = [];
  let lowFee = false;
  for (let i = 0; i < phones.length; i++) {
    const phone = phones[i];
    let r;
    try {
      r = await loadOne(phone);
    } catch (e) {
      r = { configured: true, ds: null, error: String((e && e.message) || e), stage: (e && e.stage) || "" };
    }
    if (r && r.ds && parseFloat(r.ds.fee.number) < 10) lowFee = true;
    blocks.push(renderBlock(phone, r));
  }

  return {
    title: PANEL_TITLE + " · " + phones.length + " 个账号",
    content: blocks.join("\n\n"),
    icon: lowFee ? "exclamationmark.circle.fill" : "antenna.radiowaves.left.and.right",
    "icon-color": lowFee ? "#FF3B30" : "#0A84FF"
  };
}

async function main() {
  try {
    const result = await renderPanel();
    if (typeof $done !== "undefined") $done(result);
    return result;
  } catch (e) {
    const fallback = {
      title: PANEL_TITLE,
      content: "⚠️ 面板异常: " + ((e && e.message) || e),
      icon: "exclamationmark.triangle",
      "icon-color": "#FF453A"
    };
    if (typeof $done !== "undefined") $done(fallback);
    return fallback;
  }
}

if (typeof module !== "undefined" && module.exports) {
  module.exports = {
    cmEncrypt: cmEncrypt,
    cmDecrypt: cmDecrypt,
    md5Hex: md5Hex,
    parseMobile: parseMobile,
    buildQuery: buildQuery,
    decodeRespText: decodeRespText,
    listPhones: listPhones,
    loadOne: loadOne,
    renderBlock: renderBlock,
    renderPanel: renderPanel,
    calculateInsights: calculateInsights,
    padRight: padRight,
    feeEncPhone: feeEncPhone,
    feeDecOutParam: feeDecOutParam,
    fetchTouchFee: fetchTouchFee,
    main: main
  };
} else {
  main();
}
