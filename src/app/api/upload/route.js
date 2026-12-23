export const runtime = 'edge';
import { getRequestContext } from '@cloudflare/next-on-pages';
import { POST as tgUpload } from '@/app/api/enableauthapi/tgchannel/route';

const corsHeaders = {
  'Access-Control-Allow-Origin': '*',
  'Access-Control-Allow-Headers': 'Content-Type, x-api-key, Authorization',
  'Access-Control-Allow-Methods': 'POST,OPTIONS',
  'Access-Control-Max-Age': '86400',
};

// 第三方客户端（脚本/桌面工具）先发 OPTIONS 预检，这里自己回，别依赖别的路由导出
export async function OPTIONS() {
  return new Response(null, { status: 204, headers: corsHeaders });
}

// 给第三方软件用的上传入口：与网页上传完全同一套逻辑（进 TG 频道 + 写索引 + 鉴黄）
// 如果配置了环境变量 UPLOAD_API_KEY，则要求请求头 x-api-key（或 ?key=）匹配
export async function POST(request) {
  const { env } = getRequestContext();
  const requiredKey = env.UPLOAD_API_KEY;
  if (requiredKey) {
    const provided =
      request.headers.get('x-api-key') ||
      request.headers.get('authorization')?.replace(/^Bearer\s+/i, '') ||
      new URL(request.url).searchParams.get('key');
    if (provided !== requiredKey) {
      return Response.json(
        { success: false, code: 401, message: 'invalid api key' },
        { status: 401, headers: { 'Access-Control-Allow-Origin': '*', 'Content-Type': 'application/json' } }
      );
    }
  }
  return tgUpload(request);
}
