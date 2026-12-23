// 上传限频：用 D1 做最朴素的滑动窗口计数（按 IP）
// 不引入 KV/DO，单表就能挡住"同一 IP 高频刷上传"的情况。
// 表结构：rate_hit(k TEXT PRIMARY KEY, cnt INTEGER, expire INTEGER)
//   k 形如 u:1.2.3.4:min:29384756 / u:1.2.3.4:hour:489746
// 命中上限时返回 retryAfter（秒），由调用方拼 429。

let tableReady = false;

async function ensureTable(db) {
  if (tableReady) return;
  await db.prepare('CREATE TABLE IF NOT EXISTS rate_hit (k TEXT PRIMARY KEY, cnt INTEGER NOT NULL, expire INTEGER NOT NULL)').run();
  tableReady = true;
}

// 累加一次计数，返回窗口内的累计次数
async function bump(db, key, expireAt) {
  const row = await db
    .prepare('INSERT INTO rate_hit (k, cnt, expire) VALUES (?, 1, ?) ON CONFLICT(k) DO UPDATE SET cnt = cnt + 1 RETURNING cnt')
    .bind(key, expireAt)
    .first();
  return Number(row?.cnt) || 1;
}

/**
 * 检查并累加一次上传计数。
 * @returns {Promise<{ok: boolean, retryAfter?: number, scope?: string}>}
 */
export async function checkUploadRate(db, ip, { perMinute = 0, perHour = 0 } = {}) {
  if (!db || (!perMinute && !perHour)) return { ok: true };
  const clientIp = String(ip || 'unknown').slice(0, 64);
  const now = Date.now();
  const minute = Math.floor(now / 60000);
  const hour = Math.floor(now / 3600000);

  try {
    await ensureTable(db);

    if (perMinute > 0) {
      const cnt = await bump(db, `u:${clientIp}:min:${minute}`, now + 120000);
      if (cnt > perMinute) {
        const retryAfter = 60 - Math.floor((now % 60000) / 1000);
        return { ok: false, retryAfter: Math.max(1, retryAfter), scope: 'minute' };
      }
    }

    if (perHour > 0) {
      const cnt = await bump(db, `u:${clientIp}:hour:${hour}`, now + 3700000);
      if (cnt > perHour) {
        const retryAfter = 3600 - Math.floor((now % 3600000) / 1000);
        return { ok: false, retryAfter: Math.max(1, retryAfter), scope: 'hour' };
      }
    }

    // 顺手清理过期桶（每 100 次左右做一次，代价很低）
    if (Math.random() < 0.01) {
      await db.prepare('DELETE FROM rate_hit WHERE expire < ?').bind(now).run();
    }

    return { ok: true };
  } catch (error) {
    // 限频表出问题不能挡住正常上传
    console.log('rate limit skipped:', error?.message);
    return { ok: true };
  }
}
