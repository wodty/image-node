"use client";
import { useState, useEffect } from "react";
import Link from "next/link";
import ThemeToggle from "@/components/ThemeToggle";
import Footer from "@/components/Footer";
import { ToastContainer, toast } from "react-toastify";

const Copyable = ({ children }) => (
  <button
    type="button"
    className="field cursor-pointer truncate text-left"
    title="点击复制"
    onClick={() => {
      navigator.clipboard
        .writeText(String(children))
        .then(() => toast.success("已复制"))
        .catch(() => toast.error("复制失败"));
    }}
  >
    {children}
  </button>
);

const Code = ({ code, lang }) => {
  const copy = () => {
    navigator.clipboard
      .writeText(code)
      .then(() => toast.success("代码已复制"))
      .catch(() => toast.error("复制失败"));
  };
  return (
    <div className="relative">
      <button
        onClick={copy}
        className="t-accent absolute right-3 top-2.5 z-10 text-[10px] tracking-[0.18em] hover:opacity-70"
      >
        COPY
      </button>
      <pre className="panel-soft overflow-x-auto rounded-xl p-4 pr-16 font-mono text-[11.5px] leading-relaxed" style={{ border: "1px solid var(--line-soft)" }}>
        <code>{code}</code>
      </pre>
      {lang ? <div className="t-faint mt-1 text-right text-[10px] tracking-[0.2em]">{lang}</div> : null}
    </div>
  );
};

const Row = ({ children }) => <tr className="align-top">{children}</tr>;
const Th = ({ children }) => (
  <th className="t-faint whitespace-nowrap px-3 py-2 text-left text-[10px] font-medium tracking-[0.18em]">{children}</th>
);
const Td = ({ children, mono }) => (
  <td className={`px-3 py-2 text-[12px] leading-relaxed ${mono ? "font-mono text-[11.5px]" : ""}`}>{children}</td>
);

const Section = ({ id, kicker, title, children }) => (
  <section id={id} className="mb-6 scroll-mt-24">
    <div className="panel overflow-hidden">
      <div className="divider-y px-5 py-3">
        <div className="t-faint text-[10px] tracking-[0.28em]">{kicker}</div>
        <h2 className="t-main mt-1 text-base font-semibold tracking-wide">{title}</h2>
      </div>
      <div className="space-y-3 px-5 py-4">{children}</div>
    </div>
  </section>
);

