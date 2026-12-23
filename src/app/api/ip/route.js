export const runtime = 'edge';

// 返回调用方 IP（前台用来显示自己的出口 IP，不写库）
export async function GET(request) {
  const ip = request.headers.get('x-forwarded-for') || request.headers.get('x-real-ip') || request.socket?.remoteAddress;
  const clientIp = ip ? ip.split(',')[0].trim() : 'IP not found';

  return new Response(
    JSON.stringify({ ip: clientIp }),
    {
      status: 200,
      headers: { 'content-type': 'application/json' },
    }
  )
}
