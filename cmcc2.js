const SCRIPT_VERSION = "2026-12-18.r1";
const ENV_NAME = "中国移动";
const STATUS_KEY = "cmcc_status";
const REGISTRY_KEY = "checkin_registry";
const BASE = "https://wx.10086.cn";
const SSO_LOGIN = BASE + "/qwhdsso/login";
const API_MARK = BASE + "/qwhdhub/api/mark";
const QWHD = BASE + "/qwhdhub";
const API_WED = BASE + "/hlwyxhdhub/api/wedrecharge";
const CMLIVE_BASE = "https://v.cmcc-cs.cn/cmlive/api";
const CMLIVE_SOURCE_ID = "017027";
const COC_BASE = "https://dev.coc.10086.cn/coc3/coc3-market-activity";
const COC_LOGIN = "https://dev.coc.10086.cn/coc3/gr/login/ssoRights/userLoginV2";
const FEE_BASE = "https://touch.10086.cn";

const USER_AGENT =
  "Mozilla/5.0 (iPhone; CPU iPhone OS 18_7 like Mac OS X) " +
  "AppleWebKit/605.1.15 (KHTML, like Gecko) Mobile/15E148/wkwebview " +
  "leadeon/12.5.2/CMCCIT";
const DEFAULT_ACTIVITY_ID = "1021122301";
const DEFAULT_CHANNEL_ID = "P00000109876";
const ACT_MARK = BASE + "/qwhdhub/qwhdmark/" + DEFAULT_ACTIVITY_ID + "?channelId=" + DEFAULT_CHANNEL_ID;
const ACT_WED = BASE + "/hlwyxhdhub/act-wedrecharge/1024101716?pageId=1849008675699650560&channelId=P00000093619";
const ACT_ASSESS = BASE + "/qwhdhub/assess/1024071116?A_C_CODE=mbQ0p2z44K&channelId=P00000054182&yx=1182211444";
const ACT_OPEN_TASK = BASE + "/hlwyxhdhub/act-wedrecharge/1024101716?pageId=1849008675699650560&channelId=P00000093619";

var HTTP_TIMEOUT = 30;
var HTTP_POLICY = "";
var DRY_RUN = false;

// ------------------------------------------------------------ Env 兼容层
function Env(name) {
  this.name = name;
  this.isLoon = typeof $loon !== "undefined";
  this.isQX = typeof $task !== "undefined";
  this.isNode = typeof module !== "undefined" && !!module.exports;
  this.isSurge = !this.isLoon && !this.isQX && !this.isNode &&
    typeof $httpClient !== "undefined" && typeof $persistentStore !== "undefined";
  this.data = {};
  this.logs = [];
}
Env.prototype.log = function () {
  var msg = Array.prototype.map.call(arguments, function (v) {
    return typeof v === "object" ? JSON.stringify(v) : String(v);
  }).join(" ");
  this.logs.push(msg);
  if (typeof console !== "undefined") console.log("[" + this.name + "] " + msg);
};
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
  var text = [title, subtitle, body].filter(Boolean).join(" — ");
  this.logs.push("[通知] " + text);
  if (this.isSurge || this.isLoon) { try { $notification.post(title, subtitle || "", body || ""); } catch (e) {} }
  else if (this.isQX) { try { $notify(title, subtitle || "", body || ""); } catch (e) {} }
  else if (typeof console !== "undefined") console.log("[通知] " + text);
};
Env.prototype.request = function (method, url, opts) {
  var self = this;
  opts = opts || {};
  var maxTry = opts.retry == null ? 3 : Math.max(1, Number(opts.retry) || 1);
  var attempt = 0;
  return new Promise(function (resolve, reject) {
    function onNetError(err) {
      if (attempt < maxTry) {
        var wait = 800 * attempt; // 800ms / 1600ms / 2400ms
        self.log("网络错误（第 " + attempt + " 次，" + ((err && err.message) || err) + "），" + wait + "ms 后重试：" + url);
        setTimeout(once, wait);
      } else {
        reject(err);
      }
    }
    function once() {
      attempt++;
      var useHttpClient = typeof $httpClient !== "undefined" && typeof $httpClient.get === "function" &&
        (self.isSurge || self.isLoon || (typeof global !== "undefined" && global.__CMCC_MOCK__ === true));
      if (useHttpClient) {
        var options = { url: url, timeout: HTTP_TIMEOUT };
        if (opts.headers) options.headers = opts.headers;
        if (opts.body != null) options.body = opts.body;
        if (opts.httpOpts) Object.assign(options, opts.httpOpts);
        if (HTTP_POLICY) options.policy = HTTP_POLICY;
        var cb = function (error, response, data) {
          if (error) onNetError(error);
          else resolve({ status: response && response.status, headers: (response && response.headers) || {}, body: data });
        };
        if (method === "GET") $httpClient.get(options, cb);
        else $httpClient.post(options, cb);
      } else if (self.isQX) {
        var qxOpts = Object.assign({ url: url, method: method, timeout: HTTP_TIMEOUT }, opts.httpOpts || {});
        if (opts.headers) qxOpts.headers = opts.headers;
        if (opts.body != null) qxOpts.body = opts.body;
        $task.fetch(qxOpts).then(function (resp) {
          resolve({ status: resp.statusCode, headers: resp.headers || {}, body: resp.body });
        }).catch(onNetError);
      } else if (self.isNode) {
        var u = require("url").parse(url);
        var lib = u.protocol === "https:" ? require("https") : require("http");
        var nodeHeaders = Object.assign({}, opts.headers || {});
        if (opts.body != null && nodeHeaders["Content-Length"] == null) {
          try { nodeHeaders["Content-Length"] = Buffer.byteLength(typeof opts.body === "string" ? opts.body : JSON.stringify(opts.body)); } catch (e) {}
        }
        var req = lib.request({ hostname: u.hostname, port: u.port, path: u.path, method: method, headers: nodeHeaders }, function (res) {
          var chunks = [];
          res.on("data", function (c) { chunks.push(c); });
          res.on("end", function () { resolve({ status: res.statusCode, headers: res.headers || {}, body: Buffer.concat(chunks).toString() }); });
        });
        req.on("error", onNetError);
        req.setTimeout(HTTP_TIMEOUT * 1000, function () { req.destroy(new Error("timeout")); });
        if (opts.body != null) req.write(typeof opts.body === "string" ? opts.body : JSON.stringify(opts.body));
        req.end();
      } else reject(new Error("unsupported runtime"));
    }
    once();
  });
};
Env.prototype.get = function (url, opts) {
  opts = opts || {};
  return this.request("GET", url, { headers: opts.headers, httpOpts: opts.httpOpts });
};
Env.prototype.post = function (url, body, opts) {
  opts = opts || {};
  var headers = Object.assign({ "Content-Type": "application/json;charset=UTF-8" }, opts.headers || {});
  return this.request("POST", url, { headers: headers, body: body, httpOpts: opts.httpOpts });
};
Env.prototype.done = function () {
  if (typeof $done !== "undefined") $done();
};
var $ = new Env(ENV_NAME);

// ------------------------------------------------------------ 参数解析
function parseArgument() {
  var raw = "";
  try {
    if (typeof $argument !== "undefined") {
      if (typeof $argument === "string") raw = $argument;
      else if ($argument && typeof $argument === "object") return $argument;
    }
  } catch (e) {}
  var obj = {};
  if (raw) {
    raw = raw.trim();
    if (raw.charAt(0) === "{") {
      try { obj = JSON.parse(raw); } catch (e) {}
    } else {
      raw.split("&").forEach(function (pair) {
        var i = pair.indexOf("=");
        if (i > 0) {
          try { obj[decodeURIComponent(pair.slice(0, i))] = decodeURIComponent(pair.slice(i + 1)); }
          catch (e) { obj[pair.slice(0, i)] = pair.slice(i + 1); }
        }
      });
    }
  }
  return obj;
}

// ------------------------------------------------------------ 账号/凭证
function normalizeAccount(raw) {
  var n = {};
  if (!raw || typeof raw !== "object") return n;
  n.app_token = raw.app_token || raw.token || "";
  n.phone = String(raw.phone || "");
  if (!n.phone && raw.userCheckId) {
    try { n.phone = String(parseInt(String(raw.userCheckId), 16)); } catch (e) {}
  }
  n.province_code = String(raw.province_code || raw.provinceCode || "731");
  n.city_code = String(raw.city_code || raw.cityCode || "0731");
  n.carrier_operator = String(raw.carrier_operator || raw.carrierOperator || "002");
  n.app_version_code = String(raw.app_version_code || raw.appVersionCode || "12.5.2");
  n.activity_id = String(raw.activity_id || raw.activityId || DEFAULT_ACTIVITY_ID);
  n.channel_id = String(raw.channel_id || raw.channelId || DEFAULT_CHANNEL_ID);
  n.name = raw.name || "";
  n.coc3_ticket = raw.coc3_ticket || raw.coc3Ticket || "";
  n.fee_session_cookie = raw.fee_session_cookie || raw.feeSessionCookie || "";
  n.bark_url = raw.bark_url || "";
  return n;
}
function parseJSONObject(v) {
  if (!v) return null;
  if (typeof v === "object") return v;
  try { return JSON.parse(v); } catch (e) { return null; }
}
function readAccounts(arg) {
  var list = [];
  function pushRaw(raw) {
    if (!raw) return;
    if (Array.isArray(raw)) { raw.forEach(pushRaw); return; }
    if (typeof raw === "object" && Array.isArray(raw.accounts)) { raw.accounts.forEach(pushRaw); return; }
    if (typeof raw === "object" && raw.token) {
      var acc = normalizeAccount(raw);
      // 去重：抓包脚本同时写 cmcc_account（单账号）与 cmcc_accounts（数组）时，
      // 同一手机号会出现两次；按手机号优先、token 兜底去重，避免重复执行任务。
      for (var i = 0; i < list.length; i++) {
        var same = acc.phone && list[i].phone === acc.phone;
        if (!acc.phone && !list[i].phone) same = list[i].app_token === acc.app_token;
        if (same) return;
      }
      list.push(acc);
    }
  }
  // 1) 参数 account（JSON 字符串/对象）
  var argAccount = arg.account || arg.cmcc_account || arg.cmcc || "";
  if (argAccount) pushRaw(typeof argAccount === "string" ? parseJSONObject(argAccount) : argAccount);
  // 2) 抓包脚本写入的持久化凭证
  ["cmcc_account", "cmcc_accounts"].forEach(function (k) {
    pushRaw(parseJSONObject($.getdata(k)));
  });
  // 3) 按账号补充 coc3_ticket / fee_session：优先按手机尾号隔离键，回退全局键
  //    抓包脚本写入 cmcc_coc3_ticket_<尾号> / cmcc_fee_session_<尾号>，多账号互不串号。
  var coc3Global = $.getdata("cmcc_coc3_ticket") || "";
  var feeGlobal = $.getdata("cmcc_fee_session") || "";
  list.forEach(function (acc) {
    var tail = acc.phone ? String(acc.phone).slice(-4) : "";
    var coc3 = tail ? ($.getdata("cmcc_coc3_ticket_" + tail) || "") : "";
    var fee = tail ? ($.getdata("cmcc_fee_session_" + tail) || "") : "";
    if (!acc.coc3_ticket && coc3) acc.coc3_ticket = coc3;
    if (!acc.fee_session_cookie && fee) acc.fee_session_cookie = fee;
    // 全局键兜底：仅当该账号没有任何尾号隔离凭证时才使用，避免串号
    if (!acc.coc3_ticket && coc3Global) acc.coc3_ticket = coc3Global;
    if (!acc.fee_session_cookie && feeGlobal) acc.fee_session_cookie = feeGlobal;
  });
  return list;
}
function phoneTag(phone) {
  return phone ? ("手机尾号 " + String(phone).slice(-4)) : "未知账号";
}

// coc3 token 缓存：按手机尾号隔离
function cocTokenKey(phone) { return "cmcc_coc3_token_" + String(phone).slice(-4); }
function loadCocToken(phone) {
  try {
    var d = JSON.parse($.getdata(cocTokenKey(phone)) || "null");
    if (d && d.phone === phone && d.token && Date.now() - (d.saved_at || 0) < 7 * 86400 * 1000) return d.token;
  } catch (e) {}
  return "";
}
function saveCocToken(phone, token) {
  try { $.setdata(JSON.stringify({ phone: phone, token: token, saved_at: Date.now() }), cocTokenKey(phone)); } catch (e) {}
}
// coc3 诊断：鉴权失败时输出票的真实 JSESSIONID，便于对比两个号是否串号（SID相同=同一张票）
function cocTicketSid(t) {
  var m = String(t || "").match(/JSESSIONID=([^;]+)/i);
  return m ? m[1].trim() : String(t || "").slice(0, 13);
}
function cocTicketDiag(acc) {
  var t = acc.coc3_ticket || "";
  var g = $.getdata("cmcc_coc3_ticket") || "";
  var cached = loadCocToken(acc.phone);
  var sid = cocTicketSid(t), gsid = cocTicketSid(g);
  var tag = "票SID=" + sid.slice(0, 13);
  if (sid && gsid && sid === gsid) tag += "[同全局票]";
  tag += "/缓存token" + (cached ? "有" : "无");
  return tag;
}

// ------------------------------------------------------------ 工具
function sleep(ms) { return new Promise(function (r) { setTimeout(r, ms); }); }
function pad2(n) { return String(n).padStart(2, "0"); }
function todayStr() {
  var d = new Date();
  return "" + d.getFullYear() + pad2(d.getMonth() + 1) + pad2(d.getDate());
}
function todayStrCN() {
  var d = new Date();
  return d.getFullYear() + "-" + pad2(d.getMonth() + 1) + "-" + pad2(d.getDate());
}
function parseJsonSafe(text) { try { return JSON.parse(text); } catch (e) { return null; } }
function uuid() {
  return "xxxxxxxx-xxxx-4xxx-yxxx-xxxxxxxxxxxx".replace(/[xy]/g, function (c) {
    var r = Math.random() * 16 | 0, v = c === "x" ? r : (r & 0x3 | 0x8);
    return v.toString(16);
  });
}
function getSetCookie(headers) {
  if (!headers) return [];
  if (Array.isArray(headers)) {
    var out = [];
    for (var k = 0; k < headers.length; k++) {
      var h = headers[k] || {};
      var fn = String(h.field || h.name || "").toLowerCase();
      if (fn === "set-cookie" && h.value) out.push(String(h.value));
    }
    if (out.length) return out;
  }
  var v = headers["set-cookie"] || headers["Set-Cookie"] || headers["SET-COOKIE"] || "";
  if (Array.isArray(v)) return v;
  if (typeof v === "string" && v) return [v];
  return [];
}
function extractSessionToken(headers) {
  var cookies = getSetCookie(headers);
  for (var i = 0; i < cookies.length; i++) {
    var parts = String(cookies[i]).split(";");
    for (var j = 0; j < parts.length; j++) {
      var kv = parts[j].trim();
      var eq = kv.indexOf("=");
      if (eq > 0) {
        var name = kv.slice(0, eq).trim();
        var val = kv.slice(eq + 1).trim();
        if (/SESSION_TOKEN$/i.test(name) && val) return { name: name, value: val };
      }
    }
  }
  var joined = cookies.join(", ");
  var m = joined.match(/([A-Za-z0-9_]*SESSION_TOKEN)=([^;,\s]+)/i);
  if (m) return { name: m[1], value: m[2] };
  return null;
}
function apiHeaders(referer, sessionCookie) {
  var h = {
    "accept": "*/*",
    "content-type": "application/json;charset=UTF-8",
    "origin": BASE,
    "referer": referer || BASE,
    "login-check": "1",
    "x-requested-with": "XMLHttpRequest",
    "user-agent": USER_AGENT,
    "accept-language": "zh-CN,zh-Hans;q=0.9"
  };
  if (sessionCookie) h["cookie"] = sessionCookie.name + "=" + sessionCookie.value;
  return h;
}
function bodyObj(resp) { return parseJsonSafe(resp && resp.body) || {}; }
function okQwhd(resp) { return bodyObj(resp).code === "SUCCESS"; }
function okWed(resp) { return String(bodyObj(resp).code) === "0"; }
function okCoc(resp) { return bodyObj(resp).resultCode === 0; }
var SESSION_CACHE = {};
function sessionCacheKey(phone, actUrl) { return String(phone) + "|" + String(actUrl || ""); }
var MINT_REQ_KEY = "tVkdaRWRY0ZkV1Vr";
var MINT_REQ_IV = "VjFSQ1ZtVkQxRTlQ";
var MINT_TOK_KEY = "bAIgvwAuA4tbDr9d";
var MINT_TOK_IV = "9791027341711819";
var MINT_RESP_KEY = "RYV0hCV1lV25KYVJ";
var MINT_SALT = "Leadeon/SecurityOrganization";
var MINT_RISK = { "233031": 600000, "214100": 7200000, "214103": 86400000, "213245": 7200000, "420000": 7200000 };
var MINT_COOLDOWN = 10 * 60 * 1000;
var MINT_TTL = 8 * 60 * 60 * 1000;        // 现签会话复用窗口：8 小时内复用，避免每次 token 失效都登录（触发行为风控）
var MINT_DEAD_AFTER = 3;                   // 现签会话连续被判失效这么多次后退避
var MINT_DEAD_BACKOFF = 6 * 60 * 60 * 1000;

