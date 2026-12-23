import { getRequestContext } from '@cloudflare/next-on-pages';

const corsHeaders = {
  'Access-Control-Allow-Origin': '*',
  'Access-Control-Allow-Headers': 'Content-Type',
  'Access-Control-Max-Age': '86400', // 24 hours
  'Content-Type': 'application/json'
};

export const runtime = 'edge';

// 默认每页条数必须和后台表格默认 pageSize 一致，
// 否则前端按 20 条算总页数、后端只给 10 条，翻到后半段会全是空页
const DEFAULT_PAGE_SIZE = 20;
const MAX_PAGE_SIZE = 200;

// 访问日志：page 从 0 开始
// 所有变量一律走 bind，不能拼进 SQL —— page/query/limit 都来自请求体
export async function POST(request) {
  const { env } = getRequestContext();
  let page = 0;
  let pageSize = DEFAULT_PAGE_SIZE;
  try {
    let body = {};
    try {
      body = await request.json();
    } catch (error) {
      body = {};
    }
    const rawPage = Number(body?.page);
    page = Number.isFinite(rawPage) && rawPage > 0 ? Math.floor(rawPage) : 0;
    const rawSize = Number(body?.limit);
    if (Number.isFinite(rawSize) && rawSize > 0) {
      pageSize = Math.min(Math.floor(rawSize), MAX_PAGE_SIZE);
    }
    const query = typeof body?.query === 'string' ? body.query.trim() : '';
    const offset = page * pageSize;

    // LEFT JOIN：图片记录被删掉后，它历史上的访问日志仍要留在日志页里可查
    if (query) {
      const like = `%${query}%`;
      const { results } = await env.IMG.prepare(
        `SELECT tgimglog.*, imginfo.rating AS rating, imginfo.total AS total FROM tgimglog LEFT JOIN imginfo ON tgimglog.url = imginfo.url WHERE tgimglog.url LIKE ? ORDER BY tgimglog.id DESC LIMIT ? OFFSET ?`
      ).bind(like, pageSize, offset).all();
      const total = await env.IMG.prepare(`SELECT COUNT(*) as total FROM tgimglog WHERE url LIKE ?`).bind(like).first();
      return Response.json({
        code: 200,
        success: true,
        message: 'success',
        data: results || [],
        page,
        limit: pageSize,
        total: total?.total || 0
      });
    }

    const { results } = await env.IMG.prepare(
      `SELECT tgimglog.*, imginfo.rating AS rating, imginfo.total AS total FROM tgimglog LEFT JOIN imginfo ON tgimglog.url = imginfo.url ORDER BY tgimglog.id DESC LIMIT ? OFFSET ?`
    ).bind(pageSize, offset).all();
    const total = await env.IMG.prepare(`SELECT COUNT(*) as total FROM tgimglog`).first();
    return Response.json({
      code: 200,
      success: true,
      message: 'success',
      data: results || [],
      page,
      limit: pageSize,
      total: total?.total || 0
    });
  } catch (error) {
    return Response.json({
      code: 500,
      success: false,
      message: error?.message || '读取访问日志失败',
      data: null,
      page,
      limit: pageSize,
    }, {
      status: 500,
      headers: corsHeaders,
    })
  }
}
