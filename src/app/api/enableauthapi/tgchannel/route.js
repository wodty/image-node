export const runtime = 'edge';
import { getRequestContext } from '@cloudflare/next-on-pages';
import { readConfig } from '@/lib/siteConfig';
import { moderationEnabled, rateImage } from '@/lib/moderation';
import { allocCode, ensureCodeColumn, ensurePreviewColumn, ensureHashColumn, sha256Hex } from '@/lib/naming';
import { logOp } from '@/lib/oplog';
import { checkUploadRate } from '@/lib/rateLimit';



const corsHeaders = {
	'Access-Control-Allow-Origin': '*',
	'Access-Control-Allow-Headers': 'Content-Type',
	'Access-Control-Max-Age': '86400', // 24 hours
	'Content-Type': 'application/json'
};

export async function POST(request) {
	const { env, cf, ctx } = getRequestContext();
	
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

	const formData = await request.formData();
	const uploadFile = formData.get('file');

	if (!uploadFile || typeof uploadFile === 'string') {
		return Response.json({
			status: 400,
			message: `no file`,
			success: false
		}, { status: 400, headers: corsHeaders })
	}

	const fileType = uploadFile.type || 'application/octet-stream';

	// 只收图片和视频：挡住把频道当文件中转站用的上传（例如 exe/压缩包）
	const ALLOWED_PREFIX = ['image/', 'video/'];
	if (!ALLOWED_PREFIX.some(p => fileType.startsWith(p))) {
		return Response.json({
			status: 400,
			message: `only image or video allowed, got ${fileType}`,
			success: false
		}, { status: 400, headers: corsHeaders })
	}

	// Telegram getFile 单文件下载上限 20MB，超过则取不回来
	const MAX_BYTES = 20 * 1024 * 1024;
	if (uploadFile.size > MAX_BYTES) {
		return Response.json({
			status: 400,
			message: `file too large, max 20MB`,
			success: false
		}, { status: 400, headers: corsHeaders })
	}

	const req_url = new URL(request.url);
	const siteCfg = env.IMG ? await readConfig(env.IMG) : null;

	// 上传限频：免登录上传必须挡一下刷子，阈值在后台「站点设置」里可改，0 = 不限
	const rate = await checkUploadRate(env.IMG, clientIp, {
		perMinute: Number(siteCfg?.rate_per_min) || 0,
		perHour: Number(siteCfg?.rate_per_hour) || 0,
	});
	if (!rate.ok) {
		return Response.json({
			status: 429,
			success: false,
			code: 429,
			message: `上传过于频繁（${rate.scope === 'hour' ? '每小时' : '每分钟'}上限），请 ${rate.retryAfter} 秒后再试`,
		}, {
			status: 429,
			headers: { ...corsHeaders, 'Retry-After': String(rate.retryAfter || 60) },
		})
	}

	// 内容哈希预判：同一份文件之前传过就直接复用旧记录，
	// 不再往 Telegram 频道里多发一条一模一样的消息，也不再占用一个新流水号
	let contentHash = null;
	let uploadBytes = null;
	if (env.IMG) {
		try {
			await ensureHashColumn(env.IMG);
			uploadBytes = new Uint8Array(await uploadFile.arrayBuffer());
			contentHash = await sha256Hex(uploadBytes);
			const hit = await env.IMG
				.prepare('SELECT url, code, ext, rating, preview_id FROM imginfo WHERE hash = ? ORDER BY id ASC LIMIT 1')
				.bind(contentHash)
				.first();
			if (hit) {
				const hitPath = hit.code ? `${hit.code}${hit.ext ? `.${hit.ext}` : ''}` : '';
				const fileIdUrl = `${req_url.origin}/api${hit.url}`;
				const reuseUrl = hitPath ? `${req_url.origin}/api/cfile/${hitPath}` : fileIdUrl;
				return Response.json({
					url: reuseUrl,
					url_ext: reuseUrl,
					url_fileid: fileIdUrl,
					url_preview: hit.preview_id ? `${req_url.origin}/api/thumb/${hitPath || String(hit.url).split('/').pop()}` : '',
					path: hitPath,
					code: hit.code || '',
					ext: hit.ext || '',
					status: 200,
					name: uploadFile.name || '',
					msg: '3',
					dedup: true,
					rating_index: Number(hit.rating) || 0,
					moderation: null,
					mod_skipped: null,
				}, { status: 200, headers: corsHeaders });
			}
		} catch (error) {
			// 哈希去重失败不影响上传主流程，继续走正常发送
			console.log('hash dedupe skipped:', error?.message);
			contentHash = null;
		}
	}

	// 选发送方式：sendPhoto 会压缩且限 10MB，gif 和大图改用 sendDocument 原样保存
	let endpoint, fileTypevalue;
	if (fileType.startsWith('video/')) {
		endpoint = 'sendVideo'; fileTypevalue = 'video';
	} else if (fileType === 'image/gif' || uploadFile.size > 10 * 1024 * 1024) {
		endpoint = 'sendDocument'; fileTypevalue = 'document';
	} else {
		endpoint = 'sendPhoto'; fileTypevalue = 'photo';
	}


	const up_url = `https://api.telegram.org/bot${env.TG_BOT_TOKEN}/${endpoint}`;
	let newformData = new FormData();
	newformData.append("chat_id", env.TG_CHAT_ID);
	newformData.append(fileTypevalue, uploadFile);

	try {
		const res_img = await fetch(up_url, {
			method: "POST",
			headers: {
				"User-Agent": " Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/121.0.0.0 Safari/537.36 Edg/121.0.0.0"
			},
			body: newformData,
		});


		let responseData = await res_img.json();
		const fileData = await getFile(responseData);

		// Telegram 明确拒收（文件损坏、类型不符、频道无权限等）：不要往下走，
		// 否则 fileData 为 null，会抛出 "Cannot read properties of null" 这种看不懂的 500
		if (!fileData || !fileData.file_id) {
			const tgDesc = responseData?.description || 'Telegram 未返回文件信息';
			console.log('tg upload rejected:', tgDesc);
			// 注意：不能回 502/504——Cloudflare 会把函数返回的这两个状态替换成自己的错误页，
			// 调用方就拿不到 message 了。文件本身不合格，用 400 更贴切。
			return Response.json({
				status: 400,
				success: false,
				code: 400,
				message: `上传失败：${tgDesc}`,
			}, {
				status: 400,
				headers: corsHeaders,
			})
		}

		// 带后缀直链：兼容只认扩展名的客户端/论坛，实际取图仍走同一个 file_id
		const extHint = pickExt(uploadFile.name, fileType, endpoint);

		// Telegram 对同一份内容会回同一个 file_id。重复上传同一张图不能再插一条新记录：
		// 否则一个 file_id 会挂多个 code，按 url 删除/屏蔽会连带影响别的记录，展示墙也会重复出现
		let existing = null;
		if (env.IMG) {
			try {
				existing = await env.IMG
					.prepare('SELECT code, ext, rating, hash FROM imginfo WHERE url = ? ORDER BY id ASC LIMIT 1')
					.bind(`/cfile/${fileData.file_id}`)
					.first();
				// 老记录没有 hash：顺手补上，下次同内容上传就能在发 Telegram 之前被拦住
				if (existing && !existing.hash && contentHash) {
					await env.IMG.prepare('UPDATE imginfo SET hash = ? WHERE url = ?').bind(contentHash, `/cfile/${fileData.file_id}`).run();
					existing.hash = contentHash;
				}
			} catch (error) {
				existing = null;
			}
		}

		// 命名：按天分级 + 当日流水号，产出 2026/12/23/00001.jpeg 这样的路径
		let code = '';
		let ext = existing?.ext || extHint;
		if (existing?.code) {
			code = existing.code;
		} else if (env.IMG) {
			try {
				await ensureCodeColumn(env.IMG);
				const allocated = await allocCode(env.IMG);
				code = allocated.code;
			} catch (error) {
				code = '';
			}
		}
		if (!ext && endpoint === 'sendPhoto') ext = 'jpeg';

		const fileIdUrl = `${req_url.origin}/api/cfile/${fileData.file_id}`;
		const prettyPath = code ? `${code}.${ext || 'bin'}` : '';
		const prettyUrl = prettyPath ? `${req_url.origin}/api/cfile/${prettyPath}` : fileIdUrl;

		// 预览图直链：同一套分级路径，走 /api/thumb
		const thumbUrl = fileData.preview_id
			? (prettyPath ? `${req_url.origin}/api/thumb/${prettyPath}` : `${req_url.origin}/api/thumb/${fileData.file_id}`)
			: '';

		const data = {
			"url": prettyUrl,
			"url_ext": prettyUrl,
			"url_fileid": fileIdUrl,
			"url_preview": thumbUrl,
			"path": prettyPath,
			"code": code,
			"ext": ext || '',
			"status": 200,
			"name": fileData.file_name,
			"sizes": (responseData?.result?.photo || []).map((p) => `${p.width}x${p.height}`)
		}
		if (!env.IMG) {
			data.env_img = "null"
			return Response.json({
				...data,
				msg: "1"
			}, {
				status: 200,
				headers: corsHeaders,
			})
		} else {
			// nowTime 声明在 try 之外：catch 里也要用，写在 try 内会因暂时性死区再次抛错
			let nowTime = await get_nowTime()
			try {
				// 鉴黄：只对图片做，视频跳过（未开启时 rating=0，展示墙照常展示）
				// 同图重复上传时沿用库里已有的评级，不再调用一次第三方接口（省额度、结果也一致）
				const strictMod = String(siteCfg?.mod_strict || '') === '1';
				let rating_index = existing ? Number(existing.rating) || 0 : 0;
				let modDetail = null;
				let modSkipped = null;
				const modReady = moderationEnabled(siteCfg);
				if (existing) {
					// 同图重复上传：沿用库里评级，不重复调用鉴黄，也不重复插记录
				} else if (fileType.startsWith('image/') && modReady) {
					if (uploadFile.size > 12 * 1024 * 1024) {
						modSkipped = '图片超过 12 MB，未做鉴黄';
					} else {
						try {
							// 复用前面算哈希时读到的字节，避免重复读一遍 12MB
							const bytes = uploadBytes || new Uint8Array(await uploadFile.arrayBuffer());
							const mod = await rateImage(siteCfg, bytes, fileType, uploadFile.name);
							rating_index = mod.rating;
							modDetail = mod.detail || mod.error || null;
						} catch (error) {
							console.log('moderation failed:', error?.message);
						}
					}
				} else if (!fileType.startsWith('image/')) {
					modSkipped = '视频不做鉴黄';
				}

				// 严格模式：命中直接拒收，不写库、不返回任何链接（文件仍在频道里，可用 file_id 找回）
				if (strictMod && rating_index === 3) {
					await logOp(env, request, 'reject', `/cfile/${fileData.file_id}`, `鉴黄命中，已拒收（score=${modDetail?.score ?? 'n/a'}，阈值=${modDetail?.threshold ?? 'n/a'}）`);
					return Response.json({
						code: 403,
						success: false,
						status: 403,
						message: '图片被判定为敏感内容，已拒绝上传',
						rating_index: 3,
						moderation: modDetail,
					}, {
						status: 403,
						headers: corsHeaders,
					});
				}

				nowTime = await get_nowTime()
				// 同 file_id 已有记录就不再插新行（dedup），否则一个 file_id 会挂多个 code
				if (!existing) {
					await insertImageData(env.IMG, `/cfile/${fileData.file_id}`, Referer, clientIp, rating_index, nowTime, extHint, code, fileData.preview_id, contentHash);
				}

				return Response.json({
					...data,
					msg: existing ? "3" : "2",
					dedup: Boolean(existing),
					Referer: Referer,
					clientIp: clientIp,
					rating_index: rating_index,
					moderation: modDetail,
					mod_skipped: modSkipped,
					mod_strict: strictMod,
					nowTime: nowTime
				}, {
					status: 200,
					headers: corsHeaders,
				})




			} catch (error) {
				// 写库失败：文件已经进了频道，但索引没落地，这种记录不该补一条 rating=-1 的脏行到展示墙
				console.log('insert failed:', error?.message);
				return Response.json({
					status: 500,
					success: false,
					code: 500,
					message: '文件已上传，但写入索引失败，请稍后重试',
					url_fileid: `${req_url.origin}/api/cfile/${fileData.file_id}`,
				}, {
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
		}, {
			status: 500,
			headers: corsHeaders,
		})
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

const getFile = async (response) => {
	try {
		if (!response.ok) {
			return null;
		}

		const getFileDetails = (file, thumb) => ({
			file_id: file.file_id,
			file_name: file.file_name || file.file_unique_id,
			preview_id: thumb && thumb.file_id ? thumb.file_id : null
		});

		if (response.result.photo) {
			const photos = [...response.result.photo].sort((a, b) => (b.width * b.height) - (a.width * a.height));
			const largestPhoto = photos[0];
			return getFileDetails(largestPhoto, pickThumbSize(photos));
		}

		if (response.result.video) {
			const video = response.result.video;
			return getFileDetails(video, video.thumbnail || video.thumb || null);
		}

		if (response.result.document) {
			const doc = response.result.document;
			return getFileDetails(doc, doc.thumbnail || doc.thumb || null);
		}

		return null;
	} catch (error) {
		console.error('Error getting file id:', error.message);
		return null;
	}
};

// Telegram 会把同一张图存成多档尺寸，挑一档当预览图：
// 取小于原图、且宽度最接近 400px 的那档（没有就取次大一档），避免拿到 60x90 这种过小的缩略图
function pickThumbSize(photos) {
	if (!photos || photos.length <= 1) return null;
	const largest = photos.reduce((a, b) => (a.width * a.height >= b.width * b.height ? a : b));
	const smaller = photos
		.filter((p) => p.file_id !== largest.file_id && p.width < largest.width)
		.sort((a, b) => a.width - b.width);
	if (smaller.length === 0) return null;
	const target = 320;
	const picked = smaller.reduce((best, cur) =>
		Math.abs(cur.width - target) < Math.abs(best.width - target) ? cur : best
	);
	return picked;
}



async function insertImageData(env, src, referer, ip, rating, time, ext, code, previewId, hash) {
	try {
		await ensureExtColumn(env);
		await ensurePreviewColumn(env);
		await ensureHashColumn(env);
		await env.prepare(
			`INSERT INTO imginfo (url, referer, ip, rating, total, time, ext, code, preview_id, hash) VALUES (?, ?, ?, ?, 1, ?, ?, ?, ?, ?)`
		).bind(src, referer, ip, rating, time, ext || null, code || null, previewId || null, hash || null).run()
	} catch (error) {
		// 老库缺 code/ext/preview_id/hash 列时退回最基础字段，保证上传不失败。
		// 只保留一级降级：新列在项目里都已 ensure，层层嵌套容易把括号写坏。
		try {
			await env.prepare(
				`INSERT INTO imginfo (url, referer, ip, rating, total, time) VALUES (?, ?, ?, ?, 1, ?)`
			).bind(src, referer, ip, rating, time).run()
		} catch (e2) {
			console.log('insertImageData failed:', e2?.message)
			throw e2
		}
	}
}

let extColumnReady = false;
async function ensureExtColumn(db) {
	if (extColumnReady) return;
	try {
		await db.prepare('ALTER TABLE imginfo ADD COLUMN ext TEXT').run();
	} catch (error) {
		// 列已存在，忽略
	}
	extColumnReady = true;
}



const EXT_BY_MIME = {
	'image/jpeg': 'jpeg', 'image/jpg': 'jpg', 'image/png': 'png', 'image/gif': 'gif',
	'image/webp': 'webp', 'image/bmp': 'bmp', 'image/avif': 'avif', 'image/heic': 'heic',
	'video/mp4': 'mp4', 'video/webm': 'webm', 'video/quicktime': 'mov',
	'video/x-matroska': 'mkv', 'video/x-msvideo': 'avi',
};
const KNOWN_EXT = new Set(['jpg', 'jpeg', 'png', 'gif', 'webp', 'bmp', 'avif', 'heic', 'mp4', 'mov', 'webm', 'mkv', 'avi']);

// 推断"带后缀直链"应该用什么后缀：
// sendPhoto 会被 Telegram 转成 jpeg，此时后缀固定 jpeg；其余按原文件名/MIME
function pickExt(name, mime, endpoint) {
	if (endpoint === 'sendPhoto') return 'jpeg';
	const matched = /\.([A-Za-z0-9]{2,5})$/.exec(name || '');
	if (matched && KNOWN_EXT.has(matched[1].toLowerCase())) return matched[1].toLowerCase();
	return EXT_BY_MIME[(mime || '').toLowerCase()] || '';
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



async function getRating(env, url) {

	try {
		const file_path = await getFile_path(env, url);

		const apikey = env.ModerateContentApiKey
		const ModerateContentUrl = apikey ? `https://api.moderatecontent.com/moderate/?key=${apikey}&` : ""

		const ratingApi = env.RATINGAPI ? `${env.RATINGAPI}?` : ModerateContentUrl;

		if (ratingApi) {
			const res = await fetch(`${ratingApi}url=https://api.telegram.org/file/bot${env.TG_BOT_TOKEN}/${file_path}`);
			const data = await res.json();
			const rating_index = data.hasOwnProperty('rating_index') ? data.rating_index : -1;

			return rating_index;
		} else {
			return 0
		}


	} catch (error) {
		return -1
	}
}
