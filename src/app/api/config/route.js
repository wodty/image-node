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

// 前台读取站点配置：只暴露展示需要的字段。
// 鉴黄密钥（mod_api_secret / mod_key / mod_api_user）属于后台机密，绝不能从这里出去——
// 后台请用 /api/admin/config（middleware 已校验管理员会话）。
const PUBLIC_KEYS = ['site_name', 'site_tagline', 'logo_url', 'footer_notice', 'wall_limit'];

export async function GET() {
  const { env } = getRequestContext();
  const config = await readConfig(env.IMG);
  const pub = {};
  for (const key of PUBLIC_KEYS) {
    if (config && config[key] !== undefined) pub[key] = config[key];
  }
  pub.mod_enabled = Boolean(config && config.mod_provider && config.mod_provider !== 'off');
  return Response.json(
    { success: true, code: 200, config: pub },
    {
      headers: {
        ...corsHeaders,
        'Content-Type': 'application/json',
        'Cache-Control': 'no-store',
      },
    }
  );
}
