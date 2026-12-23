export const runtime = 'edge';
import { getRequestContext } from '@cloudflare/next-on-pages';

const corsHeaders = {
  'Access-Control-Allow-Origin': '*',
  'Access-Control-Allow-Headers': 'Content-Type',
  'Access-Control-Max-Age': '86400', // 24 hours
  'Content-Type': 'application/json'
};


function getContentType(fileName) {
  const extension = fileName.split('.').pop().toLowerCase();
  const mimeTypes = {
    'jpg': 'image/jpeg',
    'jpeg': 'image/jpeg',
    'png': 'image/png',
    'gif': 'image/gif',
    'bmp': 'image/bmp',
    'webp': 'image/webp',
    'svg': 'image/svg+xml',
    'pdf': 'application/pdf',
    'txt': 'text/plain',
    'html': 'text/html',
    'json': 'application/json',
    'mp4': 'video/mp4',
    'avi': 'video/x-msvideo',
    'mov': 'video/quicktime',
    'wmv': 'video/x-ms-wmv',
    'flv': 'video/x-flv',
    'mkv': 'video/x-matroska'
  };
  return mimeTypes[extension] || null;
}

// 文件名无扩展名时（TG 的 file_path 经常没有），按文件头判断真实类型
function sniffContentType(bytes) {
  if (!bytes || bytes.length < 12) return null;
  const b = bytes;
  if (b[0] === 0xFF && b[1] === 0xD8 && b[2] === 0xFF) return 'image/jpeg';
  if (b[0] === 0x89 && b[1] === 0x50 && b[2] === 0x4E && b[3] === 0x47) return 'image/png';
  if (b[0] === 0x47 && b[1] === 0x49 && b[2] === 0x46) return 'image/gif';
  if (b[0] === 0x52 && b[1] === 0x49 && b[2] === 0x46 && b[3] === 0x46) return 'image/webp';
  if (b[0] === 0x42 && b[1] === 0x4D) return 'image/bmp';
  if (b[0] === 0x25 && b[1] === 0x50 && b[2] === 0x44 && b[3] === 0x46) return 'application/pdf';
  if (b[0] === 0x00 && b[1] === 0x00 && b[2] === 0x00 && (b[3] === 0x18 || b[3] === 0x20)) return 'video/mp4';
  if (b[0] === 0x1A && b[1] === 0x45 && b[2] === 0xDF && b[3] === 0xA3) return 'video/webm';
  return null;
}

function resolveContentType(fileName, bytes, extHint) {
  return (
    getContentType(fileName) ||
    sniffContentType(bytes) ||
    (extHint ? getContentType(`x.${extHint}`) : null) ||
    'application/octet-stream'
  );
}

// 允许在 file_id 后面追加扩展名，产出形如 /api/cfile/<file_id>.jpeg 的"带后缀直链"，
// 兼容只认后缀名的客户端；查库和取文件仍然只用 file_id 本体。
const KNOWN_EXT = new Set([
  'jpg', 'jpeg', 'png', 'gif', 'bmp', 'webp', 'svg',
  'mp4', 'mov', 'webm', 'mkv', 'avi', 'wmv', 'flv',
  'pdf', 'txt', 'json',
]);

function splitFileId(raw) {
  const value = raw || '';
  const matched = /^(.*?)\.([A-Za-z0-9]{2,5})$/.exec(value);
  if (matched && KNOWN_EXT.has(matched[2].toLowerCase()) && matched[1]) {
    return { fileId: matched[1], extHint: matched[2].toLowerCase() };
  }
  return { fileId: value, extHint: null };
}


export async function OPTIONS(request) {
  return new Response(null, {
    headers: corsHeaders
  });
}

// 判断Referer是否允许


