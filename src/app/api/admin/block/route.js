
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
  let { rating, name } = await request.json()
  const { env } = getRequestContext();

  try {
    const nextRating = Number(rating) || 0;
    const setData = await env.IMG.prepare('UPDATE imginfo SET rating = ? WHERE url = ?').bind(nextRating, name).run()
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
