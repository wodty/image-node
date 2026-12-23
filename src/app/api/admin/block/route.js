
import { getRequestContext } from '@cloudflare/next-on-pages';
import { logOp } from '@/lib/oplog';

const corsHeaders = {
  'Access-Control-Allow-Origin': '*',
  'Access-Control-Allow-Headers': 'Content-Type',
  'Access-Control-Max-Age': '86400', // 24 hours
  'Content-Type': 'application/json'
};

export const runtime = 'edge';

export async function PUT(request) {
  const { env } = getRequestContext();

  try {
    let body;
    try {
      body = await request.json();
    } catch (error) {
      return Response.json({ code: 400, success: false, message: '请求体不是合法 JSON' }, { status: 400, headers: corsHeaders });
    }
    const { rating, name } = body || {};
    if (!name) {
      return Response.json({ code: 400, success: false, message: '缺少 name（记录 url）' }, { status: 400, headers: corsHeaders });
    }
    const nextRating = Number(rating) || 0;
    const setData = await env.IMG.prepare('UPDATE imginfo SET rating = ? WHERE url = ?').bind(nextRating, name).run()
    // D1 的 changes=0 说明这条记录不存在（例如已被删除），不能假装成功
    if (setData?.meta && setData.meta.changes === 0) {
      return Response.json({ code: 404, success: false, message: '记录不存在或已被删除' }, { status: 404, headers: corsHeaders });
    }
    // rating=3 只是“不上展示墙 + 直链返回拦截图”，记录和 Telegram 文件都还在，点回来即恢复
    await logOp(
      env,
      request,
      nextRating === 3 ? 'block' : 'unblock',
      name,
      nextRating === 3 ? '标记屏蔽：不进展示墙，直链 302 到拦截图' : `恢复展示（rating=${nextRating}）`
    );
    return Response.json({
      "code": 200,
      "success": true,
      "message": setData.success,
    });

  } catch (error) {
    return Response.json({
      "code": 500,
      "success": false,
      "message": error.message,
    }, {
      status: 500,
      headers: corsHeaders,
    })
  }

}