function headerValue(headers, name) {
  var target = String(name).toLowerCase();
  for (var k in headers) {
    if (String(k).toLowerCase() === target) return headers[k];
  }
  return "";
}
function fakeUuid() {
  return "xxxxxxxx-xxxx-4xxx-yxxx-xxxxxxxxxxxx".replace(/[xy]/g, function (c) {
    var r = Math.floor(Math.random() * 16);
    var v = c === "x" ? r : ((r & 3) | 8);
    return v.toString(16);
  });
}
function mintStateKey(phone) { return "cmcc_mint_" + String(phone).slice(-4); }
function loadMintState(phone) {
  try { return parseJSONObject($.getdata(mintStateKey(phone))) || {}; } catch (e) { return {}; }
}
function saveMintState(phone, st) { $.setdata(JSON.stringify(st || {}), mintStateKey(phone)); }

function loadMintProfile(phone) {
  var p = String(phone || "");
  var plain = $.getdata("cmcc_applogin_" + p + "_plain") || "";
  var url = $.getdata("cmcc_applogin_" + p + "_url") || "";
  if ((!plain || !url)) {
    var purl = $.getdata("cmcc_panel_" + p + "_url") || "";
    var penc = $.getdata("cmcc_panel_" + p + "_enc") || "";
    var pxqen = String($.getdata("cmcc_panel_" + p + "_xqen") || "").trim();
    var keys = {
      "2": ["bAIgvwAuA4tbDr9d", "9791027341711819"],
      "12": ["V0dSUFZtS1NWRnJa", "UkdWMVpWTVVWaGVq"],
      "14": ["tVkdaRWRY0ZkV1Vr", "VjFSQ1ZtVkQxRTlQ"]
    };
    if (/^https:\/\/client\.app\.coc\.10086\.cn\/.*autoLogin/i.test(purl) && penc && keys[pxqen]) {
      try {
        var dec = AES.cbcDecrypt(B64.dec(penc), keys[pxqen][0], keys[pxqen][1]);
        JSON.parse(dec);
        plain = dec; url = purl;
      } catch (e) {}
    }
  }
  if (!plain || !url) return null;
  if (!/^https:\/\/client\.app\.coc\.10086\.cn\/.*autoLogin/i.test(url)) return null;
  var tpl = null;
  try { tpl = JSON.parse(plain); } catch (e) { return null; }
  if (!tpl || !tpl.xk || !tpl.reqBody || !tpl.reqBody.cellNum) return null;
  if (tpl.tel && /^1\d{10}$/.test(String(tpl.tel)) && String(tpl.tel) !== p) {
    $.log("[续签] 一键登录模板号码不匹配（模板尾号 " + String(tpl.tel).slice(-4) + "，当前 " + p.slice(-4) + "），跳过");
    return null;
  }
  return {
    plain: plain,
    url: url,
    xk: String(tpl.xk),
    ua: String($.getdata("cmcc_applogin_" + p + "_ua") || "ChinaMobile/12.5.5 (iPhone; iOS 26.7.1; Scale/3.00)")
  };
}
function mintDecryptResp(raw) {
  var text = String(raw == null ? "" : raw).trim();
  if (!text) return null;
  for (var i = 0; i < 2; i++) {
    if (text.charAt(0) === "{") return parseJSONObject(text);
    try {
      var plain = AES.cbcDecrypt(B64.dec(text.replace(/\s+/g, "")), MINT_RESP_KEY, MINT_REQ_IV);
      if (!plain) return null;
      text = String(plain).trim();
    } catch (e) { return null; }
  }
  return text.charAt(0) === "{" ? parseJSONObject(text) : null;
}
async function mintCookie(acc) {
  var phone = acc.phone;
  var st = loadMintState(phone);
  var now = Date.now();
  if (Number(st.blocked_until || 0) > now) {
    $.log("[续签] 风控静默中（" + (st.blocked_code || "") + "，剩余 " + Math.ceil((Number(st.blocked_until) - now) / 60000) + " 分钟），跳过自动续签");
    return { ok: false, reason: "risk" };
  }
  if (st.cookie && now - Number(st.ts || 0) < MINT_TTL && now >= Number(st.ts || 0)) {
    $.log("[续签] 复用 8 小时内现签会话（尾号 " + String(phone).slice(-4) + "），不再重新登录");
    return { ok: true, cookie: st.cookie, reused: true };
  }
  if (now - Number(st.ts || 0) < MINT_COOLDOWN) {
    $.log("[续签] 距上次自动续签不足 10 分钟，跳过");
    return { ok: false, reason: "cooldown" };
  }
  var prof = loadMintProfile(phone);
  if (!prof) {
    return { ok: false, reason: "未抓到 client.app 的一键登录模板" };
  }
  var ts = String(now);
  var nonce = String(Math.floor(10000000 + Math.random() * 90000000));
  var path = prof.url.replace(/^https?:\/\/[^/]+/, "");
  var tok = B64.enc(AES.cbcEncrypt(prof.xk + "_" + path + "_" + ts + "_" + nonce, MINT_TOK_KEY, MINT_TOK_IV));
  var jsid = fakeUuid();
  var cookie = "JSESSIONID=" + jsid + "; UID=placeholder";
  var xs = MD5Lib.md5(prof.url + "_" + prof.plain + "_" + MINT_SALT);
  var xsign = MD5Lib.md5(tok + "_" + ts + "_" + nonce + "_" + jsid);
  var body = B64.enc(AES.cbcEncrypt(prof.plain, MINT_REQ_KEY, MINT_REQ_IV));
  var headers = {
    "x-qen": "14",
    "Accept": "*/*",
    "xs": xs,
    "x-sign": xsign,
    "x-nonce": nonce,
    "x-token": tok,
    "Content-Type": "application/Json",
    "x-time": ts,
    "User-Agent": prof.ua,
    "Cookie": cookie
  };
  st.ts = now;
  saveMintState(phone, st);
  var r;
  try {
    r = await $.post(prof.url, body, {
      headers: headers,
      httpOpts: { "auto-redirect": false, "auto-cookie": false, "full-header-mode": true }
    });
  } catch (e) {
    $.log("[续签] autoLogin 网络异常：" + (e && e.message || e));
    return { ok: false, reason: "network" };
  }
  var rj = mintDecryptResp(r && r.body);
  var code = rj ? String(rj.retCode == null ? "" : rj.retCode) : "";
  if (!rj || code !== "000000") {
    var desc = rj ? String(rj.retDesc || "") : ("HTTP " + (r && r.status) + " 响应无法解密");
    if (MINT_RISK[code]) {
      st.blocked_until = now + MINT_RISK[code];
      st.blocked_code = code;
      saveMintState(phone, st);
      $.log("[续签] autoLogin 命中风控码 " + code + "（" + desc + "），静默 " + Math.round(MINT_RISK[code] / 60000) + " 分钟");
    } else {
      $.log("[续签] autoLogin 失败：" + (code || "?") + " " + desc);
    }
    return { ok: false, code: code, reason: "mint-failed" };
  }
  var scList = getSetCookie((r && r.headers) || {});
  var pairs = [];
  scList.forEach(function (one) {
    String(one || "").split(";").forEach(function (seg) {
      var kv = seg.trim();
      var eq = kv.indexOf("=");
      if (eq <= 0) return;
      var nm = kv.slice(0, eq).trim();
      if (/^(path|domain|expires|max-age|httponly|secure|samesite|priority)$/i.test(nm)) return;
      pairs.push(nm + "=" + kv.slice(eq + 1).trim());
    });
  });
  var sc = pairs.join("; ");
  if (!sc) sc = String(headerValue((r && r.headers) || {}, "set-cookie") || "").trim();
  if (!sc) {
    $.log("[续签] autoLogin 成功但响应未带 Set-Cookie，无法续签");
    return { ok: false, reason: "no-cookie" };
  }
  st.cookie = sc;
  st.ts = now;
  saveMintState(phone, st);
  $.log("[续签] autoLogin 现签新会话成功（尾号 " + String(phone).slice(-4) + "）");
  return { ok: true, cookie: sc };
}
function persistAppToken(phone, newToken) {
  try {
    var raw = parseJSONObject($.getdata("cmcc_accounts"));
    if (Array.isArray(raw)) {
      var changed = false;
      raw.forEach(function (a) {
        if (!a) return;
        var p = a.phone || (a.userCheckId ? String(parseInt(String(a.userCheckId), 16)) : "");
        if (p === phone) { a.token = newToken; changed = true; }
      });
      if (changed) $.setdata(JSON.stringify(raw), "cmcc_accounts");
    }
    var single = parseJSONObject($.getdata("cmcc_account"));
    if (single && !Array.isArray(single)) {
      var sp = single.phone || (single.userCheckId ? String(parseInt(String(single.userCheckId), 16)) : "");
      if (sp === phone) { single.token = newToken; $.setdata(JSON.stringify(single), "cmcc_account"); }
    }
  } catch (e) {}
}
async function recoverTokenByMint(acc, loginUrl, baseBody) {
  var m = await mintCookie(acc);
  if (!m.ok) {
    if (m.reason === "未抓到 client.app 的一键登录模板") {
      $.log("[续签] " + m.reason + "，无法自动续签 app_token");
    }
    return null;
  }
  var r = await $.post(loginUrl, JSON.stringify(Object.assign({}, baseBody, { jwtToken: null, token: m.cookie })), {
    headers: { "user-agent": USER_AGENT, "content-type": "application/json;charset=UTF-8" }
  });
  var cand = bodyObj(r);
  if (cand.code === "SUCCESS") {
    acc.app_token = m.cookie;
    persistAppToken(acc.phone, m.cookie);
    // 业务真正成功才清零连续失效计数（现签成功但业务仍失效时不能清零，否则退避形同虚设）
    try {
      var okst = loadMintState(acc.phone);
      okst.dead_streak = 0;
      saveMintState(acc.phone, okst);
    } catch (e) {}
    $.log("[续签] 已用新会话恢复登录并回写 app_token（尾号 " + String(acc.phone).slice(-4) + "）");
    return cand;
  }
  try {
    var dst = loadMintState(acc.phone);
    dst.cookie = "";
    dst.dead_streak = Number(dst.dead_streak || 0) + 1;
    if (dst.dead_streak >= MINT_DEAD_AFTER) {
      dst.blocked_until = Date.now() + MINT_DEAD_BACKOFF;
      dst.blocked_code = "session-dead";
      $.log("[续签] 现签会话连续 " + dst.dead_streak + " 次被判失效，暂停自动续签 6 小时（避免拖长封控）");
    }
    saveMintState(acc.phone, dst);
  } catch (e) {}
  $.log("[续签] 新会话仍未通过 appTokenLogin：" + (cand.code || "?") + " " + (cand.msg || ""));
  return null;
}


async function exchangeSession(acc, actUrl) {
  actUrl = actUrl || (BASE + "/qwhdhub/qwhdmark/" + acc.activity_id + "?channelId=" + acc.channel_id);
  var ck = sessionCacheKey(acc.phone, actUrl);
  var cachedSession = SESSION_CACHE[ck];
  if (cachedSession && Date.now() - cachedSession.ts < 20 * 60 * 1000) {
    return { sessionCookie: cachedSession.sessionCookie, referer: cachedSession.referer };
  }
  var noRedirect = { httpOpts: { "auto-redirect": false, "auto-cookie": false, "full-header-mode": true } };
  var loginResp = await $.get(SSO_LOGIN + "?dlwmh=true&actUrl=" + encodeURIComponent(actUrl), {
    headers: { "user-agent": USER_AGENT, "accept-language": "zh-CN,zh-Hans;q=0.9" },
    httpOpts: noRedirect.httpOpts
  });
  if (loginResp.status < 200 || loginResp.status >= 400) {
    throw new Error("登录页请求失败（HTTP " + loginResp.status + "），SSO 入口可能已变更");
  }
  var m = String(loginResp.body || "").match(/loginPath\s*=\s*'([^']+)'/);
  if (!m) throw new Error("登录页未返回 sid，SSO 入口可能已变更");
  var loginUrl = BASE + "/qwhdsso" + m[1];

  var baseBody = {
    provinceCode: acc.province_code,
    cityCode: acc.city_code,
    userCheckId: parseInt(acc.phone, 10).toString(16),
    carrierOperator: acc.carrier_operator,
    appVersionCode: acc.app_version_code,
    took: 120 + Math.floor(Math.random() * 781)
  };

  var r2 = await $.post(loginUrl, JSON.stringify(Object.assign({}, baseBody, { jwtToken: null, token: acc.app_token })), {
    headers: { "user-agent": USER_AGENT, "content-type": "application/json;charset=UTF-8" }
  });
  var resp = bodyObj(r2);
    if (resp.code !== "SUCCESS") {
      var firstCode = resp.code || "?", firstMsg = resp.msg || "";
      var riskHit = /^(233031|214100|214103|213245|420000)$/.test(firstCode) ||
        /登录过于频繁|疑似存在风险|人脸|已在其他设备|一键登录已过期/.test(firstMsg);
      if (riskHit) {
        throw new Error("appTokenLogin 失败: " + firstCode + " " + firstMsg + "（触发登录风控/限流，已跳过自动续签；请暂停定时任务，按提示在 App 内处理后再试）");
      }
      var recovered = await recoverTokenByMint(acc, loginUrl, baseBody);
      if (recovered) {
        resp = recovered;
      } else {
        throw new Error("appTokenLogin 失败: " + firstCode + " " + firstMsg +
          "（app_token 已失效，自动续签未成功：请确认已更新抓包脚本并在 App 冷启动时抓到一键登录模板；若刚在 App 切换/重新登录过账号，请回到该账号再冷启动一次 App 抓取新模板）");
      }
    }
  var data = resp.data || {};
  if (!data.url) throw new Error("appTokenLogin 未返回活动页 URL");
  if (data.url.indexOf("https://wx.10086.cn") !== 0) throw new Error("活动页 URL 不在 wx.10086.cn 域内，已拒绝");
  var pageResp = await $.get(data.url, {
    headers: { "user-agent": USER_AGENT, "accept-language": "zh-CN,zh-Hans;q=0.9" },
    httpOpts: noRedirect.httpOpts
  });
  if (pageResp.status < 200 || pageResp.status >= 400) throw new Error("活动页请求失败（HTTP " + pageResp.status + "）");
  var sessionCookie = extractSessionToken(pageResp.headers);
  if (!sessionCookie) sessionCookie = extractSessionToken(loginResp.headers);
  if (!sessionCookie) sessionCookie = extractSessionToken(r2 && r2.headers);
  if (!sessionCookie) throw new Error("未取得活动会话令牌，会话兑换失败（请确认 app_token 有效并检查是否需要重新抓包）");
  SESSION_CACHE[ck] = { sessionCookie: sessionCookie, referer: data.url, ts: Date.now() };
  return { sessionCookie: sessionCookie, referer: data.url };
}

