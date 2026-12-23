import { getRequestContext } from '@cloudflare/next-on-pages';
import { logOp } from '@/lib/oplog';

const corsHeaders = {
  'Access-Control-Allow-Origin': '*',
  'Access-Control-Allow-Headers': 'Content-Type',
  'Access-Control-Max-Age': '86400',
  'Content-Type': 'application/json'
};

export const runtime = 'edge';

const CHUNK = 90;

function chunk(arr, size) {
  const out = [];
  for (let i = 0; i < arr.length; i += size) out.push(arr.slice(i, i + size));
  return out;
}

export async function POST(request) {
  const { env } = getRequestContext();
  try {
    const body = await request.json().catch(() => ({}));

    const ids = Array.from(new Set(
      (Array.isArray(body.ids) ? body.ids : [])
        .map((v) => Number(v))
        .filter((n) => Number.isInteger(n) && n > 0)
    )).slice(0, 500);

    const urls = Array.from(new Set(
      (Array.isArray(body.urls) ? body.urls : [])
        .filter((u) => typeof u === 'string' && u.length > 0 && u.length <= 512)
    )).slice(0, 500);

    if (ids.length === 0 && urls.length === 0) {
      return Response.json(
        { code: 400, success: false, message: '没有选中任何记录' },
        { status: 400, headers: corsHeaders }
      );
    }

    let deleted = 0;

    for (const part of chunk(ids, CHUNK)) {
      const placeholders = part.map(() => '?').join(',');
      const res = await env.IMG.prepare(`DELETE FROM imginfo WHERE id IN (${placeholders})`).bind(...part).run();
      deleted += res?.meta?.changes || 0;
    }

    for (const part of chunk(urls, CHUNK)) {
      const placeholders = part.map(() => '?').join(',');
      const res = await env.IMG.prepare(`DELETE FROM imginfo WHERE url IN (${placeholders})`).bind(...part).run();
      deleted += res?.meta?.changes || 0;
    }

    if (deleted > 0) {
      await logOp(env, request, 'delete', ids.join(',') || urls.join(','), `删除 ${deleted} 条记录`);
    }

    return Response.json(
      { code: 200, success: true, message: 'success', deleted },
      { headers: corsHeaders }
    );
  } catch (error) {
    return Response.json(
      { code: 500, success: false, message: error.message },
      { status: 500, headers: corsHeaders }
    );
  }
}
