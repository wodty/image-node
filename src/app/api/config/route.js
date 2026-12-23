export const runtime = 'edge';
import { getRequestContext } from '@cloudflare/next-on-pages';
import { readConfig } from '@/lib/siteConfig';

const corsHeaders = {
  'Access-Control-Allow-Origin': '*',
  'Access-Control-Allow-Headers': 'Content-Type',
  'Access-Control-Allow-Methods': 'GET,OPTIONS',
  'Access-Control-Max-Age': '86400',
};

export async function OPTIONS() {
  return new Response(null, { headers: corsHeaders });
}

// 前台读取站点配置：站点名称、副标题、Logo、底部提示
export async function GET() {
  const { env } = getRequestContext();
  const config = await readConfig(env.IMG);
  return Response.json(
    { success: true, code: 200, config },
    {
      headers: {
        ...corsHeaders,
        'Content-Type': 'application/json',
        'Cache-Control': 'no-store',
      },
    }
  );
}
