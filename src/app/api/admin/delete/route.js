import { getRequestContext } from '@cloudflare/next-on-pages';
import { logOp } from '@/lib/oplog';

const corsHeaders = {
  'Access-Control-Allow-Origin': '*',
  'Access-Control-Allow-Headers': 'Content-Type',
  'Access-Control-Max-Age': '86400', // 24 hours
  'Content-Type': 'application/json'
};

export const runtime = 'edge';

// 单条删除：兼容三种定位方式，别让调用方传错字段就直接抛 D1_TYPE_ERROR
//   { id: 1 } | { name: "/cfile/<file_id>" } | { url: "…" } | { code: "2026/12/23/00001" }
export async function DELETE(request) {
  const { env } = getRequestContext();

  let body;
  try {
    body = await request.json();
  } catch (error) {
    return Response.json({ code: 400, success: false, message: '请求体不是合法 JSON' }, { status: 400, headers: corsHeaders });
  }

  const id = body?.id;
  let name = body?.name || body?.url || null;
  const code = body?.code;
  if (code && !name) {
    const row = await env.IMG.prepare('SELECT url FROM imginfo WHERE code = ? LIMIT 1').bind(String(code)).first();
    name = row?.url || null;
  }

  if (!id && !name) {
    return Response.json(
      { code: 400, success: false, message: '缺少定位参数：需要 id 或 name/url/code 之一' },
      { status: 400, headers: corsHeaders }
    );
  }

  try {
    const setData = id
      ? await env.IMG.prepare('DELETE FROM imginfo WHERE id = ?').bind(Number(id)).run()
      : await env.IMG.prepare('DELETE FROM imginfo WHERE url = ?').bind(name).run();

    const changes = setData?.meta?.changes || 0;
    if (!changes) {
      return Response.json({ code: 404, success: false, message: '记录不存在或已被删除' }, { status: 404, headers: corsHeaders });
    }

    await logOp(env, request, 'delete', name || `#${id}`, `单条删除索引记录（changes=${changes}）`);
    return Response.json({ code: 200, success: true, deleted: changes, message: 'deleted' });
  } catch (error) {
    return Response.json({ code: 500, success: false, message: '删除失败' }, { status: 500, headers: corsHeaders });
  }
}
