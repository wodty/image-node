import { getRequestContext } from '@cloudflare/next-on-pages';

const corsHeaders = {
  'Access-Control-Allow-Origin': '*',
  'Access-Control-Allow-Headers': 'Content-Type',
  'Access-Control-Max-Age': '86400',
  'Content-Type': 'application/json'
};

export const runtime = 'edge';

/**
 * 批量补录 / 恢复记录（仅管理员，经 middleware 拦截未登录请求）
 * body: { rows: [{ url, time?, ip?, referer?, rating?, total? }] }
 * 已存在的 url 会被跳过，不会重复插入。
 */
export async function POST(request) {
  const { env } = getRequestContext();
  try {
    const body = await request.json().catch(() => ({}));
    const rows = (Array.isArray(body.rows) ? body.rows : [])
      .filter((r) => r && typeof r.url === 'string' && /^\/(cfile|rfile|file)\//.test(r.url))
      .slice(0, 200);

    if (rows.length === 0) {
      return Response.json(
        { code: 400, success: false, message: '没有可导入的记录' },
        { status: 400, headers: corsHeaders }
      );
    }

    // 支持一并恢复 code / ext / preview_id（从备份回灌时不会丢分级路径和预览图）
    const stmts = rows.map((r) => {
      const code = typeof r.code === 'string' && r.code ? r.code : null;
      const ext = typeof r.ext === 'string' && r.ext ? r.ext : null;
      const previewId = typeof r.preview_id === 'string' && r.preview_id ? r.preview_id : null;
      if (code || ext || previewId) {
        return env.IMG.prepare(
          `INSERT INTO imginfo (url, referer, ip, rating, total, time, code, ext, preview_id)
           SELECT ?1, ?2, ?3, ?4, ?5, ?6, ?7, ?8, ?9
           WHERE NOT EXISTS (SELECT 1 FROM imginfo WHERE url = ?1)`
        ).bind(
          r.url,
          typeof r.referer === 'string' ? r.referer.slice(0, 200) : 'restored',
          typeof r.ip === 'string' ? r.ip.slice(0, 64) : 'restored',
          Number.isFinite(Number(r.rating)) ? Number(r.rating) : 1,
          Number.isFinite(Number(r.total)) ? Number(r.total) : 1,
          typeof r.time === 'string' ? r.time.slice(0, 40) : new Date().toISOString(),
          code, ext, previewId
        );
      }
      return env.IMG.prepare(
        `INSERT INTO imginfo (url, referer, ip, rating, total, time)
         SELECT ?1, ?2, ?3, ?4, ?5, ?6
         WHERE NOT EXISTS (SELECT 1 FROM imginfo WHERE url = ?1)`
      ).bind(
        r.url,
        typeof r.referer === 'string' ? r.referer.slice(0, 200) : 'restored',
        typeof r.ip === 'string' ? r.ip.slice(0, 64) : 'restored',
        Number.isFinite(Number(r.rating)) ? Number(r.rating) : 1,
        Number.isFinite(Number(r.total)) ? Number(r.total) : 1,
        typeof r.time === 'string' ? r.time.slice(0, 40) : new Date().toISOString()
      );
    });

    const results = await env.IMG.batch(stmts);
    const inserted = results.reduce((acc, r) => acc + (r?.meta?.changes || 0), 0);

    return Response.json(
      { code: 200, success: true, message: 'success', submitted: rows.length, inserted },
      { headers: corsHeaders }
    );
  } catch (error) {
    return Response.json(
      { code: 500, success: false, message: error.message },
      { status: 500, headers: corsHeaders }
    );
  }
}