// ============================================================ 任务 1：签到 + 领奖
async function queryMarkstatus(s) {
  var r = await $.post(API_MARK + "/mark31/markstatus", "{}", { headers: apiHeaders(s.referer, s.sessionCookie) });
  var resp = bodyObj(r);
  if (resp.code !== "SUCCESS") throw new Error("markstatus 失败: " + (resp.code || "?") + " " + (resp.msg || ""));
  return resp.data || {};
}
async function doMark(s, date) {
  var r = await $.post(API_MARK + "/mark31/domark", JSON.stringify({ date: date }), { headers: apiHeaders(s.referer, s.sessionCookie) });
  return bodyObj(r);
}
function parsePrize(markResult) {
  var prize = ((markResult.data || {}).markPrize) || null;
  if (!prize) return "";
  var parts = [prize.name || ""];
  if (prize.prizeValue) parts.push(prize.prizeValue + (prize.prizeCategory === "FLOW" ? "MB" : "元"));
  return parts.filter(Boolean).join(" ");
}
async function claimTaskAwards(s, statusData) {
  var results = [];
  var names = {};
  var pools = [statusData.taskAwardChance || [], statusData.accumulateTaskInfo || [], statusData.myTaskInfo || []];
  pools.forEach(function (pool) {
    (pool || []).forEach(function (t) {
      var tid = t && t.id;
      if (!tid || names[tid]) return;
      var nm = ((t.prize || {}).name) || t.lotteryText || t.prizeAlertText || "";
      if (nm) names[tid] = nm;
    });
  });
  var chances = statusData.taskAwardChance || [];
  for (var i = 0; i < chances.length; i++) {
    var task = chances[i];
    var tid = task && task.id;
    if (!tid) continue;
    var label = "任务" + tid;
    var bits = [];
    if (task.taskType === "accumulate" && task.num) bits.push("累计" + task.num + "签");
    if (names[tid]) bits.push(names[tid]);
    if (bits.length) label += "（" + bits.join("·") + "）";
    var r = await $.post(API_MARK + "/mark31/taskAward/" + tid, "{}", { headers: apiHeaders(s.referer, s.sessionCookie) });
    var resp = bodyObj(r);
    var d = resp.data || {};
    if (d && typeof d === "object" && d.prizeName) {
      var unit = { FLOW: "MB", FEE: "元" }[d.prizeCategory] || "";
      var amount = d.prizeValue ? ("" + d.prizeValue + unit) : "";
      results.push(label + " 领到: " + d.prizeName + (amount ? "（" + amount + "）" : ""));
    } else {
      results.push(label + ": " + (resp.status || resp.code || "?") + " " + (resp.msg || ""));
    }
    await sleep(1000 + Math.random() * 1000);
  }
  return results;
}
async function taskSign(acc, o) {
  var lines = [];
  var today = todayStr();
  var s = await exchangeSession(acc);
  var statusData = await queryMarkstatus(s);
  var userinfo = statusData.userinfo || {};
  var accDays = userinfo.accumulateTimes != null ? userinfo.accumulateTimes : "?";
  var signedToday = (statusData.markstatus || []).some(function (d) { return d.date === today && d.status === "1"; });
  if (signedToday) {
    lines.push("今日已签到（累计 " + accDays + " 天），无需操作");
  } else if (o.dryRun) {
    lines.push("[dry-run] 今日未签，累计 " + accDays + " 天");
  } else {
    var result = await doMark(s, today);
    var code = result.code, msg = result.msg || "", status = result.status || "";
    if (code === "SUCCESS" || msg.indexOf("已签") >= 0 || status === "HAVE_MARKED") {
      var prize = parsePrize(result);
      try {
        var nd = await queryMarkstatus(s);
        accDays = ((nd.userinfo || {}).accumulateTimes != null) ? nd.userinfo.accumulateTimes : accDays;
        statusData = nd;
      } catch (e) {}
      if (status === "HAVE_MARKED") lines.push("今日已签到过（服务端幂等），累计 " + accDays + " 天");
      else {
        lines.push("签到成功！累计 " + accDays + " 天");
        if (prize) lines.push("获得奖品: " + prize);
        else if (status === "PRIZE_NO_CONFIG") lines.push("今日无单日奖品（累计/连签奖励见下）");
      }
    } else {
      lines.push("签到失败: " + code + " / " + status + " " + msg);
      return { ok: false, lines: lines };
    }
  }
  if (o.claim !== false) {
    try {
      var latest = await queryMarkstatus(s);
      var chances = latest.taskAwardChance || [];
      if (o.dryRun) {
        chances.forEach(function (t) { lines.push("[领奖][dry-run] 可领未领: 任务" + (t && t.id)); });
        if (!chances.length) lines.push("[领奖] 当前无可领累计/连签奖励");
      } else if (!chances.length) {
        lines.push("[领奖] 当前无可领累计/连签奖励");
      } else {
        var claims = await claimTaskAwards(s, latest);
        claims.forEach(function (c) { lines.push("[领奖] " + c); });
      }
    } catch (e) { lines.push("[领奖] 尝试失败: " + e.message); }
  }
  return { ok: true, lines: lines, session: s };
}

// ============================================================ 任务 2：AI豆任务（mark/task）
async function markApi(s, path, body, referer) {
  var r = await $.post(QWHD + path, JSON.stringify(body || {}), { headers: apiHeaders(referer || s.referer, s.sessionCookie) });
  return bodyObj(r);
}
async function openHandshake(acc, jtToken, scan, cache) {
  // 跳转任务握手：hlwyxhdhub 会话 → getOneTaskInfo 取 cToken → openFinish
  try {
    if (!cache.session) cache.session = await exchangeSession(acc, ACT_OPEN_TASK);
    var s = cache.session;
    var info = await $.post(BASE + "/hlwyxhdhub/api/open/_pub/task/getOneTaskInfo",
      JSON.stringify({ jtToken: jtToken }), { headers: apiHeaders(s.referer, s.sessionCookie) });
    var d = (bodyObj(info).data) || {};
    var ct = d.cToken || "";
    if (!ct) return false;
    var fin = await $.post(BASE + "/hlwyxhdhub/api/open/_pub/task/openFinish",
      JSON.stringify({ cToken: ct }), { headers: apiHeaders(s.referer, s.sessionCookie) });
    if (bodyObj(fin).code === "SUCCESS") return true;
    info = await $.post(BASE + "/hlwyxhdhub/api/open/_pub/task/getOneTaskInfo",
      JSON.stringify({ jtToken: jtToken }), { headers: apiHeaders(s.referer, s.sessionCookie) });
    d = (bodyObj(info).data) || {};
    ct = d.cToken || "";
    if (!ct) return false;
    await sleep((parseInt(d.scanTime || scan || 0, 10) + 1) * 1000);
    fin = await $.post(BASE + "/hlwyxhdhub/api/open/_pub/task/openFinish",
      JSON.stringify({ cToken: ct }), { headers: apiHeaders(s.referer, s.sessionCookie) });
    return bodyObj(fin).code === "SUCCESS";
  } catch (e) { return false; }
}
async function taskMarkTasks(acc, s, o) {
  var tl = await markApi(s, "/api/mark/task/taskList", {});
  var tasks = ((tl.data || {}).tasks) || [];
  var ext = tasks.filter(function (t) { return t.status === 0 && t.taskClasifiName === "外部合作区"; });
  var todo = tasks.filter(function (t) { return t.status === 0 && t.taskClasifiName !== "外部合作区"; });
  if (o.dryRun || !todo.length) {
    return ["AI豆任务 " + tasks.length + " 个，待办 " + todo.length + " 个（外部合作区 " + ext.length + " 个不做）"];
  }
  var lines = [];
  var cache = {};
  var got = 0, skipped = 0;
  for (var k = 0; k < tasks.length; k++) {
    var t0 = tasks[k];
    if (t0.status !== 1) continue;
    var aw0 = await markApi(s, "/api/mark/task/getTaskAward", { taskId: String(t0.taskId || "") });
    if (aw0.code === "SUCCESS") got++;
    await sleep(300);
  }
  for (var i = 0; i < todo.length; i++) {
    var t = todo[i];
    var tid = String(t.taskId || "");
    if (!tid) continue;
    var ju = String(t.jumpUrl || "");
    var info = await markApi(s, "/api/mark/task/taskInfo", { taskId: tid });
    var d = info.data || {};
    var taskType = String(d.taskType || "");
    var scan = parseInt(d.scanTime || 0, 10);
    var taskToken = d.taskToken || "";
    var done = false;
    if (taskToken) done = await openHandshake(acc, taskToken, scan, cache);
    if (!done) {
      var r = await markApi(s, "/api/mark/task/finishTask", { taskId: tid, taskType: taskType });
      var msg = r.msg || "";
      if (r.code !== "SUCCESS" && msg.indexOf("公众号") >= 0) { skipped++; continue; }
      if (r.code !== "SUCCESS" && ju.indexOf("https://") === 0) {
        try { await $.get(ju, { headers: apiHeaders(s.referer, s.sessionCookie) }); } catch (e) {}
        r = await markApi(s, "/api/mark/task/finishTask", { taskId: tid, taskType: taskType }, ju);
        if (r.code !== "SUCCESS" && scan) { await sleep(Math.min(scan, 15) * 1000 + 1000); r = await markApi(s, "/api/mark/task/finishTask", { taskId: tid, taskType: taskType }, ju); }
        msg = r.msg || "";
      }
      if (r.code !== "SUCCESS" && (msg.indexOf("特殊处理") >= 0 || msg.indexOf("openFinish") >= 0)) {
        var m = ju.match(/taskToken=([^&]+)/);
        if (m) { done = await openHandshake(acc, m[1], scan, cache); if (done) r = { code: "SUCCESS" }; }
      }
      if (done || r.code === "SUCCESS") {
        var aw = await markApi(s, "/api/mark/task/getTaskAward", { taskId: tid });
        var n = (aw.code === "SUCCESS") ? ((aw.data || {}).awardNum) : "?";
        lines.push("[AI豆] " + (t.taskName || tid) + " +" + n);
        got++;
      } else skipped++;
    } else {
      var aw2 = await markApi(s, "/api/mark/task/getTaskAward", { taskId: tid });
      var n2 = (aw2.code === "SUCCESS") ? ((aw2.data || {}).awardNum) : "?";
      lines.push("[AI豆] " + (t.taskName || tid) + " +" + n2);
      got++;
    }
    await sleep(400);
  }
  lines.unshift("AI豆任务待办 " + todo.length + "，完成 " + got + "，跳过 " + skipped + "（外部合作区 " + ext.length + " 未计）");
  return lines;
}

// ============================================================ 任务 3：AI豆兑换话费券
async function taskGold(acc, o) {
  var s = await exchangeSession(acc);
  var API = QWHD + "/api/mark/task";
  var tierNames = ["5元话费券", "2元话费券", "1.5元话费券", "1元话费券"];
  var MIN_STOCK = 100;
  async function fetchState() {
    var r = await $.post(API + "/getExchangeList", '{"channel":"app"}', { headers: apiHeaders(s.referer, s.sessionCookie) });
    var data = (bodyObj(r).data) || {};
    var prizes = Array.isArray(data.prizes) ? data.prizes : [];
    return { balance: Number(data.currentFee || 0), data: data, prizes: prizes };
  }
  var st = await fetchState();
  var lines = ["[余额] AI豆 " + st.balance];
  for (var t = 0; t < tierNames.length; t++) {
    var p0 = st.prizes.find(function (x) { return x.name === tierNames[t]; });
    if (p0) lines.push("[档位] " + tierNames[t] + " " + Math.round(Number(p0.cost || 0)) + "豆 库存 " + Math.round(Number(p0.stock || 0)));
  }
  if (o.dryRun) { lines.push("[dry-run] 不执行兑换"); return lines; }
  var exchanged = 0;
  for (var round = 0; round < 8; round++) {
    var cur = await fetchState();
    var target = null;
    for (var n = 0; n < tierNames.length; n++) {
      var p = cur.prizes.find(function (x) { return x.name === tierNames[n]; });
      if (!p || p.status !== "WITHOUT") continue;
      if (Number(p.stock || 0) <= MIN_STOCK) continue;
      if (Number(p.cost || 0) > cur.balance) continue;
      target = p; break;
    }
    if (!target) break;
    var stockR = await $.post(API + "/checkStock", JSON.stringify({ prizeId: target.id }), { headers: apiHeaders(s.referer, s.sessionCookie) });
    var left = ((bodyObj(stockR).data) || {}).stock;
    if (typeof left !== "number" || left <= MIN_STOCK) { target.status = "SOLDOUT"; continue; }
    var ex = await $.post(API + "/exchange", JSON.stringify({ prizeId: target.id }), { headers: apiHeaders(s.referer, s.sessionCookie) });
    var resp = bodyObj(ex);
    if (resp.code === "SUCCESS") { lines.push("[兑换] " + target.name + " 成功，去 App「我的奖品」核销"); exchanged++; await sleep(1000); continue; }
    var err = resp.data;
    var reason = { 1: "内部员工不在范围", 2: "今日已抢光", 3: "今日已抢光" }[err] || ("失败 " + err);
    lines.push("[兑换] " + target.name + " " + reason);
    if (err === 1) break;
  }
  if (!exchanged && lines.length <= 1 + tierNames.length) lines.push("[兑换] 本次无可兑档位（豆不足/已兑/抢光）");
  return lines;
}

