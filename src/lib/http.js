// 统一的客户端 IP 解析：Cloudflare 一定会带 CF-Connecting-IP，
// 其次是代理链里的 X-Forwarded-For（取第一段）。都缺失时回落到 socket（本地 dev）。
// 注意：edge runtime 的 Request 没有 socket 属性，必须用可选链，否则会抛 TypeError。
export function clientIp(request) {
  const h = request?.headers;
  const raw =
    h?.get('cf-connecting-ip') ||
    h?.get('x-forwarded-for') ||
    h?.get('x-real-ip') ||
    request?.socket?.remoteAddress ||
    '';
  const first = String(raw || '').split(',')[0].trim();
  return first || 'IP not found';
}
