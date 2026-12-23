// 上传命名：按天分级 + 当日流水号，形如 2026/12/23/00001.jpeg
// code 列保存不含扩展名的路径（2026/12/23/00001），扩展名由 ext 列/链接自身携带。

let codeColumnReady = false;
let previewColumnReady = false;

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

// 分配当天下一个流水号：取当天最大 code 再 +1
export async function allocCode(db, date = new Date()) {
  const prefix = dayPrefix(date);
  let seq = 1;
  try {
    const row = await db
      .prepare('SELECT code FROM imginfo WHERE code LIKE ? ORDER BY code DESC LIMIT 1')
      .bind(`${prefix}/%`)
      .first();
    if (row && row.code) {
      const last = parseInt(String(row.code).split('/').pop(), 10);
      if (Number.isFinite(last)) seq = last + 1;
    }
  } catch (error) {
    // 没有 code 列/查询失败时从 1 开始，不阻塞上传
  }
  return { code: `${prefix}/${formatSeq(seq)}`, prefix };
}

// /cfile/<file_id> -> <file_id>
export function fileIdFromUrl(url) {
  const value = String(url || '');
  const idx = value.lastIndexOf('/');
  return idx >= 0 ? value.slice(idx + 1) : value;
}