// ============================================================ 任务 4：评价有礼
async function rateApi(s, method, path, params) {
  var url = QWHD + path;
  var qs = "";
  if (method === "GET" && params && Object.keys(params).length) {
    qs = "?" + Object.keys(params).map(function (k) { return encodeURIComponent(k) + "=" + encodeURIComponent(params[k]); }).join("&");
  }
  var r = method === "GET"
    ? await $.get(url + qs, { headers: apiHeaders(s.referer, s.sessionCookie) })
    : await $.post(url, JSON.stringify(params || {}), { headers: apiHeaders(s.referer, s.sessionCookie) });
  return bodyObj(r);
}
async function taskRate(acc, o) {
  var s = await exchangeSession(acc, ACT_ASSESS);
  var lines = [];
  var st = ((await rateApi(s, "GET", "/assess/markStatus")).data) || {};
  if (st.chance) {
    if (o.dryRun) lines.push("[dry-run] 本周可评价，将评 10 分 +10 评价币");
    else {
      var r = await rateApi(s, "GET", "/assess/assess", { score: 10, time: Date.now() });
      lines.push(r.code === "SUCCESS" ? "满分评价成功，+10 评价币" : ("评价失败: " + (r.code || "?") + " " + (r.msg || "")));
    }
  } else {
    lines.push("本周已评过（上次 " + (st.score != null ? st.score : "?") + " 分）");
  }
  var acc0 = ((await rateApi(s, "POST", "/account/query")).data) || {};
  lines.push("评价币余额 " + (acc0.balance != null ? acc0.balance : "?") + "（累计获得 " + (acc0.income != null ? acc0.income : "?") + "）");
  // 档位表
  var info = ((await rateApi(s, "GET", "/activity/info")).data) || {};
  var meta = {};
  (info.prizes || []).forEach(function (p) { meta[String(p.id)] = p; });
  var pz = ((await rateApi(s, "GET", "/assess/prizeStatus")).data) || {};
  var statusMap = pz.prizeStatusHashMap || {};
  var statusKeys = Object.keys(statusMap).map(String);
  // 兑换：默认兑「2元话费券」；需要时由模块参数 rateExchange 开启
  if (o.rateExchange) {
    var pid = o.rateExchange === "auto" ? null : String(o.rateExchange);
    var target = null;
    if (pid) { if (meta[pid] && statusKeys.indexOf(pid) >= 0) target = meta[pid]; }
    else {
      var cands = info.prizes || [];
      target = cands.find(function (p) { return String(p.name).trim() === "2元话费券" && statusKeys.indexOf(String(p.id)) >= 0; })
        || cands.find(function (p) { return String(p.name).indexOf("话费") >= 0 && statusKeys.indexOf(String(p.id)) >= 0; });
    }
    if (!target) lines.push("兑换: 未找到话费券档位，跳过");
    else {
      var price = Number(target.exchangePrice || 0);
      if (typeof acc0.balance === "number" && price && acc0.balance < price) lines.push("兑换 " + target.name + ": 余额不足（需 " + price + "），先攒币");
      else if (o.dryRun) lines.push("[dry-run] 将兑换 " + target.name + "（" + price + " 币）");
      else {
        var rr = await rateApi(s, "GET", "/assess/redeem", { prizeId: target.id, time: Date.now() });
        lines.push(rr.code === "SUCCESS" ? ("兑换成功: " + target.name + "，48h 内到「我的奖品」") : ("兑换失败: " + (rr.code || "?") + " " + (rr.msg || "")));
      }
    }
  }
  return lines;
}

// ============================================================ 任务 5：周三充值日拼图
async function wedApi(s, path, payload) {
  var r = await $.post(API_WED + "/" + path, JSON.stringify(payload || {}), { headers: apiHeaders(s.referer, s.sessionCookie) });
  var resp = bodyObj(r);
  if (String(resp.code) !== "0") throw new Error(path + " 失败: " + resp.code + " " + (resp.msg || ""));
  return resp.data || {};
}
var PUZZLE_RECEIVE = { 1: "r6", 2: "r5", 3: "r4" };
var RECEIVE_LABELS = { r6: "95折话费券", r5: "9折话费券", r4: "8折话费券" };
var TIER_NAMES_WED = { dp1: "95折", dp2: "9折", dp3: "8折" };
var MANUAL_SKIP_WED = { yqyh: 1, czhf: 1, llym: 1, dlhd: 1 };
function puzzleComplete(pieces) {
  if (!pieces || !Object.keys(pieces).length) return false;
  return Object.keys(pieces).every(function (k) { return String(pieces[k]).match(/^\d+$/) && Number(pieces[k]) >= 1; });
}
async function taskWed(acc, o) {
  // 周三充值日为限时活动：非周三服务端不挂载该插件（queryPictureActInfo 会返回
  // "插件中不包含此路径"）。非周三直接跳过，不换会话、不请求、不计失败。
  var wd = new Date().getDay(); // 0=周日, 3=周三
  if (wd !== 3) return ["非周三（今天周" + [ "日","一","二","三","四","五","六" ][wd] + "），周三充值日未开放，跳过"];
  var s = await exchangeSession(acc, ACT_WED);
  var lines = [];
  try { await wedApi(s, "queryActivityInfo"); } catch (e) {}
  var state = await wedApi(s, "queryPictureActInfo");
  var tasks = await wedApi(s, "taskList");
  var active = parseInt(state.activeIndex || 1, 10);
  lines.push("剩余抽奖次数: " + (state.drawTimes != null ? state.drawTimes : "?") + "，当前拼图 dp" + active + "（" + (TIER_NAMES_WED["dp" + active] || "?") + "）");
  if (o.dryRun) { lines.push("[dry-run] 不做任务不抽奖"); return lines; }
  // 完成任务（黑名单制，直接上报）
  if (Array.isArray(tasks)) {
    for (var i = 0; i < tasks.length; i++) {
      var t = tasks[i];
      var tid = t.taskId;
      if (!tid || MANUAL_SKIP_WED[tid] || t.status === 2) continue;
      try {
        var rr = await $.post(API_WED + "/finishTask", JSON.stringify({ taskId: tid }), { headers: apiHeaders(s.referer, s.sessionCookie) });
        if (String(bodyObj(rr).code) === "0") lines.push("[任务] " + (t.title || tid) + " 完成 +" + (((bodyObj(rr).data) || {}).addDrawTimes || 1) + " 次");
      } catch (e) {}
      await sleep(700);
    }
  }
  // 抽光次数
  var drawn = 0;
  for (var d = 0; d < 30; d++) {
    var cur = await wedApi(s, "queryPictureActInfo");
    var times = parseInt(cur.drawTimes || 0, 10);
    if (times <= 0) break;
    var ai = parseInt(cur.activeIndex || 1, 10);
    var pieces = ((cur.pictureList || {})[String(ai)]) || {};
    if (puzzleComplete(pieces)) break;
    try {
      var dr = await $.post(API_WED + "/drawPicture", JSON.stringify({ round: "dp" + ai }), { headers: apiHeaders(s.referer, s.sessionCookie) });
      if (String(bodyObj(dr).code) !== "0") { lines.push("[抽奖] 停止: " + bodyObj(dr).msg); break; }
      drawn++;
    } catch (e) { break; }
    await sleep(1200);
  }
  lines.push("[抽奖] 本次共抽 " + drawn + " 次");
  // 集齐领券
  var final = await wedApi(s, "queryPictureActInfo");
  var pics = final.pictureList || {};
  for (var idx of Object.keys(pics).sort(function (a, b) { return Number(a) - Number(b); })) {
    if (!puzzleComplete(pics[idx] || {})) continue;
    var rnd = PUZZLE_RECEIVE[Number(idx)];
    if (!rnd) continue;
    var label = RECEIVE_LABELS[rnd] || rnd;
    var rc = await $.post(API_WED + "/receiveNew", JSON.stringify({ round: rnd }), { headers: apiHeaders(s.referer, s.sessionCookie) });
    var rp = bodyObj(rc);
    if (String(rp.code) === "0") lines.push("[领取] " + label + " 成功");
    else if ((rp.msg || "").indexOf("已领取") >= 0) lines.push("[领取] " + label + " 已领过");
    else lines.push("[领取] " + label + " 失败: " + (rp.msg || rp.code));
    await sleep(1200);
  }
  return lines;
}

// ============================================================ 任务 6：拓展活动（游戏/追剧/抽奖/视频）
var ACTS = {
  saturday: {
    name: "周六游戏中心",
    entry: BASE + "/qwhdhub/diy-client/1126086939?A_C_CODE=pXMkQhEmZ7&channelId=P00000119581",
    sign: { doM: "POST", doP: "/qwhdhub/api/diySaturdayGame/clockIn", qM: "POST", qP: "/qwhdhub/api/diySaturdayGame/getClockInStatus" },
    component: "50HQAg0-9YaSW4St7MDT",
    lottery: { component: "50HQAg0-9YaSW4St7MDT", wallet: "remainGameVal", cost: 10, label: "游戏币", weekday: 6, startHour: 12 }
  },
  video: {
    name: "追剧领福利",
    entry: BASE + "/qwhdhub/diy-client/1126082530?A_C_CODE=10hep1ZhkL&channelId=P00000119581",
    sign: { doM: "GET", doP: "/qwhdhub/api/diyVideoDayRedesign/sign/doSign", qM: "GET", qP: "/qwhdhub/api/diyVideoDayRedesign/sign/querySignStatus" },
    component: "4EC96l0-9btuobajC9Yu",
    videoDay: true,
    lottery: { component: "4EC96l0-9btuobajC9Yu", wallet: "remain", cost: 1, label: "次数", weekday: 7 }
  },
  game666: {
    name: "玩游戏抽话费",
    entry: BASE + "/qwhdhub/diy-client/1126090514?A_C_CODE=aEvxYYAV3C&channelId=P00000119581",
    component: "7M6vIq0-TFMj5T-ZGjks"
  }
};
async function gameApi(s, method, path, body, referer) {
  var r = method === "GET"
    ? await $.get(BASE + path, { headers: apiHeaders(referer || s.referer, s.sessionCookie) })
    : await $.post(BASE + path, JSON.stringify(body || {}), { headers: apiHeaders(referer || s.referer, s.sessionCookie) });
  return bodyObj(r);
}
async function runDiyTasks(s, referer, component, o) {
  var resp = await gameApi(s, "GET", "/qwhdhub/diyTask/list/" + component, null, referer);
  var tasks = resp.data || [];
  var todo = tasks.filter(function (t) { return t.taskStage === "UNDO"; });
  if (o.dryRun || !todo.length) return "代币任务 " + tasks.length + " 个，待办 " + todo.length + " 个";
  var done = 0;
  for (var i = 0; i < todo.length; i++) {
    var tid = todo[i].taskId;
    if (!tid) continue;
    await gameApi(s, "POST", "/qwhdhub/diyTask/finish/" + tid, {}, referer);
    var chk = await gameApi(s, "GET", "/qwhdhub/diyTask/list/" + component, null, referer);
    var cur = (chk.data || []).find(function (x) { return x.taskId === tid; });
    if (!cur || cur.taskStage === "DONE") done++;
    await sleep(1000);
  }
  return "代币任务待办 " + todo.length + "，完成 " + done;
}
async function runLottery(s, referer, cfg, o) {
  var rem = await gameApi(s, "POST", "/qwhdhub/diyLottery/period/remain/" + cfg.component, {}, referer);
  if (rem.code !== "SUCCESS") return "抽奖余额查询失败: " + rem.code;
  var d = rem.data || {};
  var wallet = Number(d[cfg.wallet] || 0);
  var n = Math.floor(wallet / cfg.cost);
  var head = "抽奖[" + cfg.label + "] 余额 " + wallet + " → 可抽 " + n + " 次";
  if (o.dryRun || n <= 0) return head;
  var wd = new Date().getDay(); // 0=周日
  if (cfg.weekday && wd !== (cfg.weekday % 7)) return head + "；非窗口日不消耗";
  if (cfg.startHour && new Date().getHours() < cfg.startHour) return head + "；未到开奖时间不消耗";
  var got = [];
  for (var i = 0; i < n; i++) {
    var r = await gameApi(s, "GET", "/qwhdhub/diyLottery/lotterySafely/" + cfg.component, null, referer);
    var won = (r.code === "SUCCESS" && Array.isArray(r.data)) ? r.data[0] : null;
    if (won) got.push(String(won.prizeName || "?"));
    else if (r.code === "NOT_WON") { got.push("未中奖"); break; }
    else { got.push("失败(" + r.code + ")"); break; }
    await sleep(1500);
  }
  return head + "，已抽 " + got.length + " 次: " + got.join("/");
}
async function cmliveSession(s, referer) {
  var r = await $.get(BASE + "/qwhdhub/user/getYDRZToken?targetSourceId=" + CMLIVE_SOURCE_ID, { headers: apiHeaders(referer, s.sessionCookie) });
  var ydrz = ((bodyObj(r).data) || "");
  if (!ydrz) return null;
  var lr = await $.post(CMLIVE_BASE + "/user/auth/cmpassLoginByCmToken", JSON.stringify({ cmpassToken: ydrz }), {
    headers: { "accept": "application/json, text/plain, */*", "origin": "https://v.cmcc-cs.cn", "content-type": "application/json;charset=UTF-8", "user-agent": USER_AGENT }
  });
  var resp = bodyObj(lr);
  var jwt = typeof resp.object === "string" ? resp.object : "";
  if (String(resp.rtnCode) !== "0" || !jwt) return null;
  return jwt;
}
async function cmliveGet(jwt, path, params, referer) {
  var qs = Object.keys(params || {}).map(function (k) { return encodeURIComponent(k) + "=" + encodeURIComponent(params[k]); }).join("&");
  var r = await $.get(CMLIVE_BASE + path + (qs ? "?" + qs : ""), {
    headers: { "accept": "application/json, text/plain, */*", "origin": "https://v.cmcc-cs.cn", "referer": referer, "authorization": jwt, "x-requested-with": "XMLHttpRequest", "user-agent": USER_AGENT }
  });
  return bodyObj(r);
}
async function runVideoDay(s, referer, o) {
  var r = await gameApi(s, "GET", "/qwhdhub/api/diyVideoDayRedesign/task/queryDiyVideoTask", null, referer);
  if (r.code !== "SUCCESS") return "视频任务清单失败: " + r.code;
  var data = r.data || {};
  var todo = (data.undoTodayTaskList || []).filter(function (t) {
    return t.taskStage === "UNDO" && Number(t.todayRemain || 0) > 0 && Number(t.earnOpportunity || 0) > 0;
  });
  if (!todo.length) return "视频任务今日已完成或到上限";
  if (o.dryRun) return "视频任务待办 " + todo.length + " 个";
  var jwt = await cmliveSession(s, referer);
  if (!jwt) return "视频任务失败：视频站登录未成功";
  var VREF = "https://v.cmcc-cs.cn/cmlive/live/feed?id=102518&cmliveChannelId=203&belongChannelId=203&secondChannel=spr&openSelfResearch=1&tagId=157&jtCode=1";
  var okCount = 0;
  for (var round = 0; round < 5; round++) {
    var rr = await gameApi(s, "GET", "/qwhdhub/api/diyVideoDayRedesign/task/queryDiyVideoTask", null, referer);
    var list = ((rr.data || {}).undoTodayTaskList || []).filter(function (t) { return t.taskStage === "UNDO" && Number(t.todayRemain || 0) > 0; });
    if (!list.length) break;
    var task = list[0];
    var jt = String(task.param || "");
    if (jt.indexOf("QWHD_") !== 0 && task.taskId) jt = "QWHD_" + task.taskId;
    var ref = VREF + "&jtToken=" + jt;
    var info = await cmliveGet(jwt, "/advert/lottery/getFiveMinuteTaskInfo", { token: jt }, ref);
    var obj = info.object || {};
    var dd = obj.data || {};
    if (String(info.rtnCode) !== "0" || obj.code !== "SUCCESS" || !dd) break;
    if (String(dd.status) === "0") { okCount++; break; }
    if (String(dd.status) !== "1" || !dd.cToken) break;
    var fin = await cmliveGet(jwt, "/advert/lottery/fiveMinuteTaskFinish", { token: dd.cToken }, ref);
    if (String(fin.rtnCode) === "0" && ((fin.object || {}).data)) okCount++; else break;
    await sleep(1000);
  }
  return "视频任务完成 " + okCount + " 次";
}
async function taskGames(acc, o) {
  var lines = [];
  for (var key in ACTS) {
    var act = ACTS[key];
    try {
      var s = await exchangeSession(acc, act.entry);
      if (act.sign) {
        var q = act.sign.qM === "GET"
          ? await gameApi(s, "GET", act.sign.qP, null, act.referer)
          : await gameApi(s, "POST", act.sign.qP, {}, act.referer);
        var qd = q.data || {};
        var signed = !!(qd.signed || (q.msg || "").indexOf("已签") >= 0 || String(qd.todaySignFlag) === "1");
        if (signed) lines.push(act.name + ": 今日已打卡");
        else if (o.dryRun) lines.push(act.name + ": [dry-run] 未打卡");
        else {
          var dr = act.sign.doM === "GET" ? await gameApi(s, "GET", act.sign.doP, null, act.referer) : await gameApi(s, "POST", act.sign.doP, {}, act.referer);
          lines.push(act.name + ": 打卡" + (dr.code === "SUCCESS" ? "成功" : "失败 " + (dr.msg || "")));
        }
      }
      if (act.component) lines.push(act.name + " " + (await runDiyTasks(s, act.referer || s.referer, act.component, o)));
      if (act.videoDay) lines.push(act.name + " " + (await runVideoDay(s, s.referer, o)));
      if (act.lottery) lines.push(act.name + " " + (await runLottery(s, s.referer, act.lottery, o)));
    } catch (e) { lines.push(act.name + ": 失败 " + e.message); }
    await sleep(1500);
  }
  return lines;
}

