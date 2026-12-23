import { getRequestContext } from '@cloudflare/next-on-pages';

const corsHeaders = {
  'Access-Control-Allow-Origin': '*',
  'Access-Control-Allow-Headers': 'Content-Type',
  'Access-Control-Max-Age': '86400',
  'Content-Type': 'application/json'
};

export const runtime = 'edge';

const ALLOWED_LIMITS = [10, 20, 50, 100];

export async function POST(request) {
  const { env } = getRequestContext();
  try {
    let { page, query, limit } = await request.json()

    const pageNum = Number.isFinite(Number(page)) && Number(page) > 0 ? Math.floor(Number(page)) : 0
    const size = ALLOWED_LIMITS.includes(Number(limit)) ? Number(limit) : 10
    const offset = pageNum * size

    if (query) {
      const like = `%${query}%`
      const ps = env.IMG
        .prepare('SELECT * FROM imginfo WHERE url LIKE ? ORDER BY id DESC LIMIT ? OFFSET ?')
        .bind(like, size, offset)
      const { results } = await ps.all()
      const total = await env.IMG.prepare('SELECT COUNT(*) as total FROM imginfo WHERE url LIKE ?').bind(like).first()
      return Response.json({
        code: 200,
        success: true,
        message: 'success',
        data: results || [],
        page: pageNum,
        limit: size,
        total: total?.total || 0
      });
    } else {
      const ps = env.IMG
        .prepare('SELECT * FROM imginfo ORDER BY id DESC LIMIT ? OFFSET ?')
        .bind(size, offset)
      const { results } = await ps.all()
      const total = await env.IMG.prepare(`SELECT COUNT(*) as total FROM imginfo`).first()
      return Response.json({
        code: 200,
        success: true,
        message: 'success',
        data: results || [],
        page: pageNum,
        limit: size,
        total: total?.total || 0
      });
    }
  } catch (error) {
    return Response.json({
      code: 500,
      success: false,
      message: error.message
    }, {
      status: 500,
      headers: corsHeaders,
    })
  }
}