export default function ApiDocs() {
  const [site, setSite] = useState({ site_name: "TELEGRAPH/IMAGE", site_tagline: "STORAGE NODE", logo_url: "" });
  const [origin, setOrigin] = useState("");

  useEffect(() => {
    setOrigin(window.location.origin);
    fetch("/api/config", { cache: "no-store" })
      .then((r) => r.json())
      .then((d) => {
        if (d?.config) {
          setSite((prev) => ({ ...prev, ...d.config }));
          document.title = `${d.config.site_name || "TELEGRAPH/IMAGE"} · 接口文档`;
        }
      })
      .catch(() => {});
  }, []);

  const base = origin || "https://你的域名";
  const nav = [
    { id: "quick", label: "速查" },
    { id: "upload", label: "上传" },
    { id: "links", label: "链接" },
    { id: "public", label: "公开接口" },
    { id: "admin", label: "后台接口" },
    { id: "errors", label: "错误码" },
    { id: "notes", label: "限制说明" },
  ];

  return (
    <>
      <header className="fixed inset-x-0 top-0 z-30" style={{ background: "var(--nav)", backdropFilter: "blur(14px)", borderBottom: "1px solid var(--line-soft)" }}>
        <div className="mx-auto flex h-16 w-full max-w-6xl items-center justify-between px-4">
          <Link href="/" className="flex items-center gap-2.5">
            {site.logo_url ? (
              // eslint-disable-next-line @next/next/no-img-element
              <img src={site.logo_url} alt="logo" className="h-8 w-8 rounded-lg object-contain" />
            ) : (
              <svg viewBox="0 0 32 32" className="h-8 w-8 t-accent" fill="none">
                <path d="M16 2.5 27.7 9.2v13.6L16 29.5 4.3 22.8V9.2L16 2.5Z" stroke="currentColor" strokeWidth="1.2" opacity="0.85" />
                <path d="M10.5 20.5 16 9.5l5.5 11h-3.2L16 15.4l-2.3 5.1h-3.2Z" fill="currentColor" opacity="0.9" />
              </svg>
            )}
            <div className="leading-none">
              <div className="t-main text-sm font-semibold tracking-[0.16em]">{site.site_name || "TELEGRAPH/IMAGE"}</div>
              <div className="t-faint mt-1 text-[10px] tracking-[0.3em]">API REFERENCE</div>
            </div>
          </Link>
          <div className="flex items-center gap-2.5">
            <Link href="/" className="btn btn-ghost h-9 px-4 text-xs">上传页</Link>
            <ThemeToggle />
          </div>
        </div>
      </header>

      <main className="relative z-10 mx-auto w-full max-w-6xl px-4 pb-16 pt-24">
        <section className="mb-7">
          <div className="t-faint mb-3 flex items-center gap-2 text-[11px] tracking-[0.3em]">
            <span className="h-px w-8" style={{ background: "var(--accent)" }} />
            INTERFACE SPECIFICATION
          </div>
          <h1 className="title-grad text-3xl font-bold tracking-tight sm:text-4xl">接口文档</h1>
          <p className="t-sub mt-3 max-w-2xl text-sm leading-relaxed">
            所有接口都在同一个域名下，路径以 <code className="t-accent font-mono">/api</code> 开头。上传不需要登录，取图不需要登录，
            只有后台管理类接口需要先登录控制台。
          </p>
          <div className="mt-5 flex flex-wrap gap-2">
            {nav.map((n) => (
              <a key={n.id} href={`#${n.id}`} className="badge hover:opacity-80">{n.label}</a>
            ))}
          </div>
        </section>

        <Section id="quick" kicker="00 / QUICKSTART" title="速查">
          <div className="grid gap-2 sm:grid-cols-2">
            <div className="panel-soft rounded-xl p-3">
              <div className="t-faint text-[10px] tracking-[0.22em]">BASE URL</div>
              <Copyable>{base}</Copyable>
            </div>
            <div className="panel-soft rounded-xl p-3">
              <div className="t-faint text-[10px] tracking-[0.22em]">上传接口</div>
              <Copyable>{`${base}/api/upload`}</Copyable>
            </div>
          </div>
          <ul className="t-sub space-y-1.5 text-[12.5px] leading-relaxed">
            <li>· 上传免登录；如果服务端配置了 <code className="font-mono t-accent">UPLOAD_API_KEY</code>，则需要带上密钥。</li>
            <li>· 只接受图片与视频，单文件上限 <b>20 MB</b>（Telegram 取回文件的硬限制）。</li>
            <li>· 每次上传都会同时给出三种链接：原图、预览图、兼容老格式的 file_id 链接。</li>
            <li>· 文件名按天分级：<code className="font-mono">/api/cfile/2026/12/23/00001.jpeg</code>（北京时间切日，5 位当日流水号）。</li>
          </ul>
        </Section>

        <Section id="upload" kicker="01 / UPLOAD" title="上传文件">
          <div className="panel-soft rounded-xl p-3">
            <div className="flex flex-wrap items-center gap-2">
              <span className="badge">POST</span>
              <code className="t-accent font-mono text-xs">/api/upload</code>
              <span className="t-faint text-[11px]">第三方软件专用，等价于网页上传</span>
            </div>
            <div className="mt-2 flex flex-wrap items-center gap-2">
              <span className="badge">POST</span>
              <code className="t-accent font-mono text-xs">/api/enableauthapi/tgchannel</code>
              <span className="t-faint text-[11px]">网页同款入口</span>
            </div>
          </div>

          <div className="overflow-x-auto">
            <table className="w-full border-collapse">
              <thead>
                <tr style={{ borderBottom: "1px solid var(--line)" }}>
                  <Th>位置</Th>
                  <Th>名称</Th>
                  <Th>必填</Th>
                  <Th>说明</Th>
                </tr>
              </thead>
              <tbody>
                <Row>
                  <Td>body（multipart/form-data）</Td>
                  <Td mono>file</Td>
                  <Td>是</Td>
                  <Td>要上传的文件，字段名固定为 <code className="font-mono">file</code></Td>
                </Row>
                <Row>
                  <Td>header</Td>
                  <Td mono>x-api-key</Td>
                  <Td>否</Td>
                  <Td>服务端设置了 UPLOAD_API_KEY 时才校验；也支持 <code className="font-mono">Authorization: Bearer &lt;key&gt;</code> 和 <code className="font-mono">?key=&lt;key&gt;</code></Td>
                </Row>
              </tbody>
            </table>
          </div>

          <div className="t-faint pt-1 text-[11px] tracking-[0.18em]">CURL</div>
          <Code
            lang="bash"
            code={`curl -X POST ${base}/api/upload \\
  -H "x-api-key: 你的KEY" \\
  -F "file=@./photo.jpg;type=image/jpeg"`}
          />

          <div className="t-faint pt-1 text-[11px] tracking-[0.18em]">NODE / 浏览器</div>
          <Code
            lang="javascript"
            code={`const fd = new FormData();
fd.append('file', file);            // File 或 Blob

const res = await fetch('${base}/api/upload', {
  method: 'POST',
  headers: { 'x-api-key': '你的KEY' },   // 没配 KEY 就删掉这行
  body: fd,
});
const data = await res.json();
console.log(data.url, data.url_preview);`}
          />

          <div className="t-faint pt-1 text-[11px] tracking-[0.18em]">PYTHON</div>
          <Code
            lang="python"
            code={`import requests

with open("photo.jpg", "rb") as f:
    r = requests.post(
        "${base}/api/upload",
        headers={"x-api-key": "你的KEY"},
        files={"file": ("photo.jpg", f, "image/jpeg")},
        timeout=60,
    )
print(r.json()["url"])`}
          />

          <div className="t-faint pt-1 text-[11px] tracking-[0.18em]">POWERSHELL</div>
          <Code
            lang="powershell"
            code={`curl.exe -X POST ${base}/api/upload \`
  -H "x-api-key: 你的KEY" \`
  -F "file=@C:\\path\\photo.jpg;type=image/jpeg"`}
          />

          <div className="t-faint pt-1 text-[11px] tracking-[0.18em]">成功返回</div>
          <Code
            lang="json"
            code={`{
  "url":         "${base}/api/cfile/2026/12/23/00001.jpeg",
  "url_preview": "${base}/api/thumb/2026/12/23/00001.jpeg",
  "url_fileid":  "${base}/api/cfile/<file_id>",
  "path": "2026/12/23/00001.jpeg",
  "code": "2026/12/23/00001",
  "ext": "jpeg",
  "status": 200,
  "name": "上传后的文件名",
  "rating_index": 1,
  "moderation": { "score": 0.02, "threshold": 0.6 },
  "mod_skipped": null,
  "nowTime": "2026年12月23日 13:27:13"
}`}
          />

          <div className="t-faint pt-1 text-[11px] tracking-[0.18em]">被严格模式拒收（403）</div>
          <Code
            lang="json"
            code={`{
  "code": 403,
  "success": false,
  "message": "图片被判定为敏感内容，已拒绝上传",
  "rating_index": 3
}`}
          />

          <div className="overflow-x-auto">
            <table className="w-full border-collapse">
              <thead>
                <tr style={{ borderBottom: "1px solid var(--line)" }}>
                  <Th>字段</Th>
                  <Th>含义</Th>
                </tr>
              </thead>
              <tbody>
                <Row><Td mono>url</Td><Td>原图直链（按天分级路径，推荐对外使用）</Td></Row>
                <Row><Td mono>url_preview</Td><Td>预览图直链，约 320px 宽；视频无缩略图时为空</Td></Row>
                <Row><Td mono>url_fileid</Td><Td>老格式的 file_id 直链，永久有效，兼容历史链接</Td></Row>
                <Row><Td mono>path / code</Td><Td>分级路径与不含扩展名的路径前缀</Td></Row>
                <Row><Td mono>ext</Td><Td>扩展名（sendPhoto 会被 Telegram 转成 jpeg）</Td></Row>
                <Row><Td mono>rating_index</Td><Td>鉴黄结果：1 正常、3 命中（不上墙 / 严格模式直接拒收）、0 未检测</Td></Row>
                <Row><Td mono>moderation</Td><Td>鉴黄明细：命中分数 score 与阈值 threshold</Td></Row>
                <Row><Td mono>mod_skipped</Td><Td>未检测原因：<code className="font-mono">图片超过 12 MB，未做鉴黄</code>、<code className="font-mono">视频不做鉴黄</code>，正常检测时为 null</Td></Row>
                <Row><Td mono>dedup / msg</Td><Td>同一份内容再次上传时不新增记录，直接返回已有链接：<code className="font-mono">dedup: true</code>、<code className="font-mono">msg: 「3」</code>（首次上传为「2」）</Td></Row>
              </tbody>
            </table>
          </div>
        </Section>

        <Section id="links" kicker="02 / URL SCHEME" title="取图链接">
          <div className="overflow-x-auto">
            <table className="w-full border-collapse">
              <thead>
                <tr style={{ borderBottom: "1px solid var(--line)" }}>
                  <Th>用途</Th>
                  <Th>形态</Th>
                  <Th>说明</Th>
                </tr>
              </thead>
              <tbody>
                <Row>
                  <Td>原图</Td>
                  <Td mono>/api/cfile/YYYY/MM/DD/00001.jpeg</Td>
                  <Td>推荐；无扩展名也可用（<code className="font-mono">.../00001</code>）</Td>
                </Row>
                <Row>
                  <Td>预览图</Td>
                  <Td mono>/api/thumb/YYYY/MM/DD/00001.jpeg</Td>
                  <Td>小尺寸，适合列表 / 缩略图 / 移动端</Td>
                </Row>
                <Row>
                  <Td>老格式</Td>
                  <Td mono>/api/cfile/&lt;file_id&gt;[.ext]</Td>
                  <Td>历史链接永久可用，不需要迁移</Td>
                </Row>
                <Row>
                  <Td>强制回源</Td>
                  <Td mono>任意直链后加 ?raw=1</Td>
                  <Td>跳过边缘缓存，排查「图不对 / 像旧图」时用</Td>
                </Row>
              </tbody>
            </table>
          </div>
          <ul className="t-sub space-y-1.5 text-[12.5px] leading-relaxed">
            <li>· 流水号只增不减，删掉记录后重新上传不会复用旧号，同一条链接不会先后指向两张图。</li>
            <li>· 图片/视频响应带 <code className="font-mono">Cache-Control: max-age=3600</code>，边缘缓存按 file_id 命中，内容是天然不可变的。</li>
            <li>· 记录被删除后直链立即 404；被判为色情（rating=3）的图在站外访问会 302 到拦截图。</li>
          </ul>
        </Section>

        <Section id="public" kicker="03 / READ" title="公开查询接口">
          <div className="space-y-3">
            <div>
              <div className="flex flex-wrap items-center gap-2">
                <span className="badge">GET</span>
                <code className="t-accent font-mono text-xs">/api/total</code>
              </div>
              <div className="t-faint mt-1 text-[11px]">已托管文件总数</div>
              <Code lang="json" code={`{ "code": 200, "success": true, "total": 12 }`} />
            </div>

            <div>
              <div className="flex flex-wrap items-center gap-2">
                <span className="badge">GET</span>
                <code className="t-accent font-mono text-xs">/api/recent?limit=20</code>
              </div>
              <div className="t-faint mt-1 text-[11px]">展示墙数据，已过滤命中色情的记录；limit 取 1~50</div>
              <Code
                lang="json"
                code={`{
  "success": true,
  "total": 1,
  "items": [{
    "id": 1,
    "url":         ".../api/cfile/2026/12/23/00001.jpeg",
    "url_preview": ".../api/thumb/2026/12/23/00001.jpeg",
    "url_fileid":  ".../api/cfile/<file_id>",
    "path": "2026/12/23/00001.jpeg",
    "ext": "jpeg",
    "total": 5,
    "time": "2026年12月23日 13:27:13"
  }]
}`}
              />
            </div>

            <div>
              <div className="flex flex-wrap items-center gap-2">
                <span className="badge">GET</span>
                <code className="t-accent font-mono text-xs">/api/config</code>
              </div>
              <div className="t-faint mt-1 text-[11px]">站点名称、副标题、Logo、底部提示等公开配置</div>
            </div>
          </div>
        </Section>

        <Section id="admin" kicker="04 / ADMIN" title="后台接口（需登录）">
          <p className="t-sub text-[12.5px] leading-relaxed">
            以下接口要求请求携带控制台登录后的会话 Cookie，未登录返回 <code className="font-mono">401</code>。
          </p>
          <div className="overflow-x-auto">
            <table className="w-full border-collapse">
              <thead>
                <tr style={{ borderBottom: "1px solid var(--line)" }}>
                  <Th>方法</Th>
                  <Th>路径</Th>
                  <Th>说明</Th>
                </tr>
              </thead>
              <tbody>
                <Row><Td mono>POST</Td><Td mono>/api/admin/list</Td><Td>列表，body <code className="font-mono">{`{ page, query, limit }`}</code>，limit ∈ 10/20/50/100</Td></Row>
                <Row><Td mono>POST</Td><Td mono>/api/admin/batch-delete</Td><Td>批量删除，body <code className="font-mono">{`{ ids: [1,2] }`}</code></Td></Row>
                <Row><Td mono>DELETE</Td><Td mono>/api/admin/delete</Td><Td>单条删除，body <code className="font-mono">{`{ id }`}</code> 或 <code className="font-mono">{`{ name | url | code }`}</code>；按 url/code 会删掉同 file_id 的所有记录</Td></Row>
                <Row><Td mono>PUT</Td><Td mono>/api/admin/block</Td><Td>设置屏蔽状态，body <code className="font-mono">{`{ name, rating }`}</code></Td></Row>
                <Row><Td mono>POST</Td><Td mono>/api/admin/log</Td><Td>访问日志，body <code className="font-mono">{`{ page, query }`}</code></Td></Row>
                <Row><Td mono>GET / PUT</Td><Td mono>/api/admin/config</Td><Td>读取 / 保存站点设置（站点名、Logo、底部提示、鉴黄）</Td></Row>
                <Row><Td mono>POST</Td><Td mono>/api/admin/purge</Td><Td>清空数据，body <code className="font-mono">{`{ target, confirm: "PURGE" }`}</code>；target 取 <code className="font-mono">imginfo</code> / <code className="font-mono">tgimglog</code> / <code className="font-mono">admin_ops</code> / <code className="font-mono">code_seq</code> / <code className="font-mono">rate_hit</code>，<code className="font-mono">all</code>=索引+日志，<code className="font-mono">full</code>=完全初始化（保留站点设置）</Td></Row>
                <Row><Td mono>POST</Td><Td mono>/api/admin/seq</Td><Td>设定某天流水号，body <code className="font-mono">{`{ prefix: "2026/12/23", last: 100 }`}</code></Td></Row>
                <Row><Td mono>POST</Td><Td mono>/api/admin/mod-test</Td><Td>自测鉴黄连通性，返回 <code className="font-mono">{`{ ok, rating, reason }`}</code></Td></Row>
              </tbody>
            </table>
          </div>
        </Section>

        <Section id="errors" kicker="05 / ERROR" title="错误码">
          <div className="overflow-x-auto">
            <table className="w-full border-collapse">
              <thead>
                <tr style={{ borderBottom: "1px solid var(--line)" }}>
                  <Th>状态码</Th>
                  <Th>含义</Th>
                  <Th>常见原因</Th>
                </tr>
              </thead>
              <tbody>
                <Row><Td mono>200</Td><Td>成功</Td><Td>上传成功看 <code className="font-mono">url</code> 字段</Td></Row>
                <Row><Td mono>400</Td><Td>请求无效</Td><Td>缺 <code className="font-mono">file</code> 字段、不是图片/视频、超过 20 MB</Td></Row>
                <Row><Td mono>401</Td><Td>未授权</Td><Td>配了 UPLOAD_API_KEY 但没带或带错；后台接口未登录</Td></Row>
                <Row><Td mono>403</Td><Td>内容被拒收</Td><Td>后台开了「严格模式」，图片被鉴黄判定为敏感</Td></Row>
                <Row><Td mono>404</Td><Td>不存在</Td><Td>记录已删除，或路径/流水号写错</Td></Row>
                <Row><Td mono>429</Td><Td>太频繁</Td><Td>同一 IP 超过每分钟/每小时上传上限，响应头带 <code className="font-mono">Retry-After</code></Td></Row>
                <Row><Td mono>500</Td><Td>服务端错误</Td><Td>Telegram 侧失败、Bot Token 未配置等</Td></Row>
              </tbody>
            </table>
          </div>
          <Code
            lang="json"
            code={`{ "status": 400, "success": false, "message": "only image or video allowed, got application/zip" }`}
          />
        </Section>

        <Section id="notes" kicker="06 / LIMITS" title="限制与注意事项">
          <ul className="t-sub space-y-2 text-[12.5px] leading-relaxed">
            <li>· <b>单文件 20 MB 上限</b>：这是 Telegram <code className="font-mono">getFile</code> 的下载上限，超过就取不回来，接口会直接 400。</li>
            <li>· <b>只收图片和视频</b>：exe、压缩包等会被拒绝，避免频道被当文件中转站。</li>
            <li>· <b>存储即频道消息</b>：图片存在 Telegram 频道里，频道消息一旦删除，对应 file_id 全部失效，链接永久无法恢复。</li>
            <li>· <b>Bot Token 不可更换</b>：file_id 是 bot 作用域的，换 token 等于所有历史链接失效。</li>
            <li>· <b>同一份内容重复上传</b>：按内容 SHA-256 预判，直接返回首次上传的链接（<code className="font-mono">dedup: true</code>、<code className="font-mono">msg: 「3」</code>），不会在频道里再多存一份，也不占用新流水号。</li>
            <li>· <b>上传限频</b>：按 IP 计数，默认每分钟 30 次、每小时 600 次（后台可改，0 = 关闭），超限返回 429 并带 <code className="font-mono">Retry-After</code>。</li>
            <li>· <b>鉴黄</b>：上传时就判定，命中标记 rating=3，展示墙隐藏、站外直链跳拦截图；后台勾了「严格模式」则直接 403 拒收、不返回链接。识别只做图片、且图片需 ≤ 12 MB，视频和更大的图会跳过并在 <code className="font-mono">mod_skipped</code> 里说明；额度用尽按「未检测」处理。</li>
            <li>· <b>删除即失效</b>：后台删掉记录后直链立刻 404，浏览器已缓存的副本最多 1 小时后消失。</li>
          </ul>
        </Section>

        <div className="t-faint mt-8 text-center text-[11px] tracking-[0.2em]">
          需要新的接口或字段，可以在控制台里反馈
        </div>
      </main>
      <ToastContainer position="top-center" autoClose={1600} hideProgressBar />
      <Footer />
    </>
  );
}