// ============================================================ 任务 7：AI豆苗（独立 phone-token 鉴权）
async function cocLogin(ticket) {
  var body = {
    ticket: ticket, ticketType: 11, businessType: "RIGHTS_MARKET",
    wxoaType: "", m1: "", m2: "", s1: "", s2: "", from: "", jsid: ticket
  };
  var r = await $.post(COC_LOGIN, JSON.stringify(body), {
    headers: {
      "accept": "application/json, text/plain, */*",
      "content-type": "application/json;charset=utf-8",
      "origin": "https://dev.coc.10086.cn",
      "user-agent": USER_AGENT
    }
  });
  var resp = bodyObj(r);
  var token = ((resp.data) || {}).token || "";
  return { token: token, resp: resp };
}
async function cocPost(token, path, body) {
  var r = await $.post(COC_BASE + path, JSON.stringify(body || {}), {
    headers: {
      "accept": "application/json, text/plain, */*",
      "content-type": "application/json;charset=utf-8",
      "origin": "https://dev.coc.10086.cn",
      "referer": "https://dev.coc.10086.cn/coc3/canvas/rightsmarket-h5-canvas/online/2026dmycj?pageRecorded=true",
      "user-agent": USER_AGENT,
      "phone": token
    }
  });
  return bodyObj(r);
}
var COC_ACT = 17692, COC_TASKLIST = 55, COC_SIGN = 3115, COC_CHANNEL = "P00000011939", COC_WTAC = "P00000008211_";
async function taskSeed(acc, o) {
  var lines = [];
  if (!acc.coc3_ticket) { lines.push("未配置 coc3_ticket，跳过 AI豆苗"); return lines; }
  lines.push("[凭证] " + cocTicketDiag(acc)); // 每个号都打印票 SID，便于对比是否共用同一张票
  var login = await cocLogin(acc.coc3_ticket);
  var token = login.token || "";
  var tokenSrc = token ? "本次换取新token" : "回退缓存token";
  if (!token) token = loadCocToken(acc.phone);
  if (!token) { lines.push("coc3_ticket 换 token 失败（ticket 可能失效，请重新抓包）"); return lines; }
  saveCocToken(acc.phone, token);
  // 鉴权探测
  var g0 = await cocPost(token, "/api/activity/slgCredits/queryGrowthValue", { activityId: COC_ACT });
  if (g0.resultCode !== 0) { lines.push("coc3 鉴权失效（" + (g0.msg || g0.resultCode) + "）[" + cocTicketDiag(acc) + "/" + tokenSrc + "]，请在App真机登录本号后重抓 coc3_ticket"); return lines; }
  var growth0 = ((g0.data) || {}).growthValue;
  // 签到
  if (!o.noSign) {
    if (o.dryRun) lines.push("[签到] [dry-run] 将检查每日签到");
    else {
      var si = await cocPost(token, "/cmpp-manage/task/getTaskSignInfo", { taskId: COC_SIGN, needQyCredits: 1, needLimit: 0 });
      var count = Number(((si.data) || {}).accumulateCount || 0);
      var stateKey = "cmcc_seed_sign_" + String(acc.phone).slice(-4);
      var last = parseJsonSafe($.getdata(stateKey)) || {};
      if (last.date === todayStrCN()) lines.push("[签到] 今日已签到（本地记录）");
      else {
        var sbody = { taskId: COC_SIGN, channelCode: COC_CHANNEL, needLimit: 0 };
        if (COC_WTAC) { sbody.wtAc = COC_WTAC; sbody.wtAcId = uuid(); }
        var sr = await cocPost(token, "/cmpp-manage/task/accumulateSign", sbody);
        if (sr.resultCode === 0) {
          var awards = sr.data || [];
          var awardText = Array.isArray(awards)
            ? (awards.map(function (a) { return (a && a.awardName) || "奖励"; }).join("、") || "+10 阳光值")
            : ("+10 阳光值");
          lines.push("[签到] 成功：" + awardText);
          $.setdata(JSON.stringify({ date: todayStrCN(), count: count + 1 }), stateKey);
        } else lines.push("[签到] " + ((sr.msg) || ("失败 " + sr.resultCode)));
      }
    }
  }
  // 任务（浏览/直播/分享）
  var tl = await cocPost(token, "/cmpp-manage/task/getGrowthTaskList", { taskListId: COC_TASKLIST });
  var tasks = tl.data || [];
  var todo = tasks.filter(function (t) { return t.isFinish === 0; });
  if (o.dryRun) lines.push("[任务] 待办 " + todo.length + " 个（正式运行自动完成浏览/分享类）");
  else {
    var done = 0;
    for (var i = 0; i < todo.length; i++) {
      var t = todo[i], ttype = t.taskType, tid = t.taskId;
      if (ttype === 3 || ttype === 6) continue; // 订购/邀请不代做
      if (ttype !== 1 && ttype !== 2 && ttype !== 4 && ttype !== 5) continue;
      var target = "";
      var um = String(t.unfinishRedirectUrl || "").match(/\/online\/([^/?#]+)/);
      if (um) target = um[1];
      if (ttype !== 2 && !target) continue;
      var resp = ttype === 2
        ? await cocPost(token, "/cmpp-manage/task/share", { channelCode: COC_CHANNEL, visitUrl: "2026dmycj", taskId: tid })
        : await cocPost(token, "/cmpp-manage/task/visit", { channelCode: COC_CHANNEL, visitUrl: target, taskId: tid });
      if (resp.resultCode === 0) done++;
      await sleep(900);
    }
    lines.push("[任务] 待办 " + todo.length + "，完成 " + done + "（订购/邀请类跳过）");
  }
  // 领取阳光值气泡
  var home = await cocPost(token, "/api/activity/slgCredits/getSlgCreditsHomePage", { activityId: COC_ACT });
  var records = (((home.data) || {}).unreceivedCreditsVOList) || [];
  if (!records.length) lines.push("[领取] 待领阳光值：无");
  else if (o.dryRun) lines.push("[领取][dry-run] 待领 " + records.length + " 条");
  else {
    var got = 0;
    for (var j = 0; j < records.length; j++) {
      var rec = records[j];
      var cr = await cocPost(token, "/api/activity/slgCredits/getGrowthBubble", {
        activityId: COC_ACT, creditsRecordId: rec.recordId, referer: "2026dmycj", channelNo: COC_CHANNEL
      });
      if (cr.resultCode === 0) got += Number(rec.showNum || 0);
      await sleep(600);
    }
    lines.push("[领取] 领取 " + records.length + " 条，阳光值 +" + got);
  }
  var g1resp = await cocPost(token, "/api/activity/slgCredits/queryGrowthValue", { activityId: COC_ACT });
  lines.push("[阳光值] " + (growth0 != null ? growth0 : "?") + " → " + (((g1resp.data) || {}).growthValue != null ? g1resp.data.growthValue : "?"));
  return lines;
}

// ============================================================ 任务 7.5：幸运三日签（累签 + 连签抽奖，复用 coc3 体系）。
var L3_TASKID = 3157, L3_SIGN_CHANNEL = "P00000050508", L3_WTAC = "P00000050508_";
var L3_LOTTERY_CHANNEL = "P00000011939", L3_LOTTERY_REFERER = "271rrlhlbld";
var L3_LOTTERY_ACTS = [{ id: 17788, name: "第2天" }, { id: 17789, name: "第3天" }];
async function taskLucky3(acc, o) {
  var lines = [];
  if (!acc.coc3_ticket) { lines.push("未配置 coc3_ticket，跳过幸运三日签"); return lines; }
  var login = await cocLogin(acc.coc3_ticket);
  var token = login.token || loadCocToken(acc.phone);
  if (!token) { lines.push("coc3_ticket 换 token 失败（ticket 可能失效，请重新抓包）"); return lines; }
  saveCocToken(acc.phone, token);
  var wtAcId = uuid(); 
  var vis = await cocPost(token, "/cmpp-manage/lottery/checkConsecutiveLotteryVisibility", {});
  if (!((vis.data) || {}).visible) { lines.push("活动未开放/已结束，跳过"); return lines; }
  var si = await cocPost(token, "/cmpp-manage/task/getTaskSignInfo", { taskId: L3_TASKID, needLimit: 0 });
  var sd = si.data || {};
  if (sd.accumulateCount == null) {
    lines.push("coc3 鉴权失效或活动未开放（" + (si.msg || si.code || "无返回") + "）[" + cocTicketDiag(acc) + "]，请在App真机登录本号后重抓 coc3_ticket");
    return lines;
  }
  var cnt = Number(sd.accumulateCount || 0);
  // 签到
  var stateKey = "cmcc_lucky3_sign_" + String(acc.phone).slice(-4);
  var last = parseJsonSafe($.getdata(stateKey)) || {};
  if (o.noSign) lines.push("[签到] 已跳过（noSign）");
  else if (last.date === todayStrCN()) lines.push("[签到] 今日已签（累签 " + cnt + " 天，本地记录）");
  else if (o.dryRun) lines.push("[签到][dry-run] 今日可签（累签 " + cnt + " 天）");
  else {
    var sbody = { taskId: L3_TASKID, channelCode: L3_SIGN_CHANNEL, needLimit: 0, wtAc: L3_WTAC, wtAcId: wtAcId };
    var sr = await cocPost(token, "/cmpp-manage/task/accumulateSign", sbody);
    if (Array.isArray(sr.data) || sr.msg === "success") {
      var names = Array.isArray(sr.data)
        ? sr.data.map(function (a) { return (a && (a.awardName || a.skuName)) || "奖励"; }).filter(Boolean).join("、")
        : "";
      lines.push("[签到] 成功" + (names ? "：" + names : "") + "（累签 " + (cnt + 1) + " 天）");
      $.setdata(JSON.stringify({ date: todayStrCN(), count: cnt + 1 }), stateKey);
    } else lines.push("[签到] " + (sr.msg || ("失败 " + sr.code)));
  }
  // 连签抽奖：逐活动查剩余次数，有次数就抽（单次上限 5 次防跑飞）
  if (o.dryRun) { lines.push("[抽奖][dry-run] 已跳过检查"); return lines; }
  var got = 0;
  for (var i = 0; i < L3_LOTTERY_ACTS.length; i++) {
    var act = L3_LOTTERY_ACTS[i];
    var rc = await cocPost(token, "/cmpp-manage/lottery/residueLotteryCount", { activityId: act.id });
    var times = Number(rc.data || 0);
    if (!(times > 0)) continue;
    for (var k = 0; k < times && k < 5; k++) {
      var lbody = {
        activityId: act.id, channelNo: L3_LOTTERY_CHANNEL, referer: L3_LOTTERY_REFERER,
        wtAc: L3_WTAC, wtAcId: wtAcId, manualReceive: true
      };
      var lr = await cocPost(token, "/cmpp-manage/lottery/lottery", lbody);
      var prize = (((lr.data || {}).activitySales) || {}).salesUnitName || "";
      if (lr.code === "60000" || lr.msg === "您中奖了!") {
        lines.push("[抽奖] " + act.name + "：" + (prize || "中奖") + "（" + (lr.msg || "成功") + "）");
        got++;
      } else {
        lines.push("[抽奖] " + act.name + "：" + (lr.msg || ("失败 " + lr.code)));
        break;
      }
      await sleep(700);
    }
  }
  if (!got) lines.push("[抽奖] 暂无可抽次数");
  return lines;
}

// ============================================================ 任务 8：假期秒杀
var SEK_STOP = { PRIZE_NO_STOCK: 1, ZONE_TODAY_COMPLETE: 1, PRIZE_LIMIT_DAY: 1, PRIZE_LIMIT_MONTH: 1, PRIZE_RESTRIC_LIMIT: 1, WORK_ORDER_RESTRIC_LIMIT: 1 };
async function taskSeckill(acc, o) {
  var lines = [];
  var s = await exchangeSession(acc);
  var stR = await $.post(API_MARK + "/markSeckill/sysTime", "{}", { headers: apiHeaders(s.referer, s.sessionCookie) });
  var srvMs = ((bodyObj(stR).data) || {}).sysTime || Date.now();
  var offset = srvMs - Date.now();
  var cfgR = await $.post(API_MARK + "/markSeckill/secConfig", "{}", { headers: apiHeaders(s.referer, s.sessionCookie) });
  var d = bodyObj(cfgR).data || {};
  var zones = (((d.secKillData) || {}).secKillZones) || [];
  if (!Array.isArray(zones) || !zones.length) { lines.push("秒杀：暂无场次（活动未配置/已结束）"); return lines; }
  var nowSrv = Date.now() + offset;
  var zone = null, active = false;
  for (var i = 0; i < zones.length; i++) {
    if (Number(zones[i].startTime) <= nowSrv && nowSrv <= Number(zones[i].endTime)) { zone = zones[i]; active = true; break; }
  }
  if (!zone) {
    var future = zones.filter(function (z) { return Number(z.startTime) > nowSrv; }).sort(function (a, b) { return Number(a.startTime) - Number(b.startTime); });
    zone = future[0];
  }
  if (!zone) { lines.push("秒杀：今日场次已结束"); return lines; }
  var prize = zone.prize || {};
  if (String(prize.status) === "1") { lines.push("秒杀：" + (prize.name || "") + " 今日已抢到"); return lines; }
  if (prize.leaveStock === 0) { lines.push("秒杀：库存已抢完，不发起"); return lines; }
  lines.push("秒杀场次 " + prize.name + "（secId=" + zone.id + "，库存 " + (prize.leaveStock != null ? prize.leaveStock : "?") + "）");
  // 资格：当日签到
  var tm = await $.post(API_MARK + "/markSeckill/todayMarkStatus", "{}", { headers: apiHeaders(s.referer, s.sessionCookie) });
  var eligible = (((bodyObj(tm).data) || {}).markStatus) === "marked";
  if (!eligible) {
    var today = new Date(Date.now() + offset);
    var ds = "" + today.getFullYear() + pad2(today.getMonth() + 1) + pad2(today.getDate());
    await doMark(s, ds);
    tm = await $.post(API_MARK + "/markSeckill/todayMarkStatus", "{}", { headers: apiHeaders(s.referer, s.sessionCookie) });
    eligible = (((bodyObj(tm).data) || {}).markStatus) === "marked";
  }
  if (!eligible) { lines.push("秒杀：补签后仍无资格"); return lines; }
  if (o.dryRun) { lines.push("[dry-run] 校时/资格/场次检查完毕，不抢"); return lines; }
  // 等到开抢（提前 lead 秒）
  var lead = Number(o.lead || 0.4);
  var targetLocal = Number(zone.startTime) - offset - lead * 1000;
  var waitMs = targetLocal - Date.now();
  if (waitMs > 0 && waitMs < 10 * 60 * 1000) await sleep(waitMs); // 最多等 10 分钟
  var attempts = Number(o.maxAttempts || 6);
  var payload = JSON.stringify({ secId: String(zone.id), prizeId: String(prize.id) });
  var reason = "";
  for (var a = 1; a <= attempts; a++) {
    var rr = await $.post(API_MARK + "/markSeckill/redeem", payload, { headers: apiHeaders(s.referer, s.sessionCookie) });
    var rp = bodyObj(rr);
    lines.push("第" + a + "发: " + rp.code + " " + (rp.status || "") + " " + (rp.msg || ""));
    if (rp.code === "SUCCESS") { lines.push("秒杀成功！去「我的奖品」核销"); return lines; }
    if (SEK_STOP[rp.status]) { reason = "停止: " + rp.status; break; }
    await sleep(rp.status === "NOT_TIME_IN" ? 50 : Number(o.interval || 0.35) * 1000);
  }
  return lines;
}

// ============================================================ 任务 9：话费查询（纯 JS AES-128-CBC）
// 密钥嵌在充值页 JS：key = iv = "043AOQGK6ykklyZA"
var FEE_KEY = "043AOQGK6ykklyZA";
var AES = (function () {
  var S = [], IS = [];
  (function () {
    // 用 GF(2^8)（生成元 3）构造乘法逆元，再做仿射变换，生成标准 AES S-box
    function xtime(x) { return ((x << 1) ^ ((x & 0x80) ? 0x1B : 0)) & 0xFF; }
    function gmul(a, b) { var p = 0; for (var i = 0; i < 8; i++) { if (b & 1) p ^= a; b = (b >> 1) & 0xFF; a = xtime(a); } return p & 0xFF; }
    var exp = new Array(256), log = new Array(256), aa = 1;
    for (var k = 0; k < 255; k++) { exp[k] = aa; log[aa] = k; aa = gmul(aa, 3); }
    function ginv(a) { return a === 0 ? 0 : exp[(255 - log[a]) % 255]; }
    function affine(x) {
      var r = x;
      for (var s = 1; s < 5; s++) r ^= ((x << s) | (x >>> (8 - s))) & 0xFF;
      return (r ^ 0x63) & 0xFF;
    }
    for (var n = 0; n < 256; n++) {
      var sv = affine(ginv(n));
      S[n] = sv;
      IS[sv] = n;
    }
  })();
  function xtime(x) { return ((x << 1) ^ ((x & 0x80) ? 0x1B : 0)) & 0xFF; }
  function expandKey(key) {
    var w = [], Nk = key.length / 4, Nr = Nk + 6;
    for (var i = 0; i < Nk; i++) w[i] = [key[4 * i], key[4 * i + 1], key[4 * i + 2], key[4 * i + 3]];
    var rcon = [0x01, 0x02, 0x04, 0x08, 0x10, 0x20, 0x40, 0x80, 0x1B, 0x36];
    for (var j = Nk; j < 4 * (Nr + 1); j++) {
      var t = w[j - 1].slice();
      if (j % Nk === 0) {
        t = [S[t[1]] ^ rcon[j / Nk - 1], S[t[2]], S[t[3]], S[t[0]]];
      } else if (Nk > 6 && j % Nk === 4) t = [S[t[0]], S[t[1]], S[t[2]], S[t[3]]];
      w[j] = [w[j - Nk][0] ^ t[0], w[j - Nk][1] ^ t[1], w[j - Nk][2] ^ t[2], w[j - Nk][3] ^ t[3]];
    }
    return { w: w, Nr: Nr };
  }
  function addRoundKey(st, w, r) {
    for (var c = 0; c < 4; c++) for (var row = 0; row < 4; row++) st[c * 4 + row] ^= w[r * 4 + c][row];
  }
  function subBytes(st, box) { for (var i = 0; i < 16; i++) st[i] = box[st[i]]; }
  function shiftRows(st) {
    var t = st.slice();
    for (var r = 1; r < 4; r++) for (var c = 0; c < 4; c++) st[c * 4 + r] = t[((c + r) % 4) * 4 + r];
  }
  function invShiftRows(st) {
    var t = st.slice();
    for (var r = 1; r < 4; r++) for (var c = 0; c < 4; c++) st[((c + r) % 4) * 4 + r] = t[c * 4 + r];
  }
  function mixColumns(st) {
    for (var c = 0; c < 4; c++) {
      var a = st[c * 4], b = st[c * 4 + 1], d = st[c * 4 + 2], e = st[c * 4 + 3];
      st[c * 4] = xtime(a) ^ (xtime(b) ^ b) ^ d ^ e;
      st[c * 4 + 1] = a ^ xtime(b) ^ (xtime(d) ^ d) ^ e;
      st[c * 4 + 2] = a ^ b ^ xtime(d) ^ (xtime(e) ^ e);
      st[c * 4 + 3] = (xtime(a) ^ a) ^ b ^ d ^ xtime(e);
    }
  }
  function invMixColumns(st) {
    function mul(a, b) { var r = 0; while (b) { if (b & 1) r ^= a; a = xtime(a); b >>= 1; } return r & 0xFF; }
    for (var c = 0; c < 4; c++) {
      var a = st[c * 4], b = st[c * 4 + 1], d = st[c * 4 + 2], e = st[c * 4 + 3];
      st[c * 4] = mul(a, 14) ^ mul(b, 11) ^ mul(d, 13) ^ mul(e, 9);
      st[c * 4 + 1] = mul(a, 9) ^ mul(b, 14) ^ mul(d, 11) ^ mul(e, 13);
      st[c * 4 + 2] = mul(a, 13) ^ mul(b, 9) ^ mul(d, 14) ^ mul(e, 11);
      st[c * 4 + 3] = mul(a, 11) ^ mul(b, 13) ^ mul(d, 9) ^ mul(e, 14);
    }
  }
  function encryptBlock(block, key) {
    var k = expandKey(key), st = block.slice(), w = k.w, Nr = k.Nr;
    addRoundKey(st, w, 0);
    for (var r = 1; r < Nr; r++) { subBytes(st, S); shiftRows(st); mixColumns(st); addRoundKey(st, w, r); }
    subBytes(st, S); shiftRows(st); addRoundKey(st, w, Nr);
    return st;
  }
  function decryptBlock(block, key) {
    var k = expandKey(key), st = block.slice(), w = k.w, Nr = k.Nr;
    addRoundKey(st, w, Nr);
    for (var r = Nr - 1; r >= 1; r--) { invShiftRows(st); subBytes(st, IS); addRoundKey(st, w, r); invMixColumns(st); }
    invShiftRows(st); subBytes(st, IS); addRoundKey(st, w, 0);
    return st;
  }
  // UTF-8 编解码：完整支持 1~4 字节（含 emoji 等增补字符，JS 里为 UTF-16 代理对）。
  // 旧实现只处理到 3 字节，遇到券名里的 emoji 会解出损坏的 JSON（Unterminated string）。
  function strToBytes(str) {
    var out = [], i = 0;
    str = String(str);
    for (i = 0; i < str.length; i++) {
      var c = str.charCodeAt(i);
      if (c < 0x80) {
        out.push(c);
      } else if (c < 0x800) {
        out.push(0xC0 | (c >> 6), 0x80 | (c & 0x3F));
      } else if (c >= 0xD800 && c <= 0xDBFF && i + 1 < str.length) {
        // 高代理项 + 低代理项 → 4 字节 UTF-8
        var lo = str.charCodeAt(i + 1);
        if (lo >= 0xDC00 && lo <= 0xDFFF) {
          var cp = 0x10000 + ((c - 0xD800) << 10) + (lo - 0xDC00);
          out.push(0xF0 | (cp >> 18), 0x80 | ((cp >> 12) & 0x3F), 0x80 | ((cp >> 6) & 0x3F), 0x80 | (cp & 0x3F));
          i++;
        } else {
          out.push(0xEF, 0xBF, 0xBD); // 孤立代理 → 替换符
        }
      } else if (c >= 0xDC00 && c <= 0xDFFF) {
        out.push(0xEF, 0xBF, 0xBD); // 孤立低代理 → 替换符
      } else {
        out.push(0xE0 | (c >> 12), 0x80 | ((c >> 6) & 0x3F), 0x80 | (c & 0x3F));
      }
    }
    return out;
  }
  function bytesToStr(bytes) {
    var out = "", i = 0;
    while (i < bytes.length) {
      var c = bytes[i++] & 0xFF;
      if (c < 0x80) {
        out += String.fromCharCode(c);
      } else if (c >= 0xC0 && c < 0xE0 && i < bytes.length) {
        out += String.fromCharCode(((c & 0x1F) << 6) | (bytes[i++] & 0x3F));
      } else if (c >= 0xE0 && c < 0xF0 && i + 1 < bytes.length) {
        var b1 = bytes[i++] & 0x3F, b2 = bytes[i++] & 0x3F;
        out += String.fromCharCode(((c & 0x0F) << 12) | (b1 << 6) | b2);
      } else if (c >= 0xF0 && c < 0xF8 && i + 2 < bytes.length) {
        // 4 字节 → UTF-16 代理对
        var b1 = bytes[i++] & 0x3F, b2 = bytes[i++] & 0x3F, b3 = bytes[i++] & 0x3F;
        var cp = ((c & 0x07) << 18) | (b1 << 12) | (b2 << 6) | b3;
        var v = cp - 0x10000;
        out += String.fromCharCode(0xD800 | (v >> 10), 0xDC00 | (v & 0x3FF));
      } else {
        out += String.fromCharCode(c); // 非法字节兜底
      }
    }
    return out;
  }
  function cbcEncrypt(text, keyStr, ivStr) {
    var key = strToBytes(keyStr), iv = strToBytes(ivStr || keyStr);
    var data = strToBytes(text);
    var pad = 16 - (data.length % 16);
    for (var p = 0; p < pad; p++) data.push(pad);
    var out = [], prev = iv.slice();
    for (var o = 0; o < data.length; o += 16) {
      var block = data.slice(o, o + 16);
      for (var x = 0; x < 16; x++) block[x] ^= prev[x];
      var enc = encryptBlock(block, key);
      out = out.concat(enc); prev = enc;
    }
    return out;
  }
  function cbcDecrypt(bytes, keyStr, ivStr) {
    var key = strToBytes(keyStr), iv = strToBytes(ivStr || keyStr);
    var out = [], prev = iv.slice();
    for (var o = 0; o < bytes.length; o += 16) {
      var block = bytes.slice(o, o + 16);
      var dec = decryptBlock(block, key);
      for (var x = 0; x < 16; x++) out.push(dec[x] ^ prev[x]);
      prev = block;
    }
    var pad = out[out.length - 1];
    if (pad > 0 && pad <= 16) out = out.slice(0, out.length - pad);
    return bytesToStr(out);
  }
  return { cbcEncrypt: cbcEncrypt, cbcDecrypt: cbcDecrypt };
})();
// base64（无 Node Buffer / btoa 环境下的兜底）
// ------------------------------------------------------------ MD5 / HMAC-MD5（领券中心签名用，纯 JS，无 crypto 依赖；源自 blueimp-md5 MIT）
var MD5Lib = (function () {
  function safeAdd(x, y) {
    var lsw = (x & 0xffff) + (y & 0xffff)
    var msw = (x >> 16) + (y >> 16) + (lsw >> 16)
    return (msw << 16) | (lsw & 0xffff)
  }
  function bitRotateLeft(num, cnt) {
    return (num << cnt) | (num >>> (32 - cnt))
  }
  function md5cmn(q, a, b, x, s, t) {
    return safeAdd(bitRotateLeft(safeAdd(safeAdd(a, q), safeAdd(x, t)), s), b)
  }
  function md5ff(a, b, c, d, x, s, t) {
    return md5cmn((b & c) | (~b & d), a, b, x, s, t)
  }
  function md5gg(a, b, c, d, x, s, t) {
    return md5cmn((b & d) | (c & ~d), a, b, x, s, t)
  }
  function md5hh(a, b, c, d, x, s, t) {
    return md5cmn(b ^ c ^ d, a, b, x, s, t)
  }
  function md5ii(a, b, c, d, x, s, t) {
    return md5cmn(c ^ (b | ~d), a, b, x, s, t)
  }
  function binlMD5(x, len) {
    x[len >> 5] |= 0x80 << len % 32
    x[(((len + 64) >>> 9) << 4) + 14] = len
    var i
    var olda
    var oldb
    var oldc
    var oldd
    var a = 1732584193
    var b = -271733879
    var c = -1732584194
    var d = 271733878
    for (i = 0; i < x.length; i += 16) {
      olda = a
      oldb = b
      oldc = c
      oldd = d
      a = md5ff(a, b, c, d, x[i], 7, -680876936)
      d = md5ff(d, a, b, c, x[i + 1], 12, -389564586)
      c = md5ff(c, d, a, b, x[i + 2], 17, 606105819)
      b = md5ff(b, c, d, a, x[i + 3], 22, -1044525330)
      a = md5ff(a, b, c, d, x[i + 4], 7, -176418897)
      d = md5ff(d, a, b, c, x[i + 5], 12, 1200080426)
      c = md5ff(c, d, a, b, x[i + 6], 17, -1473231341)
      b = md5ff(b, c, d, a, x[i + 7], 22, -45705983)
      a = md5ff(a, b, c, d, x[i + 8], 7, 1770035416)
      d = md5ff(d, a, b, c, x[i + 9], 12, -1958414417)
      c = md5ff(c, d, a, b, x[i + 10], 17, -42063)
      b = md5ff(b, c, d, a, x[i + 11], 22, -1990404162)
      a = md5ff(a, b, c, d, x[i + 12], 7, 1804603682)
      d = md5ff(d, a, b, c, x[i + 13], 12, -40341101)
      c = md5ff(c, d, a, b, x[i + 14], 17, -1502002290)
      b = md5ff(b, c, d, a, x[i + 15], 22, 1236535329)
      a = md5gg(a, b, c, d, x[i + 1], 5, -165796510)
      d = md5gg(d, a, b, c, x[i + 6], 9, -1069501632)
      c = md5gg(c, d, a, b, x[i + 11], 14, 643717713)
      b = md5gg(b, c, d, a, x[i], 20, -373897302)
      a = md5gg(a, b, c, d, x[i + 5], 5, -701558691)
      d = md5gg(d, a, b, c, x[i + 10], 9, 38016083)
      c = md5gg(c, d, a, b, x[i + 15], 14, -660478335)
      b = md5gg(b, c, d, a, x[i + 4], 20, -405537848)
      a = md5gg(a, b, c, d, x[i + 9], 5, 568446438)
      d = md5gg(d, a, b, c, x[i + 14], 9, -1019803690)
      c = md5gg(c, d, a, b, x[i + 3], 14, -187363961)
      b = md5gg(b, c, d, a, x[i + 8], 20, 1163531501)
      a = md5gg(a, b, c, d, x[i + 13], 5, -1444681467)
      d = md5gg(d, a, b, c, x[i + 2], 9, -51403784)
      c = md5gg(c, d, a, b, x[i + 7], 14, 1735328473)
      b = md5gg(b, c, d, a, x[i + 12], 20, -1926607734)
      a = md5hh(a, b, c, d, x[i + 5], 4, -378558)
      d = md5hh(d, a, b, c, x[i + 8], 11, -2022574463)
      c = md5hh(c, d, a, b, x[i + 11], 16, 1839030562)
      b = md5hh(b, c, d, a, x[i + 14], 23, -35309556)
      a = md5hh(a, b, c, d, x[i + 1], 4, -1530992060)
      d = md5hh(d, a, b, c, x[i + 4], 11, 1272893353)
      c = md5hh(c, d, a, b, x[i + 7], 16, -155497632)
      b = md5hh(b, c, d, a, x[i + 10], 23, -1094730640)
      a = md5hh(a, b, c, d, x[i + 13], 4, 681279174)
      d = md5hh(d, a, b, c, x[i], 11, -358537222)
      c = md5hh(c, d, a, b, x[i + 3], 16, -722521979)
      b = md5hh(b, c, d, a, x[i + 6], 23, 76029189)
      a = md5hh(a, b, c, d, x[i + 9], 4, -640364487)
      d = md5hh(d, a, b, c, x[i + 12], 11, -421815835)
      c = md5hh(c, d, a, b, x[i + 15], 16, 530742520)
      b = md5hh(b, c, d, a, x[i + 2], 23, -995338651)
      a = md5ii(a, b, c, d, x[i], 6, -198630844)
      d = md5ii(d, a, b, c, x[i + 7], 10, 1126891415)
      c = md5ii(c, d, a, b, x[i + 14], 15, -1416354905)
      b = md5ii(b, c, d, a, x[i + 5], 21, -57434055)
      a = md5ii(a, b, c, d, x[i + 12], 6, 1700485571)
      d = md5ii(d, a, b, c, x[i + 3], 10, -1894986606)
      c = md5ii(c, d, a, b, x[i + 10], 15, -1051523)
      b = md5ii(b, c, d, a, x[i + 1], 21, -2054922799)
      a = md5ii(a, b, c, d, x[i + 8], 6, 1873313359)
      d = md5ii(d, a, b, c, x[i + 15], 10, -30611744)
      c = md5ii(c, d, a, b, x[i + 6], 15, -1560198380)
      b = md5ii(b, c, d, a, x[i + 13], 21, 1309151649)
      a = md5ii(a, b, c, d, x[i + 4], 6, -145523070)
      d = md5ii(d, a, b, c, x[i + 11], 10, -1120210379)
      c = md5ii(c, d, a, b, x[i + 2], 15, 718787259)
      b = md5ii(b, c, d, a, x[i + 9], 21, -343485551)
      a = safeAdd(a, olda)
      b = safeAdd(b, oldb)
      c = safeAdd(c, oldc)
      d = safeAdd(d, oldd)
    }
    return [a, b, c, d]
  }
  function binl2rstr(input) {
    var i
    var output = ''
    var length32 = input.length * 32
    for (i = 0; i < length32; i += 8) {
      output += String.fromCharCode((input[i >> 5] >>> i % 32) & 0xff)
    }
    return output
  }
  function rstr2binl(input) {
    var i
    var output = []
    output[(input.length >> 2) - 1] = undefined
    for (i = 0; i < output.length; i += 1) {
      output[i] = 0
    }
    var length8 = input.length * 8
    for (i = 0; i < length8; i += 8) {
      output[i >> 5] |= (input.charCodeAt(i / 8) & 0xff) << i % 32
    }
    return output
  }
  function rstrMD5(s) {
    return binl2rstr(binlMD5(rstr2binl(s), s.length * 8))
  }
  function rstrHMACMD5(key, data) {
    var i
    var bkey = rstr2binl(key)
    var ipad = []
    var opad = []
    var hash
    ipad[15] = opad[15] = undefined
    if (bkey.length > 16) {
      bkey = binlMD5(bkey, key.length * 8)
    }
    for (i = 0; i < 16; i += 1) {
      ipad[i] = bkey[i] ^ 0x36363636
      opad[i] = bkey[i] ^ 0x5c5c5c5c
    }
    hash = binlMD5(ipad.concat(rstr2binl(data)), 512 + data.length * 8)
    return binl2rstr(binlMD5(opad.concat(hash), 512 + 128))
  }
  function rstr2hex(input) {
    var hexTab = '0123456789abcdef'
    var output = ''
    var x
    var i
    for (i = 0; i < input.length; i += 1) {
      x = input.charCodeAt(i)
      output += hexTab.charAt((x >>> 4) & 0x0f) + hexTab.charAt(x & 0x0f)
    }
    return output
  }
  function str2rstrUTF8(input) {
    return unescape(encodeURIComponent(input))
  }
  function rawMD5(s) {
    return rstrMD5(str2rstrUTF8(s))
  }
  function hexMD5(s) {
    return rstr2hex(rawMD5(s))
  }
  function rawHMACMD5(k, d) {
    return rstrHMACMD5(str2rstrUTF8(k), str2rstrUTF8(d))
  }
  function hexHMACMD5(k, d) {
    return rstr2hex(rawHMACMD5(k, d))
  }
  var EMPTY_KEY_64 = (function () { var s = ""; for (var i = 0; i < 64; i++) s += "\u0000"; return s; })();
  function md5(s) { return hexMD5(s); }
  function hmacMd5(msg) { return hexHMACMD5(EMPTY_KEY_64, msg); }
  return { md5: md5, hmacMd5: hmacMd5 };
})();
var B64 = {
  _c: "ABCDEFGHIJKLMNOPQRSTUVWXYZabcdefghijklmnopqrstuvwxyz0123456789+/",
  enc: function (bytes) {
    var out = "", c = this._c;
    for (var i = 0; i < bytes.length; i += 3) {
      var a = bytes[i], b = bytes[i + 1], d = bytes[i + 2];
      out += c[a >> 2];
      out += c[((a & 3) << 4) | ((b == null ? 0 : b) >> 4)];
      out += (b == null) ? "=" : c[((b & 15) << 2) | ((d == null ? 0 : d) >> 6)];
      out += (d == null) ? "=" : c[d & 63];
    }
    return out;
  },
  dec: function (str) {
    var out = [], c = this._c;
    str = String(str).replace(/=+$/, "");
    for (var i = 0; i < str.length; i += 4) {
      var a = c.indexOf(str[i]), b = c.indexOf(str[i + 1]), d = c.indexOf(str[i + 2]), e = c.indexOf(str[i + 3]);
      out.push((a << 2) | (b >> 4));
      if (d >= 0) out.push(((b & 15) << 4) | (d >> 2));
      if (e >= 0) out.push(((d & 3) << 6) | e);
    }
    return out;
  }
};
function feeEnc(phone) {
  var bytes = AES.cbcEncrypt(phone, FEE_KEY); // 已含 PKCS7 + CBC
  var b1 = B64.enc(bytes);
  // 第二层 base64：对 b1 字符串的 ASCII 字节再编码
  var b1bytes = [];
  for (var i = 0; i < b1.length; i++) b1bytes.push(b1.charCodeAt(i));
  return B64.enc(b1bytes);
}
function feeDec(nestedB64) {
  var b1bytes = B64.dec(nestedB64);
  var b1 = "";
  for (var i = 0; i < b1bytes.length; i++) b1 += String.fromCharCode(b1bytes[i]);
  var ct = B64.dec(b1);
  return parseJsonSafe(AES.cbcDecrypt(ct, FEE_KEY)) || {};
}
// ---------------- 领券中心封包工具（touch.10086.cn，同 FEE_KEY 的 AES-CBC 体系）
var VOUCHER_KEY = "043AOQGK6ykklyZA";
var VOUCHER_SALT = "B3A128FA";
var VOUCHER_BASE = "https://touch.10086.cn";
var VOUCHER_UA = "Mozilla/5.0 (iPhone; CPU iPhone OS 18_7 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko) Mobile/15E148/wkwebview leadeon/12.5.2/CMCCIT";
function b64EncBytes(bytes) { return B64.enc(bytes); }
function strToAsciiBytes(s) { var o = []; for (var i = 0; i < s.length; i++) o.push(s.charCodeAt(i) & 0xff); return o; }
// 双层 base64：JSON -> AES-CBC -> b64 -> 对 b64 的 ASCII 再 b64
function voucherEncode(obj) {
  var text = (typeof obj === "string") ? obj : JSON.stringify(obj);
  var ct = AES.cbcEncrypt(text, VOUCHER_KEY);
  var b1 = B64.enc(ct);
  return B64.enc(strToAsciiBytes(b1));
}
function voucherDecodeDouble(val) {
  // 外层 base64 可能被传输层改写：去空白 + 兼容 URL-safe 字符（-/ _）
  var outer = String(val).replace(/\s+/g, "").replace(/-/g, "+").replace(/_/g, "/");
  var b1bytes = B64.dec(outer);
  var b1 = ""; for (var i = 0; i < b1bytes.length; i++) b1 += String.fromCharCode(b1bytes[i]);
  var ct = B64.dec(b1.replace(/\s+/g, ""));
  return AES.cbcDecrypt(ct, VOUCHER_KEY);
}
// 券池 JSON 容错解析：服务端偶发在明文末尾带脏字节，标准 JSON.parse 会报
// "Unterminated string"。严格解析失败后，退化为截取首尾大括号 / 逐个右括号回退；
// 仍失败则把解密串长度与尾部片段写进日志，便于下次拿到真实响应后精准定位。
function voucherParsePool(text) {
  var s = String(text == null ? "" : text);
  try { return JSON.parse(s); } catch (e) {}
  var a = s.indexOf("{"), b = s.lastIndexOf("}");
  if (a >= 0 && b > a) {
    try { return JSON.parse(s.slice(a, b + 1)); } catch (e2) {}
    for (var i = b - 1; i > a; i--) {
      if (s[i] === "}") { try { return JSON.parse(s.slice(a, i + 1)); } catch (e3) {} }
    }
  }
  var tail = s.slice(-80).replace(/[\x00-\x1f]/g, "?");
  throw new Error("Unterminated string（解包长度 " + s.length + "，尾部: " + tail + "）");
}
// 单层 base64：initMessage 的 data 字段
function voucherEncodeSingle(obj) {
  var text = (typeof obj === "string") ? obj : JSON.stringify(obj);
  return B64.enc(AES.cbcEncrypt(text, VOUCHER_KEY));
}
function voucherSign(uid) { return MD5Lib.hmacMd5(VOUCHER_SALT + uid + VOUCHER_SALT); }
function uidFromToken(token) {
  var parts = String(token || "").split(";");
  for (var i = 0; i < parts.length; i++) {
    var kv = parts[i].trim(), eq = kv.indexOf("=");
    if (eq > 0 && kv.slice(0, eq).trim().toUpperCase() === "UID") return kv.slice(eq + 1).trim();
  }
  return "";
}
function feeTime16() {
  var n = new Date();
  return "" + n.getFullYear() + n.getMonth() + n.getDate() + pad2(n.getHours()) + pad2(n.getMinutes()) + pad2(n.getSeconds()) + pad2(Math.floor(n.getMilliseconds() / 10));
}
async function taskFee(acc, o) {
  var lines = [];
  // 优先复用领券中心现签的 touch.10086.cn 新会话；单独跑 fee 时回退到抓包的静态 cookie
  var sess = acc._live_jsession || acc.fee_session_cookie;
  if (!sess) { lines.push("未配置 fee_session_cookie（话费会话），跳过。手机打开一次充值页抓 jsessionid-cmcc。"); return lines; }
  var token = feeEnc(acc.phone);
  var url = FEE_BASE + "/i/v1/fee/real/" + token + "?time=" + feeTime16() + "&channel=11";
  var r = await $.get(url, {
    headers: {
      "user-agent": USER_AGENT,
      "payphoneno": token + acc.phone.slice(5, 7),
      "provcode": acc.province_code,
      "referer": FEE_BASE + "/i/reapp/v2.0/pages/recharge/recharge.html",
      "accept": "*/*",
      "cookie": "jsessionid-cmcc=" + sess
    }
  });
  var resp = bodyObj(r);
  if (resp.retCode !== "000000") {
    lines.push("话费查询失败: " + resp.retCode + " " + (resp.retMsg || "") + (resp.retCode === "500003" ? "（静态会话失效，已尝试复用领券现签会话；若仍失败请重抓 jsessionid-cmcc）" : ""));
    return lines;
  }
  var outParam = ((resp.data) || {}).outParam || "";
  var fee = {};
  try { fee = feeDec(outParam); } catch (e) { lines.push("话费数据解密失败: " + (e.message || e)); }
  // 各省返回字段略有差异，取多个候选，避免一律显示 ?
  function pickFee(obj, keys) {
    for (var i = 0; i < keys.length; i++) {
      if (obj && obj[keys[i]] != null && obj[keys[i]] !== "") return obj[keys[i]];
    }
    return "?";
  }
  var balance = pickFee(fee, ["realBalanceFee", "balanceFee", "balance", "acctBalance", "availBalance"]);
  var realfee = pickFee(fee, ["realFee", "fee", "currentFee", "usedFee", "shouldFee"]);
  lines.push("话费余额: " + balance + " 元");
  lines.push("实时话费: " + realfee + " 元");
  // 调试：字段都缺时提示可能的结构差异，便于定位（不泄露完整凭证）
  if (balance === "?" && realfee === "?" && fee && Object.keys(fee).length) {
    $.log("话费响应字段（供排查）: " + Object.keys(fee).join(","));
  }
  return lines;
}

// ============================================================ 领券中心（touch.10086.cn）
// 链路：initMessage(UID→jsessionid-cmcc) → couponQry(券池) → couponReceive(领取)
// 默认只领免费无门槛券；付费流量业务券、充值/首充/助力类券跳过。
function voucherIsPaid(row) {
  var t = String(row.cardName || "") + " " + String(row.cardInfo || "");
  return /业务券|元购|\d+\s*GB/.test(t) && /通用流量|订购/.test(t);
}
function voucherIsThreshold(row) {
  var t = (String(row.cardName || "") + " " + String(row.cardInfo || "")).replace(/无门槛/g, "");
  return /门槛|充值|首充|续费|开通|办理|助力|满\d/.test(t);
}
function voucherMsgId() {
  // 13 位毫秒时间戳 + 12 位随机（服务端不校验后缀），加密封包
  var suffix = "";
  for (var i = 0; i < 12; i++) suffix += Math.floor(Math.random() * 16).toString(16);
  return voucherEncode(String(Date.now()) + suffix);
}
async function taskVoucher(acc, o) {
  var lines = [];
  var uid = acc.voucher_uid || uidFromToken(acc.app_token);
  if (!uid) { lines.push("未找到领券中心 UID（请重新抓包 appTokenLogin 或配置 voucher_uid），跳过"); return lines; }
  // ① initMessage：用 UID 换 jsessionid-cmcc 会话
  var device = { sb: "apple", sn: "iPhone11,6", osType: "ios", packageName: "cn.10086.app",
    imei: "A1C862F4CC5F41BCA26D692E5218C1D", loginProvince: String(acc.province_code || ""), loginCity: String(acc.city_code || "") };
  var initData = voucherEncodeSingle({ UID: uid, sign: voucherSign(uid), deviceInfo: device });
  var noRedirect = { httpOpts: { "auto-redirect": false, "auto-cookie": false, "full-header-mode": true } };
  var initResp = await $.post(VOUCHER_BASE + "/i/v1/cust/initMessage?" + Date.now(),
    JSON.stringify({ data: initData, channel: "12" }),
    { headers: { "accept": "*/*", "content-type": "application/json; charset=UTF-8", "origin": VOUCHER_BASE,
      "referer": VOUCHER_BASE + "/i/mobile/mycoupons.html", "user-agent": VOUCHER_UA },
      httpOpts: noRedirect.httpOpts });
  var initBody = bodyObj(initResp);
  if (String(initBody.retCode) !== "000000") throw new Error("initMessage 失败: " + initBody.retCode + " " + (initBody.retMsg || "") + "（凭证可能过期，请重抓）");
  var setcookies = getSetCookie(initResp.headers);
  var jsession = "";
  for (var ci = 0; ci < setcookies.length; ci++) {
    var m = String(setcookies[ci]).match(/jsessionid-cmcc\s*=\s*([^;,\s]+)/i);
    if (m) { jsession = m[1]; break; }
  }
  // 兜底1：从所有响应头值里全局搜（兼容 Surge 各种 header 形态）
  if (!jsession) {
    var headerDump = "";
    var hs = initResp.headers;
    if (Array.isArray(hs)) {
      hs.forEach(function (h) { headerDump += " " + (h && h.value ? h.value : ""); });
    } else if (hs && typeof hs === "object") {
      Object.keys(hs).forEach(function (k) { headerDump += " " + (Array.isArray(hs[k]) ? hs[k].join(" ") : String(hs[k])); });
    }
    var gm = headerDump.match(/jsessionid-cmcc\s*=\s*([^;,\s]+)/i);
    if (gm) jsession = gm[1];
  }
  // 兜底2：从响应体里取（部分响应把会话放在 data 字段）
  if (!jsession) {
    var bodyDump = JSON.stringify(initBody);
    var bm = bodyDump.match(/jsessionid-cmcc\s*[:=]\s*"?([^;,"\s]+)/i);
    if (bm) jsession = bm[1];
  }
  // 兜底3：复用话费会话（同为 touch.10086.cn 的 jsessionid-cmcc，通常是同一个）
  if (!jsession && acc.fee_session_cookie) {
    jsession = String(acc.fee_session_cookie).trim();
    if (jsession) $.log("领券中心：initMessage 未下发会话，复用 fee_session_cookie 兜底");
  }
  if (!jsession) {
    throw new Error("initMessage 未下发 jsessionid-cmcc（该号可能已登录，试试手机打开一次领券中心页后重抓，或配置 fee_session_cookie）");
  }
  // 领券现签到的是 touch.10086.cn 新会话，缓存给同域的话费查询复用（静态 fee_session_cookie 通常很快过期）
  acc._live_jsession = jsession;
  var vHeaders = { "accept": "application/json, text/javascript, */*; q=0.01", "content-type": "application/json; charset=UTF-8",
    "origin": VOUCHER_BASE, "referer": VOUCHER_BASE + "/i/mobile/vouchercent.html", "x-requested-with": "XMLHttpRequest",
    "user-agent": VOUCHER_UA, "cookie": "jsessionid-cmcc=" + jsession };
  var pathSeg = voucherEncode(String(acc.phone));
  // ② couponQry：拉券池
  var inparam = voucherEncode({ busiType: "jx", areaCode: acc.province_code || "731", channelId: "11",
    loginNo: acc.phone, loginType: "0", isQuality: "0", obtainBusi: "lqzx", recommendChannel: "11" });
  var qryResp = await $.post(VOUCHER_BASE + "/i/v1/cust/couponQry/" + encodeURIComponent(pathSeg),
    JSON.stringify({ inParam: inparam, msgId: voucherMsgId() }), { headers: vHeaders });
  var qryBody = bodyObj(qryResp);
  if (String(qryBody.retCode) !== "000000") throw new Error("couponQry 失败: " + qryBody.retCode + " " + (qryBody.retMsg || ""));
  var outParam = (qryBody.data || {}).outParam;
  if (!outParam) throw new Error("couponQry 未返回 outParam");
  var pool;
  try { pool = voucherParsePool(voucherDecodeDouble(outParam)); } catch (e) { throw new Error("couponQry 解包失败: " + e.message); }
  var rows = [];
  var groups = pool.busiData || [];
  for (var gi = 0; gi < groups.length; gi++) {
    var batch = groups[gi].batchInfo || [];
    for (var bi = 0; bi < batch.length; bi++) {
      var it = batch[bi];
      rows.push({ batchID: it.batchID || "", cardName: it.cardName || "", cardInfo: it.cardInfo || "",
        couponValue: it.couponValue || "", unitName: it.unitName || "",
        eff: it.obtainEffTime || "", exp: it.obtainExpTime || "", obtained: parseInt(it.userObtainNum || 0, 10) || 0 });
    }
  }
  // 券有效期是 14 位 YYYYMMDDHHMMSS（补零），必须用同格式比较，不能用 feeTime16() 的变体格式
  var n = new Date();
  var now = "" + n.getFullYear() + pad2(n.getMonth() + 1) + pad2(n.getDate()) +
    pad2(n.getHours()) + pad2(n.getMinutes()) + pad2(n.getSeconds());
  var includePaid = !!o.voucherPaid, includeThreshold = !!o.voucherThreshold;
  var ready = [];
  for (var ri = 0; ri < rows.length; ri++) {
    var r = rows[ri];
    if (!r.batchID) continue;
    if (!includePaid && voucherIsPaid(r)) continue;
    if (!includeThreshold && voucherIsThreshold(r)) continue;
    if (r.eff && r.eff > now) continue;
    if (r.exp && r.exp < now) continue;
    if (r.obtained > 0) continue;
    ready.push(r);
  }
  lines.push("券池 " + rows.length + " 张，可领 " + ready.length + " 张");
  if (o.dryRun) { lines.push("[dry-run] 未领取"); return lines; }
  // ③ couponReceive：逐张领取
  var got = 0;
  for (var k = 0; k < ready.length; k++) {
    var b = ready[k];
    var rin = voucherEncode({ loginNo: acc.phone, loginType: "0", channelId: "11", oprType: "2",
      batchID: b.batchID, areaCode: "100", payCode: "11" });
    try {
      var rc = await $.post(VOUCHER_BASE + "/i/v1/cust/couponReceive/" + encodeURIComponent(pathSeg),
        JSON.stringify({ inParam: rin, msgId: voucherMsgId() }), { headers: vHeaders });
      var rcb = bodyObj(rc);
      var code = String(rcb.retCode);
      if (code === "000000") { got++; lines.push("[已领] " + b.cardName); }
      else if (code === "060209") lines.push("[跳过] " + b.cardName + "：已领取");
      else lines.push("[失败] " + b.cardName + "：" + code + " " + (rcb.retMsg || ""));
    } catch (e) { lines.push("[失败] " + b.cardName + "：" + e.message); }
    await sleep(400);
  }
  lines.push("本次领取成功 " + got + " 张");
  return lines;
}

// ============================================================ 保活
async function runKeepalive(acc) {
  var s = await exchangeSession(acc);
  return { ok: true, lines: ["会话保活成功（" + s.sessionCookie.name + "=" + s.sessionCookie.value.slice(0, 12) + "...）"] };
}

// ============================================================ 全任务编排
async function runAccount(acc, mode, o) {
  var lines = [];
  var allOk = true;
  async function run(name, fn) {
    try {
      var r = await fn();
      var ls = Array.isArray(r) ? r : (r && r.lines) || [];
      if (r && r.ok === false) allOk = false;
      ls.forEach(function (x) { lines.push("[" + name + "] " + x); });
    } catch (e) {
      allOk = false;
      lines.push("[" + name + "] ❌ " + (e.message || e));
    }
  }
  if (mode === "keepalive") {
    await run("保活", function () { return runKeepalive(acc); });
  } else if (mode === "all") {
    // 全任务：签到 → AI豆任务 → 拓展 → 周三 → 评价 → 兑换 → 豆苗 → 领券
    // 话费查询不再放入全任务：面板已能稳定显示话费/流量，实时查询接口常返回空数据导致显示 ?，
    // 避免干扰通知。仍可用单独 mode=fee 手动查询。
    var sign = await (async function () { try { return await taskSign(acc, o); } catch (e) { allOk = false; return { ok: false, lines: ["签到失败: " + e.message] }; } })();
    sign.lines.forEach(function (x) { lines.push("[签到] " + x); });
    if (sign.ok === false) allOk = false;
    await run("AI豆任务", function () { return taskMarkTasks(acc, sign.session || { referer: ACT_MARK, sessionCookie: null }, o); });
    await run("拓展活动", function () { return taskGames(acc, o); });
    await run("周三拼图", function () { return taskWed(acc, o); });
    await run("评价有礼", function () { return taskRate(acc, o); });
    await run("AI豆兑换", function () { return taskGold(acc, o); });
    await run("AI豆苗", function () { return taskSeed(acc, o); });
    await run("幸运三日签", function () { return taskLucky3(acc, o); });
    await run("领券中心", function () { return taskVoucher(acc, o); });
  } else {
    var MAP = {
      checkin: ["签到", taskSign], sign: ["签到", taskSign],
      tasks: ["AI豆任务", function (a, oo) { return taskMarkTasks(a, { referer: ACT_MARK, sessionCookie: null }, oo); }],
      games: ["拓展活动", taskGames], wed: ["周三拼图", taskWed],
      rate: ["评价有礼", taskRate], gold: ["AI豆兑换", taskGold],
      seed: ["AI豆苗", taskSeed], lucky3: ["幸运三日签", taskLucky3], sec: ["秒杀", taskSeckill],
      voucher: ["领券中心", taskVoucher], fee: ["话费查询", taskFee]
    };
    var item = MAP[mode];
    if (!item) { lines.push("未知 mode: " + mode); return { ok: false, lines: lines }; }
    // 签到/AI豆任务需要临时会话；taskSign 自建会话，taskMarkTasks 需要在签到会话内跑
    if (mode === "checkin" || mode === "sign") {
      var sg = await (async function () { try { return await taskSign(acc, o); } catch (e) { allOk = false; return { ok: false, lines: ["签到失败: " + e.message] }; } })();
      if (sg.ok === false) allOk = false;
      sg.lines.forEach(function (x) { lines.push("[签到] " + x); });
      if (o.withTasks && sg.session) await run("AI豆任务", function () { return taskMarkTasks(acc, sg.session, o); });
    } else {
      await run(item[0], function () { return item[1](acc, o); });
    }
  }
  return { ok: allOk, lines: lines };
}

// ------------------------------------------------------------ 状态记录
function saveStatus(ok, detail) {
  try {
    var prev = {};
    try { prev = JSON.parse($.getdata(STATUS_KEY) || "{}"); } catch (e) {}
    prev.last_run = new Date().toISOString();
    prev.last_ok = !!ok;
    prev.detail = String(detail).slice(0, 2000);
    $.setdata(JSON.stringify(prev), STATUS_KEY);
    var reg = {};
    try { reg = JSON.parse($.getdata(REGISTRY_KEY) || "{}"); } catch (e) {}
    reg[ENV_NAME] = prev.last_run;
    $.setdata(JSON.stringify(reg), REGISTRY_KEY);
  } catch (e) {}
}

// ------------------------------------------------------------ 主流程
async function main() {
  var arg = parseArgument();
  if (arg.policy && String(arg.policy).trim()) HTTP_POLICY = String(arg.policy).trim();
  if (arg.timeout && Number(arg.timeout) > 0) HTTP_TIMEOUT = Number(arg.timeout);
  var mode = String(arg.mode || arg.run || "checkin").toLowerCase();
  var validModes = ["checkin", "keepalive", "all", "rate", "wed", "seed", "lucky3", "gold", "sec", "fee", "sign", "tasks", "games", "voucher"];
  if (validModes.indexOf(mode) < 0) mode = "checkin";
  DRY_RUN = String(arg.dryRun || arg.dry_run || "false").toLowerCase() === "true";

  var o = {
    dryRun: DRY_RUN,
    claim: String(arg.claim == null ? "true" : arg.claim).toLowerCase() !== "false",
    withTasks: String(arg.withTasks == null ? "false" : arg.withTasks).toLowerCase() === "true",
    rateExchange: arg.rateExchange ? String(arg.rateExchange) : "",
    noSign: String(arg.noSign == null ? "false" : arg.noSign).toLowerCase() === "true",
    lead: arg.lead, interval: arg.interval, maxAttempts: arg.maxAttempts
  };

  // 保活开关
  if (mode === "keepalive") {
    var ka = String(arg.keepalive == null ? "true" : arg.keepalive).toLowerCase();
    if (ka === "false" || ka === "0" || ka === "off" || ka === "no") {
      $.log("保活开关已关闭，跳过");
      $.done(); return;
    }
  }

  var accounts = readAccounts(arg);
  if (!accounts.length) {
    var tip = "🚫 未配置凭证\n打开中国移动 App → 我的 → 签到有礼，抓包脚本会自动保存凭证；或手动把 appTokenLogin 请求体 JSON 填入 BoxJS（键 cmcc_account）。";
    $.msg("中国移动 ❌ 未配置凭证", "", tip);
    saveStatus(false, "未配置凭证");
    $.done(); return;
  }

  // 跨账号 coc3 串号检测：两个号若共用同一张票，服务端只认先登录的那一个，
  // 表现就是「先跑的号成功、后跑的号失败」。这里提前用日志明确告警，便于重抓。
  if (accounts.length > 1) {
    var sidSeen = {}, dup = [];
    accounts.forEach(function (a) {
      var sid = cocTicketSid(a.coc3_ticket);
      if (!sid) return;
      if (sidSeen[sid] && sidSeen[sid] !== a.phone) dup.push(sid.slice(0, 13));
      else sidSeen[sid] = a.phone;
    });
    if (dup.length) $.log("⚠️ 检测到多账号共用同一张 coc3 票（" + dup.join(", ") + "）——先跑的号会成功、后跑的号必然失败，请分别真机登录各号重抓 coc3_ticket");
  }

  var sections = [], allOk = true;
  for (var i = 0; i < accounts.length; i++) {
    var acc = accounts[i];
    var tag = "👤 " + phoneTag(acc.phone);
    if (!acc.app_token) { sections.push(tag + "\n缺少 token（抓包 appTokenLogin）"); allOk = false; continue; }
    if (!acc.phone || !/^1\d{10}$/.test(acc.phone)) { sections.push(tag + "\n手机号不合法，检查 userCheckId/phone"); allOk = false; continue; }
    try {
      var res = await runAccount(acc, mode, o);
      if (!res.ok) allOk = false;
      sections.push(tag + "\n" + res.lines.join("\n"));
    } catch (e) {
      allOk = false;
      sections.push(tag + "\n❌ " + (e.message || e));
    }
  }

  var modeLabel = { checkin: "签到", sign: "签到", all: "全任务", keepalive: "保活", rate: "评价有礼", wed: "周三拼图", seed: "AI豆苗", gold: "AI豆兑换", sec: "秒杀", voucher: "领券中心", fee: "话费查询", tasks: "AI豆任务", games: "拓展活动" }[mode] || mode;
  var head = (allOk ? "✅ " : "❌ ") + modeLabel + (DRY_RUN ? "（dry-run）" : "") + "完成";
  var notifyText = "中国移动 " + modeLabel + (allOk ? " ✅" : " ❌");
  // 保活：成功时静默（仅写日志/状态），只有失效/失败时才弹通知，避免每小时打扰。
  var silentOnSuccess = (mode === "keepalive");
  if (!(silentOnSuccess && allOk)) $.msg(notifyText, "", sections.join("\n\n"));
  $.log("=== " + head + " ===\n" + sections.join("\n\n"));
  saveStatus(allOk, sections.join(" | "));
  $.done();
}

if (typeof module !== "undefined" && module.exports) {
  module.exports = {
    main: main, parseArgument: parseArgument, normalizeAccount: normalizeAccount, readAccounts: readAccounts,
    accountFrom: function (a) { return a; }, AES: AES, B64: B64, feeEnc: feeEnc, feeDec: feeDec,
    taskSign: taskSign, extractSessionToken: extractSessionToken, parsePrize: parsePrize,
    runAccount: runAccount, taskRate: taskRate, taskWed: taskWed, taskSeed: taskSeed,
    taskGold: taskGold, taskGames: taskGames, taskSeckill: taskSeckill, taskFee: taskFee,
    taskVoucher: taskVoucher, voucherEncode: voucherEncode, voucherDecodeDouble: voucherDecodeDouble,
    MD5Lib: MD5Lib,
    _setData: function (k, v) { $.data[k] = v; }
  };
} else {
  main();
}
