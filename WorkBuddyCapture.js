const WB_CAP_STORE_KEY = "wb_accounts";
const wbHeaders = $request.headers || {};

function wbGetHeader(name) {
    const lower = name.toLowerCase();
    for (const k of Object.keys(wbHeaders)) {
        if (k.toLowerCase() === lower) return wbHeaders[k];
    }
    return null;
}

function wbMaskUid(uid) {
    const s = String(uid || "");
    return s.length > 8 ? `${s.slice(0, 4)}***${s.slice(-4)}` : s;
}

function wbNormalizeOrders(accounts) {
    const entries = Object.values(accounts);
    const used = new Set();
    for (const acc of entries) {
        const n = Number(acc && acc.order);
        if (Number.isInteger(n) && n > 0) used.add(n);
    }
    let next = 1;
    let maxOrder = 0;
    for (const acc of entries) {
        let n = Number(acc && acc.order);
        if (!(Number.isInteger(n) && n > 0)) {
            while (used.has(next)) next++;
            n = next;
            used.add(n);
            acc.order = n;
        }
        if (n > maxOrder) maxOrder = n;
    }
    return maxOrder;
}

function wbOrderedUids(accounts) {
    return Object.keys(accounts)
        .map((key, i) => {
            const n = Number(accounts[key] && accounts[key].order);
            return {
                key,
                i,
                order: Number.isInteger(n) && n > 0 ? n : Number.MAX_SAFE_INTEGER
            };
        })
        .sort((a, b) => (a.order !== b.order ? a.order - b.order : a.i - b.i))
        .map((x) => x.key);
}

const wbAuth = wbGetHeader("authorization");
const wbUid = wbGetHeader("x-user-id");

if (wbAuth && /^Bearer\s+/i.test(wbAuth) && wbUid) {
    const token = wbAuth.replace(/^Bearer\s+/i, "").trim();
    let accounts = {};

    try {
        const raw = $persistentStore.read(WB_CAP_STORE_KEY);
        if (raw) accounts = JSON.parse(raw);
    } catch (e) {
        accounts = {};
    }
    if (!accounts || typeof accounts !== "object" || Array.isArray(accounts)) accounts = {};

    const maxOrder = wbNormalizeOrders(accounts);
    const existing = accounts[wbUid];
    const isNew = !existing;
    const isChanged = existing && existing.token !== token;

    if (isNew || isChanged) {
        const existingOrder = Number(existing && existing.order);
        accounts[wbUid] = {
            uid: wbUid,
            token: token,
            order: Number.isInteger(existingOrder) && existingOrder > 0 ? existingOrder : maxOrder + 1,
            updatedAt: new Date().toLocaleString("zh-CN", { hour12: false })
        };
        $persistentStore.write(JSON.stringify(accounts), WB_CAP_STORE_KEY);

        const total = Object.keys(accounts).length;
        const pos = wbOrderedUids(accounts).indexOf(wbUid) + 1;
        const actionText = isNew ? "新增账号成功" : "账号凭证已更新";

        $notification.post(
            "WorkBuddy 凭证捕获",
            `${actionText}（当前共 ${total} 个账号）`,
            `账号 #${pos} · UID: ${wbMaskUid(wbUid)}`
        );
        console.log(`[WorkBuddyCapture] ${actionText}: ${wbUid} (账号 #${pos}，总计: ${total})`);
    }
}

$done({});
