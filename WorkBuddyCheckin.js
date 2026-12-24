const WB_STORE_KEY = "wb_accounts";
const WB_CHECKIN_URL = "https://www.codebuddy.cn/v2/billing/meter/daily-checkin";
const WB_SUMMARY_URL = "https://copilot.tencent.com/billing/meter/get-user-resource-summary";

function maskUid(uid) {
    const s = String(uid || "");
    return s.length > 8 ? `${s.slice(0, 4)}***${s.slice(-4)}` : s;
}

function readArgs() {
    const out = {};
    try {
        if (typeof $argument === "undefined" || $argument === null) return out;
        if (typeof $argument === "string") {
            for (const part of $argument.split("&")) {
                const i = part.indexOf("=");
                if (i > 0) out[part.slice(0, i).trim()] = part.slice(i + 1).trim();
            }
        } else if (typeof $argument === "object") {
            for (const k of Object.keys($argument)) out[k] = String($argument[k]);
        }
    } catch (e) {}
    return out;
}

function orderedAccountKeys(accounts) {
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

function pickNumber(obj, keys) {
    if (!obj || typeof obj !== "object") return null;
    for (const k of keys) {
        if (obj[k] !== undefined && obj[k] !== null && obj[k] !== "" && !Number.isNaN(Number(obj[k]))) {
            return Number(obj[k]);
        }
    }
    return null;
}

function formatPoints(num) {
    if (num === null || num === undefined || Number.isNaN(Number(num))) return null;
    const n = Number(num);
    return Number.isInteger(n) ? String(n) : n.toFixed(2).replace(/\.?0+$/, "");
}

function fetchTotalPoints(token, uid) {
    return new Promise((resolve) => {
        const req = {
            url: WB_SUMMARY_URL,
            headers: {
                "Authorization": `Bearer ${token}`,
                "X-User-Id": uid,
                "Content-Type": "application/json",
                "Accept": "application/json",
                "x-client-product": "workbuddy-app",
                "x-client-platform": "ios"
            },
            body: JSON.stringify({})
        };

        $httpClient.post(req, (error, response, data) => {
            if (error || !data) {
                console.log(`[WorkBuddySummary] ${maskUid(uid)} 请求失败: ${error || "空响应"}`);
                resolve(null);
                return;
            }
            try {
                const json = JSON.parse(data);
                const d = json.Data || json.data || json;

                let total = pickNumber(d, [
                    "TotalCredits", "totalCredits", "totalPoints", "points",
                    "remainPoints", "availablePoints", "remainCredits",
                    "availableCredits", "credits", "balance", "total"
                ]);

                if (total === null) {
                    const list = d.PackageSummaries || d.packages || d.items || d.list || d.resources;
                    if (Array.isArray(list) && list.length > 0) {
                        let sum = 0;
                        let found = false;
                        for (const item of list) {
                            const remain = pickNumber(item, [
                                "CycleCapacityRemainPrecise", "CycleCapacityRemain",
                                "remain", "remaining", "available", "balance", "points", "credits"
                            ]);
                            if (remain !== null) {
                                sum += remain;
                                found = true;
                            }
                        }
                        if (found) total = sum;
                    }
                }

                console.log(`[WorkBuddySummary] ${maskUid(uid)} -> ${JSON.stringify(d).slice(0, 240)}`);
                resolve(total);
            } catch (e) {
                console.log(`[WorkBuddySummary] ${maskUid(uid)} 解析异常: ${e.message}`);
                resolve(null);
            }
        });
    });
}

function checkinOne(account) {
    return new Promise((resolve) => {
        const { uid, token } = account;
        const shortUid = maskUid(uid);

        const req = {
            url: WB_CHECKIN_URL,
            headers: {
                "Authorization": `Bearer ${token}`,
                "X-User-Id": uid,
                "Content-Type": "application/json",
                "Accept": "application/json",
                "x-client-product": "workbuddy-app",
                "x-client-platform": "ios"
            },
            body: JSON.stringify({})
        };

        $httpClient.post(req, async (error, response, data) => {
            if (error) {
                resolve(`❌ [${shortUid}] 网络错误: ${error}`);
                return;
            }

            const status = response ? response.status : 0;
            let body = {};
            try {
                body = data ? JSON.parse(data) : {};
            } catch (e) {
                body = { raw: data };
            }

            console.log(`[WorkBuddyCheckin] ${shortUid} (${status}) -> ${JSON.stringify(body)}`);

            const codeVal = body.Code !== undefined ? body.Code : body.code;
            if (status === 401 || status === 403 || codeVal === 401 || codeVal === 403) {
                resolve(`⚠️ [${shortUid}] 凭证已过期，请打开 App 重新捕获`);
                return;
            }

            const d = body.Data || body.data || body;
            const msg = String(body.Message || body.message || body.msg || d.message || d.msg || "");

            const reward = pickNumber(d, [
                "rewardCredits", "rewardPoints", "points", "reward", "credits",
                "addPoints", "addCredits", "score", "amount", "RewardCredits", "Points"
            ]);
            const streak = pickNumber(d, [
                "consecutiveDays", "continuousDays", "streak", "streakDays",
                "days", "signDays", "checkInDays", "ConsecutiveDays", "StreakDays"
            ]);

            const totalPoints = await fetchTotalPoints(token, uid);

            const isSuccess = status >= 200 && status < 300 && (
                codeVal === 0 || codeVal === "0" || body.success === true || body.Success === true
            );
            const isAlready = /已签到|重复|already\s*check/i.test(msg) || codeVal === 1001;

            if (isSuccess || isAlready) {
                const statusIcon = isAlready ? "☑️" : "✅";
                const statusText = isAlready ? "今日已签" : "签到成功";

                const parts = [];
                const rewardStr = formatPoints(reward);
                const totalStr = formatPoints(totalPoints);

                if (rewardStr !== null) parts.push(`+${rewardStr}积分`);
                if (streak !== null) parts.push(`连签${streak}天`);
                if (totalStr !== null) parts.push(`现${totalStr}积分`);

                const detailStr = parts.length > 0 ? ` · ${parts.join(" · ")}` : "";
                resolve(`${statusIcon} [${shortUid}] ${statusText}${detailStr}`);
            } else {
                const errReason = msg || JSON.stringify(body).slice(0, 80);
                const totalStr = formatPoints(totalPoints);
                const totalSuffix = totalStr !== null ? ` · 现${totalStr}积分` : "";
                resolve(`❌ [${shortUid}] 失败(${status}): ${errReason}${totalSuffix}`);
            }
        });
    });
}

(async () => {
    let accounts = {};
    try {
        const raw = $persistentStore.read(WB_STORE_KEY);
        if (raw) accounts = JSON.parse(raw);
    } catch (e) {
        accounts = {};
    }
    if (!accounts || typeof accounts !== "object" || Array.isArray(accounts)) accounts = {};

    const args = readArgs();
    const clearRaw = String(args.clear === undefined ? "" : args.clear).trim();

    if (clearRaw !== "") {
        const keys = orderedAccountKeys(accounts);

        if (!/^\d+$/.test(clearRaw)) {
            $notification.post(
                "⚠️ WorkBuddy：清空账号参数无效",
                `当前值：${clearRaw}`,
                "请填写 0（清空全部）、1（清除账号 1）、2（清除账号 2）……；正常每日签到请把「清空账号」留空。"
            );
            $done();
            return;
        }

        const clearVal = Number(clearRaw);

        if (clearVal === 0) {
            const removed = keys.length;
            for (const key of keys) delete accounts[key];
            $persistentStore.write(JSON.stringify(accounts), WB_STORE_KEY);
            $notification.post(
                "🧹 WorkBuddy：已清空全部账号",
                removed > 0 ? `共移除 ${removed} 个账号` : "当前没有已保存账号",
                "把模块参数「清空账号」改回留空后，打开 WorkBuddy App 可重新抓取账号。"
            );
            $done();
            return;
        }

        const targetKey = keys[clearVal - 1];
        if (!targetKey) {
            $notification.post(
                "⚠️ WorkBuddy：没有第 " + clearVal + " 个账号",
                `当前共 ${keys.length} 个账号`,
                keys.length > 0
                    ? `可填 1～${keys.length} 清除对应账号，填 0 清空全部；正常签到请把「清空账号」留空。`
                    : "当前没有已保存账号；正常签到请把「清空账号」留空。"
            );
            $done();
            return;
        }

        const removedAcc = accounts[targetKey] || {};
        delete accounts[targetKey];
        $persistentStore.write(JSON.stringify(accounts), WB_STORE_KEY);
        $notification.post(
            "🧹 WorkBuddy：已清除账号 " + clearVal,
            `UID: ${maskUid(removedAcc.uid || targetKey)} · 剩余 ${keys.length - 1} 个`,
            "把模块参数「清空账号」改回留空后，其他账号会继续每日签到；需要重新添加时打开 WorkBuddy App 即可。"
        );
        $done();
        return;
    }

    const list = orderedAccountKeys(accounts).map((key) => accounts[key]);
    if (list.length === 0) {
        $notification.post(
            "WorkBuddy 自动签到",
            "未检测到已捕获的账号",
            "请先打开 WorkBuddy App 触发一次凭证捕获"
        );
        $done();
        return;
    }

    const results = [];
    for (let i = 0; i < list.length; i++) {
        const res = await checkinOne(list[i]);
        results.push(`#${i + 1} ${res}`);
    }

    $notification.post(
        "WorkBuddy 每日签到汇总",
        `共执行 ${list.length} 个账号`,
        results.join("\n")
    );

    $done();
})();
