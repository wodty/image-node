export const runtime = 'edge';
import { getRequestContext } from '@cloudflare/next-on-pages';

const corsHeaders = { 'Access-Control-Allow-Origin': '*', 'Content-Type': 'application/json' };

// 后台工具：把某天的流水号计数器直接设定/推进到指定值。
// 用途：清空数据后想让新号从某个值开始，避免与历史链接重号。
export async function POST(request) {
  const { env } = getRequestContext();
  try {
    const body = await request.json();
    const prefix = String(body?.prefix || '').trim();
    const last = Number(body?.last);
    if (!/^\d{4}\/\d{2}\/\d{2}$/.test(prefix) || !Number.isFinite(last) || last < 0) {
      return Response.json({ success: false, code: 400, message: 'prefix 需形如 2026/12/23，last 需为非负数字' }, { status: 400, headers: corsHeaders });
    }
    await env.IMG.prepare('CREATE TABLE IF NOT EXISTS code_seq (prefix TEXT PRIMARY KEY, last INTEGER NOT NULL)').run();
    await env.IMG.prepare('INSERT OR REPLACE INTO code_seq (prefix, last) VALUES (?, ?)').bind(prefix, Math.floor(last)).run();
    const row = await env.IMG.prepare('SELECT prefix, last FROM code_seq WHERE prefix = ?').bind(prefix).first();
    return Response.json({ success: true, code: 200, seq: row }, { headers: corsHeaders });
  } catch (error) {
    return Response.json({ success: false, code: 500, message: error?.message || 'failed' }, { status: 500, headers: corsHeaders });
  }
}
