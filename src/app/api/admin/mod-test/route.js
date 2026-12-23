export const runtime = 'edge';
import { getRequestContext } from '@cloudflare/next-on-pages';
import { readConfig } from '@/lib/siteConfig';
import { testModeration } from '@/lib/moderation';

// 后台"测试鉴黄"：用内置小图真实调一次第三方接口，返回是否连通与判定分值
export async function POST() {
  const { env } = getRequestContext();
  if (!env.IMG) {
    return Response.json({ success: false, message: 'D1 未绑定（变量名需为 IMG）' }, { status: 500 });
  }
  const cfg = await readConfig(env.IMG);
  const result = await testModeration(cfg);
  return Response.json({ success: result.ok, code: 200, provider: cfg.mod_provider, ...result });
}