export async function GET(request, { params }) {
  let { env, cf, ctx } = getRequestContext();

  const segments = (Array.isArray(params?.name) ? params.name : [params?.name]).filter(Boolean);
  const joined = segments.join('/');

  // 两种形态都支持：
  //   1) 老链接 /api/cfile/<file_id>[.ext]  —— 保持 100% 兼容，不做任何跳转
  //   2) 新路径 /api/cfile/2026/12/23/00001.jpeg —— 由 code 反查 file_id
  let fileId;
  let extHint = null;
  let resolvedUrl = null; // 库里的规范记录 /cfile/<file_id>

  if (segments.length > 1) {
    const parsed = splitFileId(joined);
    extHint = parsed.extHint;
    const row = await lookupByCode(env.IMG, parsed.fileId);
    if (!row) {
      return new Response('Not Found', {
        status: 404,
        headers: { "Content-Type": "text/plain; charset=utf-8", "Access-Control-Allow-Origin": "*" }
      })
    }
    resolvedUrl = row.url;
    fileId = resolvedUrl.slice(resolvedUrl.lastIndexOf('/') + 1);
  } else {
    const parsed = splitFileId(joined);
    fileId = parsed.fileId;
    extHint = parsed.extHint;
    resolvedUrl = `/cfile/${fileId}`;
  }

  const name = fileId;
  const req_url = new URL(request.url);

  if (!env.TG_BOT_TOKEN || !env.TG_CHAT_ID) {
    return Response.json({
      status: 500,
      message: `TG_BOT_TOKEN or TG_CHAT_ID is not Set`,
      success: false
    }, {
      status: 500,
      headers: corsHeaders,
    })
  }

  const ip = request.headers.get('x-forwarded-for') || request.headers.get('x-real-ip') || request.socket.remoteAddress;
  const clientIp = ip ? ip.split(',')[0].trim() : 'IP not found';
  const Referer = request.headers.get('Referer') || "Referer";

  // 缓存键按 file_id 归一化：带后缀与不带后缀两条链接共用同一份边缘缓存
  // ?raw=1 跳过边缘缓存直连 Telegram，用于排查"取到的图不对/是旧图"
  const bypassCache = req_url.searchParams.has('raw');
  const cacheKey = new Request(`${req_url.origin}/api/_edgecache/v5/cfile/${fileId}`, { method: 'GET' });
  const cache = caches.default;

  let rating
  let recordMissing = false

  try {
    rating = await getRating(env.IMG, `/cfile/${name}`);
    if (rating === null) {
      // 数据库里没有这条记录：视为已删除（getRating 查询异常时返回 null，下面用存在性再确认一次）
      const exist = await env.IMG.prepare('SELECT 1 as ok FROM imginfo WHERE url = ? LIMIT 1')
        .bind(`/cfile/${name}`).first();
      recordMissing = !exist;
    }
    if (req_url.searchParams.has('dbg')) {
      return Response.json({ dbg: 1, name, resolvedUrl, rating, type: typeof rating, referer: Referer, segments });
    }
    if (rating === 3 && !(Referer === `${req_url.origin}/admin` || Referer === `${req_url.origin}/list` || Referer === `${req_url.origin}/`)) {
      await logRequest(env, name, Referer, clientIp);
      return Response.redirect(`${req_url.origin}/img/blocked.png`, 302);
    }

  } catch (error) {
    // 数据库异常时不判 404，避免误伤正常图片
    recordMissing = false;
    console.log(error);

  }

  if (recordMissing) {
    return new Response('Not Found', {
      status: 404,
      headers: { "Content-Type": "text/plain; charset=utf-8", "Access-Control-Allow-Origin": "*" }
    })
  }

  // 检查缓存
  let cachedResponse = bypassCache ? null : await cache.match(cacheKey);
  if (cachedResponse) {
    if (!(Referer === `${req_url.origin}/admin` || Referer === `${req_url.origin}/list` || Referer === `${req_url.origin}/`)) {
      await logRequest(env, name, Referer, clientIp);
    }
    // 如果缓存中存在，直接返回缓存响应
    return cachedResponse
  }


  try {
    const file_path = await getFile_path(env, name);
    let fileName = file_path.split('/').pop();
    // 带后缀直链：下载落地文件名补上扩展名
    if (extHint && !/\.[A-Za-z0-9]{2,5}$/.test(fileName)) {
      fileName = `${fileName}.${extHint}`;
    }

    if (file_path === "error") {
      return Response.json({
        status: 500,
        message: ` ${error.message}`,
        success: false
      }
        , {
          status: 500,
          headers: corsHeaders,
        })

    } else {
      const res = await fetch(`https://api.telegram.org/file/bot${env.TG_BOT_TOKEN}/${file_path}`, {
        method: request.method,
        headers: request.headers,
        body: request.body,
      });

      if (res.ok) {
        const fileBuffer = await res.arrayBuffer();

        const contentType = resolveContentType(fileName, new Uint8Array(fileBuffer), extHint);
        const inline = contentType.startsWith("image/") || contentType.startsWith("video/");
        const responseHeaders = {
          "Content-Disposition": `${inline ? "inline" : "attachment"}; filename*=UTF-8''${encodeURIComponent(fileName)}`,
          "Access-Control-Allow-Origin": "*",
          "Content-Type": contentType,
          // 浏览器缓存 1 小时；边缘缓存交给下面的 Cache API（按 file_id 作键）
          // 用 CDN-Cache-Control 明确禁止 CDN 再按 URL 缓存一层，否则路径被回收后会拿到旧图
          "CDN-Cache-Control": "no-store",
          "Cache-Control": inline ? "public, max-age=3600" : "no-store"
        };
        const response_img = new Response(fileBuffer, {
          headers: responseHeaders
        });

        if (inline && !bypassCache) {
          ctx.waitUntil(cache.put(cacheKey, response_img.clone()));
        }

        if (Referer === `${req_url.origin}/admin` || Referer === `${req_url.origin}/list` || Referer === `${req_url.origin}/`) {
          return response_img;

        } else if (!env.IMG) {
          return response_img

        } else {
          await logRequest(env, name, Referer, clientIp);
          return response_img

        }
      } else {
        return Response.json({
          status: 500,
          message: ` ${error.message}`,
          success: false
        }
          , {
            status: 500,
            headers: corsHeaders,
          })
      }
    }
  } catch (error) {
    return Response.json({
      status: 500,
      message: ` ${error.message}`,
      success: false
    }
      , {
        status: 500,
        headers: corsHeaders,
      })
  }


}




