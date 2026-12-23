import { getRequestContext } from '@cloudflare/next-on-pages';

const corsHeaders = {
  'Access-Control-Allow-Origin': '*',
  'Access-Control-Allow-Headers': 'Content-Type',
  'Access-Control-Max-Age': '86400', // 24 hours
  'Content-Type': 'application/json'
};

export const runtime = 'edge';

const PAGE_SIZE = 10;

// 访问日志：page 从 0 开始
// 所有变量一律走 bind，不能拼进 SQL —— page/query 都来自请求体
export async function POST(request) {
  const { env } = getRequestContext();
  let page = 0;
  try {
    let body = {};
    try {
      body = await request.json();
    } catch (error) {
      body = {};
    }
    const rawPage = Number(body?.page);
    page = Number.isFinite(rawPage) && rawPage > 0 ? Math.floor(rawPage) : 0;
    const query = typeof body?.query === 'string' ? body.query.trim() : '';
    const offset = page * PAGE_SIZE;

    if (query) {
      const like = `%${query}%`;
      const { results } = await env.IMG.prepare(
        `SELECT tgimglog.*, imginfo.rating, imginfo.total FROM tgimglog JOIN imginfo ON tgimglog.url = imginfo.url WHERE tgimglog.url LIKE ? ORDER BY tgimglog.id DESC LIMIT ? OFFSET ?`
      ).bind(like, PAGE_SIZE, offset).all();
      const total = await env.IMG.prepare(`SELECT COUNT(*) as total FROM tgimglog WHERE url LIKE ?`).bind(like).first();
      return Response.json({
        code: 200,
        success: true,
        message: 'success',
        data: results,
        page,
        total: total?.total || 0
      });
    }

    const { results } = await env.IMG.prepare(
      `SELECT tgimglog.*, imginfo.rating, imginfo.total FROM tgimglog JOIN imginfo ON tgimglog.url = imginfo.url ORDER BY tgimglog.id DESC LIMIT ? OFFSET ?`
    ).bind(PAGE_SIZE, offset).all();
    const total = await env.IMG.prepare(`SELECT COUNT(*) as total FROM tgimglog`).first();
    return Response.json({
      code: 200,
      success: true,
      message: 'success',
      data: results,
      page,
      total: total?.total || 0
    });
  } catch (error) {
    return Response.json({
      code: 500,
      success: false,
      message: error?.message || '读取访问日志失败',
      data: null,
      page,
    }, {
      status: 500,
      headers: corsHeaders,
    })
  }
}
