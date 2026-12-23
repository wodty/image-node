export const runtime = 'edge';
import { getRequestContext } from '@cloudflare/next-on-pages';

// 后台清空接口：只允许显式确认后清空索引或日志，避免误触。
// 只动 D1 索引，不触碰 Telegram 频道消息（频道消息一旦删除，历史 file_id 会永久失效）。
const TABLES = {
  imginfo: 'DELETE FROM imginfo',
  tgimglog: 'DELETE FROM tgimglog',
  admin_ops: 'DELETE FROM admin_ops',
  code_seq: 'DELETE FROM code_seq',
  rate_hit: 'DELETE FROM rate_hit'
};

export async function POST(request) {
  const { env } = getRequestContext();
  if (!env.IMG) {
    return Response.json({ success: false, message: 'D1 未绑定（变量名需为 IMG）' }, { status: 500 });
  }

  let body;
  try {
    body = await request.json();
  } catch (error) {
    return Response.json({ success: false, message: '请求体不是合法 JSON' }, { status: 400 });
  }

  const target = body?.target;
  if (body?.confirm !== 'PURGE') {
    return Response.json({ success: false, message: '缺少确认标记 confirm=PURGE' }, { status: 400 });
  }
  if (![...Object.keys(TABLES), 'all', 'full'].includes(target)) {
    return Response.json(
      { success: false, message: 'target 只能是 imginfo / tgimglog / admin_ops / code_seq / rate_hit / all / full' },
      { status: 400 }
    );
  }

  // all = 索引 + 日志；full = 完全初始化（额外清流水号、操作记录、限频计数）
  const picked =
    target === 'all'
      ? ['imginfo', 'tgimglog']
      : target === 'full'
        ? Object.keys(TABLES)
        : [target];

  const result = {};
  const failed = [];
  for (const name of picked) {
    try {
      const res = await env.IMG.prepare(TABLES[name]).run();
      result[name] = res?.meta?.changes || 0;
    } catch (error) {
      // 表可能还没建过（rate_hit / admin_ops / code_seq 是懒创建的），视为 0 条
      result[name] = 0;
      failed.push(`${name}: ${error?.message || 'unknown'}`);
    }
  }

  return Response.json({
    success: true,
    code: 200,
    target,
    deleted: result,
    skipped: failed,
    note: '仅清空 D1 索引，Telegram 频道消息未删除；站点设置（site_config）保留'
  });
}
