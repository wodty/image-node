// 上传命名：按天分级 + 当日流水号，形如 2026/12/23/00001.jpeg
// code 列保存不含扩展名的路径（2026/12/23/00001），扩展名由 ext 列/链接自身携带。

let codeColumnReady = false;
let previewColumnReady = false;
let hashColumnReady = false;

export async function ensureCodeColumn(db) {
  if (codeColumnReady || !db) return;
  try {
    await db.prepare('ALTER TABLE imginfo ADD COLUMN code TEXT').run();
  } catch (error) {
    // 列已存在，忽略
  }
  codeColumnReady = true;
}

// 预览图（Telegram 在 sendPhoto/sendVideo 时顺带生成的小尺寸，仍是 file_id，不需要额外存储）
export async function ensurePreviewColumn(db) {
  if (previewColumnReady || !db) return;
  try {
    await db.prepare('ALTER TABLE imginfo ADD COLUMN preview_id TEXT').run();
  } catch (error) {
    // 列已存在，忽略
  }
  previewColumnReady = true;
}

// 内容哈希：发送前就能判断"这张图之前传过"，直接复用旧链接，
// 不再往频道里多发一条同样的消息（Telegram 会对相同内容回同一个 file_id）
export async function ensureHashColumn(db) {
  if (hashColumnReady || !db) return;
  try {
    await db.prepare('ALTER TABLE imginfo ADD COLUMN hash TEXT').run();
  } catch (error) {
    // 列已存在，忽略
  }
  hashColumnReady = true;
}

// 文件内容 sha256（hex）。上传体积上限 20MB，edge 里算这个很便宜。
export async function sha256Hex(bytes) {
  const digest = await crypto.subtle.digest('SHA-256', bytes);
  return Array.from(new Uint8Array(digest))
    .map((b) => b.toString(16).padStart(2, '0'))
    .join('');
}

// 以北京时间切分日期目录，避免 UTC 跨天错位
export function dayPrefix(date = new Date()) {
  const parts = new Intl.DateTimeFormat('en-CA', {
    timeZone: 'Asia/Shanghai',
    year: 'numeric',
    month: '2-digit',
    day: '2-digit',
  }).format(date);
  return parts.replaceAll('-', '/');
}

export function formatSeq(n) {
  return String(n).padStart(5, '0');
}

// 分配当天下一个流水号。
// 用 code_seq 计数器保证"只增不减"：即使删掉当天最大的记录，也不会把号重复发出去，
// 否则同一个链接会先返回 A 图、删掉重传后又返回 B 图（边缘缓存还会留着 A）。
export async function allocCode(db, date = new Date()) {
  const prefix = dayPrefix(date);

  try {
    await ensureSeqTable(db);
    const bumped = await db
      .prepare('UPDATE code_seq SET last = last + 1 WHERE prefix = ? RETURNING last')
      .bind(prefix)
      .first();
    if (bumped && bumped.last) {
      return { code: `${prefix}/${formatSeq(bumped.last)}`, prefix };
    }

    // 当天第一次：以已有最大号为基准，避免和历史数据撞号
    const base = await maxSeqOfDay(db, prefix);
    const init = base + 1;
    await db.prepare('INSERT OR REPLACE INTO code_seq (prefix, last) VALUES (?, ?)').bind(prefix, init).run();
    return { code: `${prefix}/${formatSeq(init)}`, prefix };
  } catch (error) {
    const seq = (await maxSeqOfDay(db, prefix)) + 1;
    return { code: `${prefix}/${formatSeq(seq)}`, prefix };
  }
}

let seqTableReady = false;
async function ensureSeqTable(db) {
  if (seqTableReady) return;
  await db.prepare('CREATE TABLE IF NOT EXISTS code_seq (prefix TEXT PRIMARY KEY, last INTEGER NOT NULL)').run();
  seqTableReady = true;
}

async function maxSeqOfDay(db, prefix) {
  try {
    const row = await db
      .prepare('SELECT code FROM imginfo WHERE code LIKE ? ORDER BY code DESC LIMIT 1')
      .bind(`${prefix}/%`)
      .first();
    if (row && row.code) {
      const last = parseInt(String(row.code).split('/').pop(), 10);
      if (Number.isFinite(last)) return last;
    }
  } catch (error) {
    // 没有 code 列/查询失败，从 0 开始
  }
  return 0;
}

// /cfile/<file_id> -> <file_id>
export function fileIdFromUrl(url) {
  const value = String(url || '');
  const idx = value.lastIndexOf('/');
  return idx >= 0 ? value.slice(idx + 1) : value;
}
