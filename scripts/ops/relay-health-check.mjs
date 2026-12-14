// Relay 健康/额度自检：区分正常、免费额度耗尽（429/1027）与其他错误。
// 用法：node scripts/ops/relay-health-check.mjs [--json]
// 退出码：0 正常；2 额度耗尽；1 其他失败。每次运行对每个域名发 1 个请求。
const HOSTS = ["relay.centfox.aicentos.com", "relay.aicentos.com"];
const asJson = process.argv.includes("--json");

async function check(host) {
  const url = `https://${host}/health`;
  try {
    const res = await fetch(url, { signal: AbortSignal.timeout(10000) });
    const body = await res.text();
    if (res.ok && body.includes('"status":"ok"')) return { host, ok: true, status: res.status };
    if (res.status === 429 || body.includes("1027"))
      return { host, ok: false, status: res.status, reason: "quota_exhausted", detail: body.slice(0, 120) };
    return { host, ok: false, status: res.status, reason: "unexpected", detail: body.slice(0, 120) };
  } catch (e) {
    return { host, ok: false, status: 0, reason: "network", detail: String(e?.message ?? e) };
  }
}

const results = await Promise.all(HOSTS.map(check));
const quota = results.some((r) => r.reason === "quota_exhausted");
const ok = results.every((r) => r.ok);
if (asJson) console.log(JSON.stringify({ ok, quotaExhausted: quota, results }, null, 2));
else for (const r of results) console.log(r.ok ? `OK ${r.host}` : `FAIL ${r.host} status=${r.status} reason=${r.reason} ${r.detail ?? ""}`);
if (quota) console.error("Workers 免费额度耗尽（1027）：UTC 零点重置（北京时间 08:00），长期解法升级 Workers Paid。");
process.exit(ok ? 0 : quota ? 2 : 1);