// 新的日期路径（2026/12/23/00001）→ imginfo 里的规范记录
async function lookupByCode(DB, code) {
  if (!DB || !code) return null;
  try {
    return await DB.prepare('SELECT url FROM imginfo WHERE code = ? LIMIT 1').bind(code).first();
  } catch (error) {
    return null;
  }
}


async function getFile_path(env, file_id) {
  try {
    const url = `https://api.telegram.org/bot${env.TG_BOT_TOKEN}/getFile?file_id=${file_id}`;
    const res = await fetch(url, {
      method: 'GET',
      headers: {
        "User-Agent": " Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome"
      },
    })

    let responseData = await res.json();

    if (responseData.ok) {
      const file_path = responseData.result.file_path
      return file_path
    } else {
      return "error";
    }
  } catch (error) {
    return "error";

  }


}



// 插入 tgimglog 记录
async function insertTgImgLog(DB, url, referer, ip, time) {
  const iImglog = await DB.prepare('INSERT INTO tgimglog (url, referer, ip, time) VALUES (?, ?, ?, ?)')
    .bind(url, referer, ip, time)
    .run();
}



// 从数据库获取鉴黄信息
async function getRating(DB, url) {
  const ps = DB.prepare('SELECT rating FROM imginfo WHERE url = ?').bind(url);
  const result = await ps.first();
  return result ? result.rating : null;
}





async function get_nowTime() {
  const options = {
    timeZone: 'Asia/Shanghai',
    year: 'numeric',
    month: 'long',
    day: 'numeric',
    hour12: false,
    hour: '2-digit',
    minute: '2-digit',
    second: '2-digit'
  };
  const timedata = new Date();
  const formattedDate = new Intl.DateTimeFormat('zh-CN', options).format(timedata);

  return formattedDate

}


// 异步日志记录
async function logRequest(env, name, referer, ip) {
  try {
    const nowTime = await get_nowTime()
    await insertTgImgLog(env.IMG, `/cfile/${name}`, referer, ip, nowTime);
    const setData = await env.IMG.prepare('UPDATE imginfo SET total = total + 1 WHERE url = ?').bind(`/cfile/${name}`).run()
  } catch (error) {
    console.error('Error logging request:', error);
  }
}