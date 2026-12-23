export const runtime = 'edge';
import { getRequestContext } from '@cloudflare/next-on-pages';

const corsHeaders = {
  'Access-Control-Allow-Origin': '*',
  'Access-Control-Allow-Headers': 'Content-Type',
  'Access-Control-Max-Age': '86400', // 24 hours
  'Content-Type': 'application/json'
};

// 图片总数（前台显示用）
export async function GET() {
  const { env } = getRequestContext();

  if (!env.IMG) {
    return Response.json({
      code: 500,
      success: false,
      message: 'no db',
      total: '?'
    }, {
      status: 500,
      headers: corsHeaders,
    })
  }

  try {
    const total = await env.IMG.prepare('SELECT COUNT(*) as total FROM imginfo').first();
    return Response.json({
      code: 200,
      success: true,
      message: 'success',
      total: total?.total ?? 0
    }, { headers: corsHeaders });
  } catch (error) {
    return Response.json({
      code: 500,
      success: false,
      message: '读取总数失败',
    }, {
      status: 500,
      headers: corsHeaders,
    })
  }
}
