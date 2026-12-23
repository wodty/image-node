export const runtime = 'edge';
import { clientIp } from '@/lib/http';

// 返回调用方 IP（前台用来显示自己的出口 IP，不写库）
export async function GET(request) {
  return new Response(
    JSON.stringify({ ip: clientIp(request) }),
    {
      status: 200,
      headers: { 'content-type': 'application/json' }
    }
  )
}
