import { getRequestContext } from '@cloudflare/next-on-pages';
import { ensureOpsTable } from '@/lib/oplog';

const corsHeaders = {
  'Access-Control-Allow-Origin': '*',
  'Access-Control-Allow-Headers': 'Content-Type',
  'Content-Type': 'application/json'
};

export const runtime = 'edge';

// 后台操作记录：屏蔽/恢复、删除等留痕查询
export async function POST(request) {
  const { env } = getRequestContext();
  try {
    const body = await request.json().catch(() => ({}));
    const page = Math.max(0, Number(body.page) || 0);
    const limit = Math.min(100, Math.max(1, Number(body.limit) || 20));
    const query = typeof body.query === 'string' ? body.query.trim() : '';

    await ensureOpsTable(env);

    const like = `%${query}%`;
    const rows = query
      ? await env.IMG.prepare('SELECT * FROM admin_ops WHERE action LIKE ? OR target LIKE ? OR detail LIKE ? ORDER BY id DESC LIMIT ? OFFSET ?').bind(like, like, like, limit, page * limit).all()
      : await env.IMG.prepare('SELECT * FROM admin_ops ORDER BY id DESC LIMIT ? OFFSET ?').bind(limit, page * limit).all();
    const total = query
      ? await env.IMG.prepare('SELECT COUNT(*) as total FROM admin_ops WHERE action LIKE ? OR target LIKE ? OR detail LIKE ?').bind(like, like, like).first()
      : await env.IMG.prepare('SELECT COUNT(*) as total FROM admin_ops').first();

    return Response.json({ code: 200, success: true, total: total?.total || 0, data: rows.results || [] }, { headers: corsHeaders });
  } catch (error) {
    return Response.json({ code: 500, success: false, message: error.message, data: [], total: 0 }, { status: 500, headers: corsHeaders });
  }
}
