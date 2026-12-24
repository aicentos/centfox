// IndexNow 主动推送：官网路由或深度指南更新部署后，通知搜索引擎重新抓取。
// 用法：node scripts/ops/indexnow-ping.mjs [--dry-run] [额外同域 URL...]
//   --dry-run 只打印将要 POST 的 payload，不发网络请求。
// 前置：key 验证文件必须已随官网部署上线（见下），否则搜索引擎会拒绝提交。
// 退出码：0 成功（含 dry-run）；1 提交失败或参数不合法。

const HOST = "centfox.aicentos.com";
// IndexNow 所有权验证 key（32 位十六进制）。验证文件在 website/public/<key>.txt，
// 内容即 key 本身，上线后位于 https://centfox.aicentos.com/<key>.txt；
// 轮换时同步改该文件、website/discovery.ts 的 INDEXNOW_KEY 与这里。
const INDEXNOW_KEY = "d462dbff87ee9a535026c26a0004dd8a";
const KEY_LOCATION = `https://${HOST}/${INDEXNOW_KEY}.txt`;

const DEFAULT_URLS = [
  `https://${HOST}/`,
  `https://${HOST}/features`,
  `https://${HOST}/marketplace`,
  `https://${HOST}/pricing`,
  `https://${HOST}/download`,
  `https://${HOST}/about`,
  `https://${HOST}/compare`,
  `https://${HOST}/session-migration`,
  `https://${HOST}/worktree`,
  `https://${HOST}/remote-control`,
  `https://${HOST}/docs/guides/centfox-vs-cursor-claude-code/`,
  `https://${HOST}/docs/guides/aicentos-one-key/`,
  `https://${HOST}/docs/guides/centfox-web-remote-control/`,
];

const args = process.argv.slice(2);
const dryRun = args.includes("--dry-run");
const extraUrls = args.filter((arg) => arg !== "--dry-run");
for (const url of extraUrls) {
  let parsed;
  try {
    parsed = new URL(url);
  } catch {
    console.error(`FAIL 不是合法 URL：${url}`);
    process.exit(1);
  }
  // IndexNow 只接受 key 文件所在 host 的 URL，混入外域会整批被拒。
  if (parsed.protocol !== "https:" || parsed.host !== HOST) {
    console.error(`FAIL 只接受 https://${HOST} 下的 URL：${url}`);
    process.exit(1);
  }
}

const payload = {
  host: HOST,
  key: INDEXNOW_KEY,
  keyLocation: KEY_LOCATION,
  urlList: [...new Set([...DEFAULT_URLS, ...extraUrls])],
};

if (dryRun) {
  console.log(JSON.stringify(payload, null, 2));
  process.exit(0);
}

try {
  const res = await fetch("https://api.indexnow.org/indexnow", {
    method: "POST",
    headers: { "Content-Type": "application/json; charset=utf-8" },
    body: JSON.stringify(payload),
    signal: AbortSignal.timeout(15000),
  });
  const body = await res.text();
  // IndexNow 成功返回 200（已接收）或 202（已接收、key 待验证）。
  if (res.status === 200 || res.status === 202) {
    console.log(`OK IndexNow status=${res.status} urls=${payload.urlList.length}`);
    process.exit(0);
  }
  console.error(`FAIL IndexNow status=${res.status} ${body.slice(0, 200)}`);
  process.exit(1);
} catch (e) {
  console.error(`FAIL IndexNow network ${String(e?.message ?? e)}`);
  process.exit(1);
}
