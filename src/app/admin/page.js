'use client'
import { signOut } from "next-auth/react"
import Table from "@/components/Table"
import ThemeToggle from "@/components/ThemeToggle"
import { useState, useEffect, useCallback, useRef } from 'react';
import { ToastContainer, toast } from "react-toastify";
import Link from 'next/link'

export default function Admin() {
  const [listData, setListData] = useState([])
  const [currentPage, setCurrentPage] = useState(1);
  const [totalPages, setTotalPages] = useState(0);
  const [totalRows, setTotalRows] = useState(0);
  const [inputPage, setInputPage] = useState(1);
  const [view, setView] = useState('list');
  const [searchQuery, setSearchQuery] = useState('');
  const [pageSize, setPageSize] = useState(20);
  const [loading, setLoading] = useState(false);
  const [showSettings, setShowSettings] = useState(false);
  const [savingSettings, setSavingSettings] = useState(false);
  const [uploadingLogo, setUploadingLogo] = useState(false);
  const [cfg, setCfg] = useState({
    site_name: '',
    site_tagline: '',
    logo_url: '',
    footer_notice: '',
    mod_provider: 'off',
    mod_api_user: '',
    mod_api_secret: '',
    mod_key: '',
    mod_threshold: '0.6',
    mod_strict: '0',
    wall_limit: '20',
    rate_per_min: '30',
    rate_per_hour: '600',
  });
  const [testingMod, setTestingMod] = useState(false);
  const [modResult, setModResult] = useState(null);
  const [tgMenu, setTgMenu] = useState({ text: '打开图床', url: '' });
  const [tgMenuBusy, setTgMenuBusy] = useState(false);
  const [tgCurrent, setTgCurrent] = useState(null);

  const loadTgMenu = async () => {
    try {
      const res = await fetch('/api/admin/tg', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ action: 'inspect' }) });
      const data = await res.json();
      if (data?.success && data.menu_button) {
        setTgCurrent(data.menu_button);
        if (data.menu_button.type === 'web_app' && data.menu_button.web_app?.url) {
          setTgMenu({ text: data.menu_button.text || '打开图床', url: data.menu_button.web_app.url });
        }
      }
    } catch (_) {}
  };

  const saveTgMenu = async (reset = false) => {
    setTgMenuBusy(true);
    try {
      const res = await fetch('/api/admin/tg', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(reset ? { action: 'setMenuButton', url: '' } : { action: 'setMenuButton', url: tgMenu.url, text: tgMenu.text }),
      });
      const data = await res.json();
      if (data?.success) {
        toast.success(reset ? '已恢复 Telegram 默认菜单按钮' : 'Telegram 菜单按钮已更新');
        loadTgMenu();
      } else {
        toast.error(data?.message || '设置失败');
      }
    } catch (error) {
      toast.error(error.message);
    } finally {
      setTgMenuBusy(false);
    }
  };

  const reqSeq = useRef(0)
  const getListdata = useCallback(async (page, size = pageSize, query = searchQuery, v = view) => {
    const seq = ++reqSeq.current
    setLoading(true)
    try {
      const res = await fetch(`/api/admin/${v}`, {
        method: "POST",
        headers: {
          'Content-Type': 'application/json',
          "User-Agent": "Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/110.0.0.0 Safari/537.36",
        },
        body: JSON.stringify({
          page: (page - 1),
          limit: size,
          query: query,
        })
      })
      const res_data = await res.json()
      if (seq !== reqSeq.current) return
      if (!res_data?.success) {
        toast.error(res_data.message)
      } else {
        setListData(res_data.data || [])
        setTotalRows(res_data.total || 0)
        setTotalPages(Math.max(1, Math.ceil((res_data.total || 0) / size)))
      }
    } catch (error) {
      if (seq === reqSeq.current) toast.error(error.message)
    } finally {
      if (seq === reqSeq.current) setLoading(false)
    }
  }, [pageSize, searchQuery, view])

  useEffect(() => {
    getListdata(currentPage)
    // getListdata 由 pageSize/searchQuery/view 变化驱动，加入依赖会造成重复请求
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [currentPage, view, pageSize]);

  useEffect(() => {
    if (showSettings) loadTgMenu();
  }, [showSettings]);

  const handleNextPage = () => {
    const nextPage = currentPage + 1;
    if (nextPage > totalPages) {
      toast.error('当前已为最后一页！')
      return
    }
    setCurrentPage(nextPage);
    setInputPage(nextPage)
  };

  const handlePrevPage = () => {
    const prevPage = currentPage - 1;
    if (prevPage >= 1) {
      setCurrentPage(prevPage);
      setInputPage(prevPage)
    }
  };

  const handleJumpPage = () => {
    const page = parseInt(inputPage, 10);
    if (!isNaN(page) && page >= 1 && page <= totalPages) {
      setCurrentPage(page);
    } else {
      toast.error('请输入有效的页码！');
    }
  };

  const switchView = (next) => {
    if (next === view) return;
    setView(next);
    setCurrentPage(1);
    setInputPage(1);
    setListData([]);
  };

  const handleSearch = (event) => {
    event.preventDefault();
    setCurrentPage(1);
    setInputPage(1);
    getListdata(1, pageSize, searchQuery, view);
  };

  const handleSizeChange = (e) => {
    const size = Number(e.target.value);
    setPageSize(size);
    setCurrentPage(1);
    setInputPage(1);
  };

  const refresh = () => getListdata(currentPage);

  const loadConfig = async () => {
    try {
      const res = await fetch('/api/admin/config', { method: 'GET', cache: 'no-store' });
      const data = await res.json();
      if (data?.success && data.config) {
        const merged = { ...data.config };
        // 老配置把 secret 存在 mod_key 里（没有冒号），迁移到拆分字段方便补 api_user
        if (!merged.mod_api_secret && merged.mod_key && !String(merged.mod_key).includes(':')) {
          merged.mod_api_secret = merged.mod_key;
        }
        setCfg((prev) => ({ ...prev, ...merged }));
      } else toast.error(data?.message || '读取站点设置失败');
    } catch (error) {
      toast.error(error.message);
    }
  };

  const testModeration = async () => {
    setTestingMod(true);
    setModResult(null);
    try {
      const res = await fetch('/api/admin/mod-test', { method: 'POST' });
      const data = await res.json();
      setModResult(data);
      if (data?.ok) toast.success(`鉴黄连通，判定 ${data.rating}（未命中）`);
      else toast.error(data?.reason || '鉴黄不可用');
    } catch (error) {
      toast.error(error.message);
    } finally {
      setTestingMod(false);
    }
  };

  const toggleSettings = () => {
    const next = !showSettings;
    setShowSettings(next);
    if (next) {
      loadConfig();
      // 地址留空时用当前访问的站点域名预填，不写死任何固定域名
      setTgMenu((prev) => (prev.url ? prev : { ...prev, url: typeof window !== 'undefined' ? window.location.origin : '' }));
    }
  };

  const saveConfig = async () => {
    setSavingSettings(true);
    try {
      const res = await fetch('/api/admin/config', {
        method: 'PUT',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          site_name: cfg.site_name,
          site_tagline: cfg.site_tagline,
          logo_url: cfg.logo_url,
          footer_notice: cfg.footer_notice,
          mod_provider: cfg.mod_provider,
          mod_api_user: cfg.mod_api_user,
          mod_api_secret: cfg.mod_api_secret,
          mod_key: cfg.mod_key,
          mod_threshold: cfg.mod_threshold,
          // 严格模式必须一起提交：后端 writeConfig 只写传入的 key，
          // 漏掉这个字段会导致勾选"严格模式"保存后永远回到未勾选
          mod_strict: cfg.mod_strict,
          wall_limit: cfg.wall_limit,
          rate_per_min: cfg.rate_per_min,
          rate_per_hour: cfg.rate_per_hour,
        }),
      });
      const data = await res.json();
      if (data?.success) {
        if (data.config) setCfg(data.config);
        toast.success('站点设置已保存，前台刷新后生效');
      } else {
        toast.error(data?.message || '保存失败');
      }
    } catch (error) {
      toast.error(error.message);
    } finally {
      setSavingSettings(false);
    }
  };

  // 直接把图片传到 TG 频道，回填为 Logo 地址，省得另找图床
  const handleLogoUpload = async (event) => {
    const file = event.target.files?.[0];
    event.target.value = '';
    if (!file) return;
    setUploadingLogo(true);
    try {
      const formData = new FormData();
      formData.append('file', file);
      const res = await fetch('/api/enableauthapi/tgchannel', { method: 'POST', body: formData });
      const data = await res.json();
      if (res.ok && data?.url) {
        setCfg((prev) => ({ ...prev, logo_url: data.url }));
        toast.success('Logo 已上传，记得点保存');
      } else {
        toast.error(data?.message || 'Logo 上传失败');
      }
    } catch (error) {
      toast.error(error.message);
    } finally {
      setUploadingLogo(false);
    }
  };

  return (
    <div className="relative min-h-screen w-full">
      <header className="fixed inset-x-0 top-0 z-50 backdrop-blur-xl" style={{ background: 'var(--nav)', borderBottom: '1px solid var(--line-soft)' }}>
        <div className="mx-auto flex h-14 max-w-[1400px] items-center gap-3 px-4">
          <div className="flex items-center gap-2.5">
            <svg viewBox="0 0 32 32" className="h-7 w-7 t-accent" fill="none">
              <path d="M16 2.5 27.7 9.2v13.6L16 29.5 4.3 22.8V9.2L16 2.5Z" stroke="currentColor" strokeWidth="1.2" opacity="0.85" />
              <path d="M10.5 20.5 16 9.5l5.5 11h-3.2L16 15.4l-2.3 5.1h-3.2Z" fill="currentColor" opacity="0.9" />
            </svg>
            <div className="leading-none">
              <div className="t-main text-[13px] font-semibold tracking-[0.14em]">CONTROL<span className="t-accent">/</span>CONSOLE</div>
              <div className="t-faint mt-1 text-[9px] tracking-[0.26em]">MEDIA NODE</div>
            </div>
          </div>

          <div className="ml-3 flex items-center gap-1 rounded-lg p-0.5" style={{ border: '1px solid var(--line-soft)' }}>
            {[['list', '数据列表'], ['log', '访问日志'], ['ops', '操作记录']].map(([key, label]) => (
              <button
                key={key}
                onClick={() => switchView(key)}
                className={`h-7 rounded-md px-2.5 text-[11px] transition ${view === key ? 'btn btn-primary h-7' : 't-muted hover:opacity-80'}`}
              >
                {label}
              </button>
            ))}
          </div>

          <button onClick={toggleSettings} className={`btn ml-1 h-8 text-[11px] ${showSettings ? 'btn-primary' : 'btn-ghost'}`}>
            站点设置
          </button>

          <form onSubmit={handleSearch} className="ml-auto hidden items-center gap-2 md:flex">
            <input
              type="text"
              value={searchQuery}
              onChange={(e) => setSearchQuery(e.target.value)}
              className="field w-52"
              placeholder="搜索直链关键词…"
            />
            <button type="submit" className="btn btn-ghost h-8 text-[11px]">搜索</button>
          </form>

          <ThemeToggle className="ml-auto md:ml-0" />
          <Link href="/api-docs" className="btn btn-ghost h-8 text-[11px]">接口文档</Link>
          <Link href="/" className="btn btn-ghost h-8 text-[11px]">前台</Link>
          <button onClick={() => signOut({ callbackUrl: "/" })} className="btn btn-ghost h-8 text-[11px]">登出</button>
        </div>
      </header>

      <main className="mx-auto w-full max-w-[1400px] px-4 pb-24 pt-20">
        <div className="mb-4 flex flex-wrap items-end gap-3">
          <div>
            <div className="t-faint text-[11px] tracking-[0.28em]">{view === 'list' ? 'STORAGE INDEX' : view === 'log' ? 'ACCESS LOG' : 'OPERATION LOG'}</div>
            <h1 className="t-main mt-1 text-xl font-semibold">
              {view === 'list' ? '全部上传内容' : view === 'log' ? '访问日志' : '操作记录'}
            </h1>
          </div>

          <div className="ml-auto flex flex-wrap items-center gap-3">
            <div className="panel-soft t-muted px-3 py-2 font-mono text-[11px]">
              共 <span className="t-accent">{totalRows}</span> 条
            </div>
            <div className="t-muted flex items-center gap-2 text-[11px]">
              每页
              <select value={pageSize} onChange={handleSizeChange} className="field h-8 py-0 pr-6">
                {[10, 20, 50, 100].map((s) => (
                  <option key={s} value={s}>{s}</option>
                ))}
              </select>
            </div>
            <button onClick={refresh} className="btn btn-ghost h-8 text-[11px]" disabled={loading}>
              {loading ? '刷新中…' : '刷新'}
            </button>
          </div>
        </div>

        {showSettings && (
          <section className="panel mb-5 p-4">
            <div className="mb-3 flex flex-wrap items-center gap-2">
              <div className="t-faint text-[11px] tracking-[0.26em]">SITE SETTINGS</div>
              <div className="t-faint ml-auto text-[11px]">改完点保存，前台刷新即生效</div>
            </div>

            <div className="grid grid-cols-1 gap-4 md:grid-cols-2">
              <div>
                <label className="t-faint mb-1 block text-[11px] tracking-[0.18em]">站点名称</label>
                <input
                  className="field w-full"
                  value={cfg.site_name}
                  onChange={(e) => setCfg({ ...cfg, site_name: e.target.value })}
                  placeholder="IMAGE NODE"
                />
              </div>
              <div>
                <label className="t-faint mb-1 block text-[11px] tracking-[0.18em]">副标题</label>
                <input
                  className="field w-full"
                  value={cfg.site_tagline}
                  onChange={(e) => setCfg({ ...cfg, site_tagline: e.target.value })}
                  placeholder="STORAGE NODE（留空则不显示）"
                />
              </div>

              <div className="md:col-span-2">
                <label className="t-faint mb-1 block text-[11px] tracking-[0.18em]">Logo 地址</label>
                <div className="flex flex-wrap items-center gap-2">
                  <div
                    className="flex h-12 w-12 shrink-0 items-center justify-center overflow-hidden rounded-lg"
                    style={{ border: '1px solid var(--line)', background: 'var(--panel-soft)' }}
                  >
                    {cfg.logo_url ? (
                      // eslint-disable-next-line @next/next/no-img-element
                      <img src={cfg.logo_url} alt="logo" className="h-full w-full object-contain" />
                    ) : (
                      <span className="t-faint text-[10px]">无</span>
                    )}
                  </div>
                  <input
                    className="field min-w-[240px] flex-1"
                    value={cfg.logo_url}
                    onChange={(e) => setCfg({ ...cfg, logo_url: e.target.value })}
                    placeholder="https://…/logo.png，或右侧上传后自动填入"
                  />
                  <label className="btn btn-ghost h-9 text-[11px]">
                    {uploadingLogo ? '上传中…' : '上传 Logo'}
                    <input type="file" accept="image/*" className="hidden" onChange={handleLogoUpload} disabled={uploadingLogo} />
                  </label>
                  {cfg.logo_url ? (
                    <button className="btn btn-ghost h-9 text-[11px]" onClick={() => setCfg({ ...cfg, logo_url: '' })}>
                      清空
                    </button>
                  ) : null}
                </div>
              </div>

              <div className="md:col-span-2">
                <label className="t-faint mb-1 block text-[11px] tracking-[0.18em]">底部提示 / 警告字样</label>
                <textarea
                  className="field w-full"
                  rows={3}
                  value={cfg.footer_notice}
                  onChange={(e) => setCfg({ ...cfg, footer_notice: e.target.value })}
                  placeholder="请勿上传违反所在地法律法规的内容，违者后果自负"
                />
              </div>

              <div className="md:col-span-2 mt-1 border-t pt-4" style={{ borderColor: 'var(--line-soft)' }}>
                <div className="t-faint mb-2 text-[11px] tracking-[0.26em]">MODERATION / 鉴黄</div>
                <div className="grid grid-cols-1 gap-4 md:grid-cols-3">
                  <div>
                    <label className="t-faint mb-1 block text-[11px] tracking-[0.18em]">服务</label>
                    <select
                      className="field w-full"
                      value={cfg.mod_provider || 'off'}
                      onChange={(e) => setCfg({ ...cfg, mod_provider: e.target.value })}
                    >
                      <option value="off">关闭</option>
                      <option value="sightengine">Sightengine（免费 2000 次/月）</option>
                    </select>
                  </div>
                  <div className="md:col-span-2">
                    <label className="t-faint mb-1 block text-[11px] tracking-[0.18em]">API user（数字）</label>
                    <input
                      className="field w-full"
                      value={cfg.mod_api_user}
                      onChange={(e) => setCfg({ ...cfg, mod_api_user: e.target.value })}
                      placeholder="如 1234567890"
                    />
                  </div>
                  <div className="md:col-span-2">
                    <label className="t-faint mb-1 block text-[11px] tracking-[0.18em]">API secret（32 位）</label>
                    <input
                      className="field w-full"
                      value={cfg.mod_api_secret}
                      onChange={(e) => setCfg({ ...cfg, mod_api_secret: e.target.value })}
                      placeholder="Sightengine 控制台里的 API secret"
                    />
                  </div>
                  <div>
                    <label className="t-faint mb-1 block text-[11px] tracking-[0.18em]">命中阈值</label>
                    <input
                      className="field w-full"
                      value={cfg.mod_threshold}
                      onChange={(e) => setCfg({ ...cfg, mod_threshold: e.target.value })}
                      placeholder="0.6"
                    />
                  </div>
                  <div>
                    <label className="t-faint mb-1 block text-[11px] tracking-[0.18em]">展示墙数量</label>
                    <input
                      className="field w-full"
                      value={cfg.wall_limit}
                      onChange={(e) => setCfg({ ...cfg, wall_limit: e.target.value })}
                      placeholder="20"
                    />
                  </div>
                  <div>
                    <label className="t-faint mb-1 block text-[11px] tracking-[0.18em]">每分钟上限 / IP（0=不限）</label>
                    <input
                      className="field w-full"
                      value={cfg.rate_per_min}
                      onChange={(e) => setCfg({ ...cfg, rate_per_min: e.target.value })}
                      placeholder="30"
                    />
                  </div>
                  <div>
                    <label className="t-faint mb-1 block text-[11px] tracking-[0.18em]">每小时上限 / IP（0=不限）</label>
                    <input
                      className="field w-full"
                      value={cfg.rate_per_hour}
                      onChange={(e) => setCfg({ ...cfg, rate_per_hour: e.target.value })}
                      placeholder="600"
                    />
                  </div>
                  <div className="self-end">
                    <button className="btn btn-ghost h-9 text-[11px]" onClick={testModeration} disabled={testingMod}>
                      {testingMod ? '测试中…' : '测试鉴黄'}
                    </button>
                  </div>
                  <div className="self-end md:col-span-3">
                    <label className="t-faint mb-1 flex items-center gap-2 text-[11px] tracking-[0.18em]">
                      <input
                        type="checkbox"
                        className="h-3.5 w-3.5 accent-cyan-600"
                        checked={String(cfg.mod_strict) === '1'}
                        onChange={(e) => setCfg({ ...cfg, mod_strict: e.target.checked ? '1' : '0' })}
                      />
                      严格模式：命中鉴定直接拒收（返回 403，不给链接）
                    </label>
                    <div className="t-faint text-[11px] leading-relaxed">
                      不勾选：图片保存但不上墙、直链返回拦截图，可在列表里点「上墙」恢复。勾选：命中即拒绝，调用方拿不到任何链接（原图仍在 Telegram 频道，可用 file_id 找回）。
                    </div>
                  </div>
                  <div className="t-faint md:col-span-3 text-[11px] leading-relaxed">
                    命中色情的图片会标记为 3，展示墙自动隐藏并拦截访问。免费注册{' '}
                    <a className="t-accent underline" href="https://sightengine.com" target="_blank" rel="noreferrer">sightengine.com</a>{' '}
                    拿 API user + API secret，2000 次/月、500 次/天；额度用完自动停止检测（不影响上传）。
                    {modResult ? (
                      <span className={modResult.ok ? 't-accent' : 'text-rose-500'}>
                        {' '}最近一次测试：{modResult.ok ? `连通，rating=${modResult.rating}，${modResult.elapsed_ms}ms` : `失败 — ${modResult.reason}`}
                      </span>
                    ) : null}
                  </div>
                </div>
              </div>
            </div>

            <div className="mt-5 border-t pt-4" style={{ borderColor: 'var(--line-soft)' }}>
              <div className="t-faint mb-2 text-[11px] tracking-[0.26em]">TELEGRAM 菜单</div>
              <div className="grid grid-cols-1 gap-3 md:grid-cols-3">
                <div>
                  <label className="t-faint mb-1 block text-[11px] tracking-[0.18em]">按钮文字</label>
                  <input className="field w-full" value={tgMenu.text} onChange={(e) => setTgMenu({ ...tgMenu, text: e.target.value })} placeholder="打开图床" />
                </div>
                <div className="md:col-span-2">
                  <label className="t-faint mb-1 block text-[11px] tracking-[0.18em]">打开的网址（需 HTTPS）</label>
                  <input className="field w-full" value={tgMenu.url} onChange={(e) => setTgMenu({ ...tgMenu, url: e.target.value })} placeholder="https://你的域名" />
                </div>
              </div>
              <div className="mt-3 flex flex-wrap items-center gap-2">
                <button className="btn btn-primary h-8 text-[11px]" onClick={() => saveTgMenu(false)} disabled={tgMenuBusy}>
                  {tgMenuBusy ? '设置中…' : '设置菜单按钮'}
                </button>
                <button className="btn btn-ghost h-8 text-[11px]" onClick={() => saveTgMenu(true)} disabled={tgMenuBusy}>
                  恢复默认
                </button>
                <span className="t-faint text-[11px]">
                  当前：{tgCurrent ? (tgCurrent.type === 'web_app' ? `Web App「${tgCurrent.text}」` : `默认（${tgCurrent.type}）`) : '读取中…'}
                </span>
              </div>
              <div className="t-faint mt-2 text-[11px] leading-relaxed">
                只作用于图床所在的这个 Telegram 会话：改完后打开该会话，输入框左侧的按钮会直接打开图床网页。
              </div>
            </div>

            <div className="mt-4 flex items-center gap-2">
              <button className="btn btn-primary h-9 text-[11px]" onClick={saveConfig} disabled={savingSettings}>
                {savingSettings ? '保存中…' : '保存设置'}
              </button>
              <button className="btn btn-ghost h-9 text-[11px]" onClick={loadConfig} disabled={savingSettings}>
                重新读取
              </button>
              <a href="/" target="_blank" rel="noreferrer" className="btn btn-ghost h-9 text-[11px]">
                打开前台看看
              </a>
            </div>
          </section>
        )}

        {view === 'ops' ? (
          <section className="panel overflow-hidden">
            <div className="max-h-[calc(100vh-260px)] overflow-auto">
              <table className="min-w-full border-collapse">
                <thead>
                  <tr className="tbl-head sticky top-0 z-20">
                    <th className="px-3 py-2.5 text-left text-[11px] font-medium uppercase tracking-[0.14em] t-faint">时间</th>
                    <th className="px-3 py-2.5 text-left text-[11px] font-medium uppercase tracking-[0.14em] t-faint">操作</th>
                    <th className="px-3 py-2.5 text-left text-[11px] font-medium uppercase tracking-[0.14em] t-faint">对象</th>
                    <th className="px-3 py-2.5 text-left text-[11px] font-medium uppercase tracking-[0.14em] t-faint">说明</th>
                    <th className="hidden px-3 py-2.5 text-left text-[11px] font-medium uppercase tracking-[0.14em] t-faint lg:table-cell">IP</th>
                  </tr>
                </thead>
                <tbody>
                  {listData.map((item) => (
                    <tr key={item.id} className="tbl-row transition-colors">
                      <td className="t-faint whitespace-nowrap px-3 py-2.5 text-xs">{item.time}</td>
                      <td className="px-3 py-2.5 text-xs">
                        <span className={`rounded-md px-2 py-0.5 text-[11px] ${item.action === 'delete' ? 'bg-rose-500/10 text-rose-600' : item.action === 'block' ? 'bg-amber-500/10 text-amber-600' : 'bg-cyan-500/10 t-accent'}`}>
                          {item.action === 'delete' ? '删除' : item.action === 'block' ? '屏蔽' : item.action === 'unblock' ? '恢复' : item.action}
                        </span>
                      </td>
                      <td className="t-accent max-w-[280px] truncate px-3 py-2.5 font-mono text-[11px]" title={item.target}>{item.target}</td>
                      <td className="t-sub px-3 py-2.5 text-xs">{item.detail}</td>
                      <td className="t-faint hidden max-w-[140px] truncate px-3 py-2.5 font-mono text-[11px] lg:table-cell">{item.ip}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
              {listData.length === 0 && (
                <div className="t-faint py-16 text-center text-xs tracking-[0.2em]">NO DATA</div>
              )}
            </div>
          </section>
        ) : (
          <Table data={listData} onChanged={refresh} />
        )}

        <div className="mt-5 flex flex-wrap items-center justify-center gap-3">
          <button className="btn btn-ghost h-8 text-[11px]" onClick={handlePrevPage} disabled={currentPage === 1}>
            上一页
          </button>
          <span className="t-muted font-mono text-[11px]">
            第 <span className="t-accent">{currentPage}</span> / {totalPages || 1} 页
          </span>
          <button className="btn btn-ghost h-8 text-[11px]" onClick={handleNextPage} disabled={currentPage >= totalPages}>
            下一页
          </button>
          <div className="ml-2 flex items-center gap-2">
            <input
              type="number"
              value={inputPage}
              onChange={(e) => setInputPage(e.target.value)}
              className="field h-8 w-16 text-center"
              placeholder="页码"
            />
            <button className="btn btn-ghost h-8 text-[11px]" onClick={handleJumpPage}>跳转</button>
          </div>
        </div>
      </main>

      <ToastContainer theme="light" position="top-center" autoClose={2200} />
    </div>
  )
}
