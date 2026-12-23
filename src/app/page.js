"use client";
import { useState, useRef, useEffect, useMemo } from "react";
import { signOut } from "next-auth/react"
import Image from "next/image";
import Link from "next/link";
import { faImages, faTrashAlt, faUpload, faSearchPlus, faLink, faBolt, faCircleNotch } from '@fortawesome/free-solid-svg-icons';
import { FontAwesomeIcon } from '@fortawesome/react-fontawesome';
import { ToastContainer } from "react-toastify";
import { toast } from "react-toastify";
import Footer from '@/components/Footer'
import LoadingOverlay from "@/components/LoadingOverlay";
import ThemeToggle from "@/components/ThemeToggle";

const LoginButton = ({ onClick, href, children }) => (
  <button onClick={onClick} className="btn btn-ghost h-9 px-4 text-xs">
    {children}
  </button>
);

export default function Home() {
  const [selectedFiles, setSelectedFiles] = useState([]);

  // 预览地址只在文件列表变化时生成一次，不能写在 render 里：
  // 否则每次重渲染都会新建一批 blob URL 且永不释放，传几百张图后内存会一路涨。
  const previewUrls = useMemo(() => {
    const map = new Map();
    selectedFiles.forEach((file) => {
      if (file.type?.startsWith('image/') || file.type?.startsWith('video/')) {
        map.set(file, URL.createObjectURL(file));
      }
    });
    return map;
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [selectedFiles]);

  useEffect(() => {
    return () => {
      previewUrls.forEach((url) => URL.revokeObjectURL(url));
    };
  }, [previewUrls]);

  const [uploadedImages, setUploadedImages] = useState([]);
  const [uploadedFilesNum, setUploadedFilesNum] = useState(0);
  const [selectedImage, setSelectedImage] = useState(null);
  const [activeTab, setActiveTab] = useState('preview');
  const [uploading, setUploading] = useState(false);
  const [IP, setIP] = useState('');
  const [Total, setTotal] = useState('?');
  const [isAuthapi, setisAuthapi] = useState(false);
  const [Loginuser, setLoginuser] = useState('');
  const [boxType, setBoxtype] = useState("img");
  const [dragActive, setDragActive] = useState(false);
  const [site, setSite] = useState({
    site_name: 'IMAGE NODE',
    site_tagline: 'STORAGE NODE',
    logo_url: '',
    footer_notice: '请勿上传违反所在地法律法规的内容，违者后果自负',
  });
  const [wall, setWall] = useState([]);

  const origin = typeof window !== 'undefined' ? window.location.origin : '';
  const parentRef = useRef(null);
  // 上传并发锁：单文件上传按钮没有 disabled 保护，连点会重复提交同一张图、占多个流水号，
  // 所以用 ref 做同步判定（state 是异步的，挡不住同一 tick 内的连续点击）。
  const uploadingRef = useRef(false);

  let headers = {
    "User-Agent": "Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/110.0.0.0 Safari/537.36",
  }

  useEffect(() => {
    ip();
    getTotal();
    isAuth();
    getSiteConfig();
    getWall();
  }, []);

  const getWall = async () => {
    try {
      const res = await fetch(`/api/recent`, { method: 'GET', cache: 'no-store' });
      const data = await res.json();
      setWall(Array.isArray(data?.items) ? data.items : []);
    } catch (error) {
      console.error('读取展示墙失败:', error);
    }
  };

  const getSiteConfig = async () => {
    try {
      const res = await fetch(`/api/config`, { method: 'GET', cache: 'no-store' });
      const data = await res.json();
      if (data?.config) {
        setSite((prev) => ({ ...prev, ...data.config }));
        document.title = `${data.config.site_name || 'IMAGE NODE'} · 图床`;
      }
    } catch (error) {
      console.error('读取站点配置失败:', error);
    }
  };

  const ip = async () => {
    try {
      const res = await fetch(`/api/ip`, { method: "GET", headers: { 'Content-Type': 'application/json' } });
      const data = await res.json();
      setIP(data.ip);
    } catch (error) {
      console.error('请求出错:', error);
    }
  };

  const isAuth = async () => {
    try {
      const res = await fetch(`/api/enableauthapi/isauth`, { method: "GET", headers: { 'Content-Type': 'application/json' } });
      if (res.ok) {
        const data = await res.json();
        setisAuthapi(true)
        setLoginuser(data.role)
      } else {
        setisAuthapi(false)
      }
    } catch (error) {
      console.error('请求出错:', error);
    }
  };

  const getTotal = async () => {
    try {
      const res = await fetch(`/api/total`, { method: "GET", headers: { 'Content-Type': 'application/json' } });
      const data = await res.json();
      setTotal(data.total);
    } catch (error) {
      console.error('请求出错:', error);
    }
  }

  // 选文件 / 拖拽 / 粘贴共用的入列逻辑：同名去重、已上传过的过滤、空文件忽略
  const addFiles = (files) => {
    const incoming = Array.from(files || []).filter((file) => file && file.size > 0);
    if (incoming.length === 0) return;
    setSelectedFiles((prev) => {
      const names = new Set(prev.map((f) => `${f.name}:${f.size}`));
      const uploaded = new Set(uploadedImages.map((f) => `${f.name}:${f.size}`));
      const unique = incoming.filter((file) => {
        const key = `${file.name}:${file.size}`;
        if (names.has(key) || uploaded.has(key)) return false;
        names.add(key);
        return true;
      });
      return unique.length ? [...prev, ...unique] : prev;
    });
  };

  const handleFileChange = (event) => {
    addFiles(event.target.files);
    event.target.value = '';
  };

  const handleClear = () => {
    setSelectedFiles([]);
  };

  const getTotalSizeInMB = (files) => {
    const totalSizeInBytes = Array.from(files).reduce((acc, file) => acc + file.size, 0);
    return (totalSizeInBytes / (1024 * 1024)).toFixed(2);
  };

  const handleUpload = async (file = null) => {
    if (uploadingRef.current) return; // 已在传，忽略连点
    uploadingRef.current = true;
    setUploading(true);
    const filesToUpload = file ? [file] : selectedFiles;

    if (filesToUpload.length === 0) {
      toast.error('请选择要上传的文件');
      setUploading(false);
      uploadingRef.current = false;
      return;
    }

    const formFieldName = "file";
    let successCount = 0;
    let dedupCount = 0;

    try {
      for (const file of filesToUpload) {
        const formData = new FormData();
        formData.append(formFieldName, file);

        try {
          const targetUrl = "/api/enableauthapi/tgchannel";
          const response = await fetch(targetUrl, {
            method: 'POST',
            body: formData,
            headers: headers
          });

          if (response.ok) {
            const result = await response.json();
            file.url = result.url;
            file.url_ext = result.url_ext || result.url;
            file.url_fileid = result.url_fileid || result.url;
            file.url_preview = result.url_preview || '';
            file.path = result.path || '';
            file.ext = result.ext || '';
            file.rating_index = result.rating_index;
            file.mod_skipped = result.mod_skipped || '';
            file.dedup = Boolean(result.dedup);
            if (result.dedup) dedupCount++;
            setUploadedImages((prevImages) => [...prevImages, file]);
            setSelectedFiles((prevFiles) => prevFiles.filter(f => f !== file));
            successCount++;
          } else {
            let errorMsg;
            try {
              const errorData = await response.json();
              errorMsg = errorData.message || `上传 ${file.name} 图片时出错`;
            } catch (jsonError) {
              errorMsg = `上传 ${file.name} 图片时发生未知错误`;
            }
            switch (response.status) {
              case 400: toast.error(`请求无效: ${errorMsg}`); break;
              case 403: toast.error(errorMsg); break;
              case 404: toast.error(`资源未找到: ${errorMsg}`); break;
              case 500: toast.error(`服务器错误: ${errorMsg}`); break;
              case 401: toast.error(`未授权: ${errorMsg}`); break;
              case 429: toast.error(errorMsg); break;
              default: toast.error(`上传 ${file.name} 图片时出错: ${errorMsg}`);
            }
          }
        } catch (error) {
          toast.error(`上传 ${file.name} 图片时出错`);
        }
      }

      setUploadedFilesNum(uploadedFilesNum + successCount);
      if (successCount > 0) toast.success(`已成功上传 ${successCount} 个文件`);
      if (dedupCount > 0) toast.info(`${dedupCount} 个文件之前传过，已直接复用原链接（不会重复占号）`);
      getTotal();
      getWall();
    } catch (error) {
      console.error('上传过程中出现错误:', error);
      toast.error('上传错误');
    } finally {
      setUploading(false);
      uploadingRef.current = false;
    }
  };

  const handlePaste = (event) => {
    const clipboardItems = event.clipboardData?.items || [];
    for (let i = 0; i < clipboardItems.length; i++) {
      const item = clipboardItems[i];
      if (item.kind === 'file' && item.type.includes('image')) {
        const file = item.getAsFile();
        if (file) addFiles([file]);
        break;
      }
    }
  };

  const handleDrop = (event) => {
    event.preventDefault();
    setDragActive(false);
    addFiles(event.dataTransfer.files);
  };

  const handleDragOver = (event) => {
    event.preventDefault();
    setDragActive(true);
  };

  const handleImageClick = (index) => {
    // 连点时列表可能已被上传/移除改写，index 会越界或指向已被移除的文件，先取一次再判空
    const file = selectedFiles[index];
    if (!file) return;
    const type = String(file.type || '');
    if (type.startsWith('image/')) {
      setBoxtype("img");
    } else if (type.startsWith('video/')) {
      setBoxtype("video");
    } else {
      setBoxtype("other");
    }
    let src = previewUrls.get(file);
    if (!src) {
      try {
        src = URL.createObjectURL(file);
      } catch (error) {
        toast.error('无法预览该文件');
        return;
      }
    }
    setSelectedImage(src);
  };

  const handleCloseImage = () => setSelectedImage(null);

  const handleRemoveImage = (index) => {
    const updatedFiles = selectedFiles.filter((_, idx) => idx !== index);
    setSelectedFiles(updatedFiles);
  };

  const handleCopy = async (text) => {
    try {
      await navigator.clipboard.writeText(text);
      toast.success(`链接复制成功`);
    } catch (err) {
      toast.error("链接复制失败")
    }
  };

  const handleCopyCode = async () => {
    // 快速切换标签时 ref 可能已指向卸载节点（null），直接调 querySelectorAll 会抛错
    const root = parentRef.current;
    if (!root) return;
    const codeElements = root.querySelectorAll('code');
    const values = Array.from(codeElements).map(code => code.textContent);
    if (values.length === 0) return;
    try {
      await navigator.clipboard.writeText(values.join("\n"));
      toast.success(`链接复制成功`);
    } catch (error) {
      toast.error(`链接复制失败\n${error}`)
    }
  }

  const handlerenderImageClick = (imageUrl, type) => {
    setBoxtype(type);
    setSelectedImage(imageUrl);
  };

  const renderFile = (data, index) => {
    const fileUrl = data.url;
    const type = String(data?.type || '');
    if (type.startsWith('image/')) {
      return (
        <img
          key={`image-${index}`}
          src={data.url}
          alt={`Uploaded ${index}`}
          className="h-full w-full object-cover"
          onClick={() => handlerenderImageClick(fileUrl, "img")}
        />
      );
    } else if (type.startsWith('video/')) {
      return (
        <video
          key={`video-${index}`}
          src={data.url}
          className="h-full w-full object-cover"
          controls
          onClick={() => handlerenderImageClick(fileUrl, "video")}
        >
          Your browser does not support the video tag.
        </video>
      );
    } else {
      return (
        <img
          key={`image-${index}`}
          src={data.url}
          alt={`Uploaded ${index}`}
          className="h-full w-full object-cover"
          onClick={() => handlerenderImageClick(fileUrl, "other")}
        />
      );
    }
  };

  const renderTabContent = () => {
    switch (activeTab) {
      case 'preview':
        return (
          <div className="grid grid-cols-1 gap-3 md:grid-cols-2">
            {uploadedImages.map((data, index) => (
              <div key={index} className="panel flex flex-row gap-3 p-3">
                <div className="thumb h-24 w-24 shrink-0">
                  {renderFile(data, index)}
                </div>
                <div className="flex w-full flex-col justify-center gap-1.5">
                  {[
                    { text: data.url, onClick: () => handleCopy(data.url) },
                    { text: data.url_preview || data.url, onClick: () => handleCopy(data.url_preview || data.url) },
                    { text: data.url_fileid || data.url, onClick: () => handleCopy(data.url_fileid || data.url) },
                    { text: `![${data.name}](${data.url})`, onClick: () => handleCopy(`![${data.name}](${data.url})`) },
                    { text: `<a href="${data.url}" target="_blank"><img src="${data.url}"></a>`, onClick: () => handleCopy(`<a href="${data.url}" target="_blank"><img src="${data.url}"></a>`) },
                    { text: `[img]${data.url}[/img]`, onClick: () => handleCopy(`[img]${data.url}[/img]`) },
                  ].map((item, i) => (
                    <input
                      key={`input-${i}`}
                      readOnly
                      value={item.text}
                      onClick={item.onClick}
                      title="点击复制"
                      className="field cursor-pointer truncate"
                    />
                  ))}
                </div>
              </div>
            ))}
          </div>
        );
      case 'htmlLinks':
        return (
          <div ref={parentRef} onClick={handleCopyCode} className="panel cursor-pointer space-y-2 p-4">
            {uploadedImages.map((data, index) => (
              <div key={index} className="t-accent break-all font-mono text-xs">
                <code>{`<img src="${data.url}" alt="${data.name}" />`}</code>
              </div>
            ))}
          </div>
        );
      case 'markdownLinks':
        return (
          <div ref={parentRef} onClick={handleCopyCode} className="panel cursor-pointer space-y-2 p-4">
            {uploadedImages.map((data, index) => (
              <div key={index} className="t-accent break-all font-mono text-xs">
                <code>{`![${data.name}](${data.url})`}</code>
              </div>
            ))}
          </div>
        );
      case 'bbcodeLinks':
        return (
          <div ref={parentRef} onClick={handleCopyCode} className="panel cursor-pointer space-y-2 p-4">
            {uploadedImages.map((data, index) => (
              <div key={index} className="t-accent break-all font-mono text-xs">
                <code>{`[img]${data.url}[/img]`}</code>
              </div>
            ))}
          </div>
        );
      case 'viewLinks':
        return (
          <div ref={parentRef} onClick={handleCopyCode} className="panel cursor-pointer space-y-2 p-4">
            {uploadedImages.map((data, index) => (
              <div key={index} className="t-accent break-all font-mono text-xs">
                <code>{`${data.url}`}</code>
              </div>
            ))}
          </div>
        );
      case 'previewLinks':
        return (
          <div ref={parentRef} onClick={handleCopyCode} className="panel cursor-pointer space-y-2 p-4">
            {uploadedImages.map((data, index) => (
              <div key={index} className="t-accent break-all font-mono text-xs">
                <code>{`${data.url_preview || data.url}`}</code>
              </div>
            ))}
          </div>
        );
      case 'extLinks':
        return (
          <div ref={parentRef} onClick={handleCopyCode} className="panel cursor-pointer space-y-2 p-4">
            {uploadedImages.map((data, index) => (
              <div key={index} className="t-accent break-all font-mono text-xs">
                <code>{`${data.url_fileid || data.url}`}</code>
              </div>
            ))}
          </div>
        );
      default:
        return null;
    }
  };

  const handleSignOut = () => {
    signOut({ callbackUrl: '/' });
  };

  const renderButton = () => {
    if (!isAuthapi) {
      return (
        <Link href="/login">
          <LoginButton>登录</LoginButton>
        </Link>
      );
    }
    switch (Loginuser) {
      case 'user':
        return <LoginButton onClick={handleSignOut}>登出</LoginButton>;
      case 'admin':
        return (
          <Link href="/admin">
            <LoginButton>控制台</LoginButton>
          </Link>
        );
      default:
        return (
          <Link href="/login">
            <LoginButton>登录</LoginButton>
          </Link>
        );
    }
  };

  const chips = [
    { label: '已托管', value: Total, unit: '张' },
    { label: '你的 IP', value: IP || '—', unit: '' },
    { label: '存储节点', value: 'TG_CHANNEL', unit: '' },
  ];

  return (
    <main className="relative min-h-screen w-full">
      {/* 顶栏 */}
      <header className="fixed inset-x-0 top-0 z-50 backdrop-blur-xl" style={{ background: 'var(--nav)', borderBottom: '1px solid var(--line-soft)' }}>
        <div className="mx-auto flex h-14 max-w-6xl items-center justify-between px-4">
          <div className="flex items-center gap-3">
            {site.logo_url ? (
              // eslint-disable-next-line @next/next/no-img-element
              <img
                src={site.logo_url}
                alt={site.site_name || 'logo'}
                className="h-8 w-8 rounded-lg object-contain"
              />
            ) : (
              <svg viewBox="0 0 32 32" className="h-8 w-8 t-accent" fill="none">
                <path d="M16 2.5 27.7 9.2v13.6L16 29.5 4.3 22.8V9.2L16 2.5Z" stroke="currentColor" strokeWidth="1.2" opacity="0.85" />
                <path d="M10.5 20.5 16 9.5l5.5 11h-3.2L16 15.4l-2.3 5.1h-3.2Z" fill="currentColor" opacity="0.9" />
              </svg>
            )}
            <div className="leading-none">
              <div className="t-main text-sm font-semibold tracking-[0.16em]">
                {site.site_name || 'IMAGE NODE'}
              </div>
              {site.site_tagline ? (
                <div className="t-faint mt-1 text-[10px] tracking-[0.3em]">{site.site_tagline}</div>
              ) : null}
            </div>
          </div>
          <div className="flex items-center gap-2.5">
            <span className="badge hidden sm:inline-flex">
              <span className="pulse-dot h-1.5 w-1.5 rounded-full" style={{ background: 'var(--accent)' }} />
              ONLINE
            </span>
            <Link href="/api-docs" className="btn btn-ghost h-9 px-4 text-xs">接口文档</Link>
            <ThemeToggle />
            {renderButton()}
          </div>
        </div>
      </header>

      <div className="relative z-10 mx-auto w-full max-w-6xl px-4 pb-16 pt-24">
        {/* Hero */}
        <section className="mb-8">
          <div className="t-faint mb-3 flex items-center gap-2 text-[11px] tracking-[0.3em]">
            <span className="h-px w-8" style={{ background: 'var(--accent)' }} />
            SECURE MEDIA UPLINK
          </div>
          <h1 className="title-grad text-3xl font-bold tracking-tight sm:text-4xl">
            影像上传节点
          </h1>
          <p className="t-sub mt-3 max-w-2xl text-sm leading-relaxed">
            文件直传 Telegram 频道存储，生成永久直链。支持图片与视频，单文件上限 20&nbsp;MB，无需登录即可上传。
          </p>

          <div className="mt-6 grid grid-cols-2 gap-3 sm:grid-cols-3">
            {chips.map((c) => (
              <div key={c.label} className="panel px-4 py-3">
                <div className="t-faint text-[10px] tracking-[0.22em]">{c.label}</div>
                <div className="t-accent mt-1 truncate font-mono text-sm">
                  {c.value}<span className="t-faint ml-1 text-[10px]">{c.unit}</span>
                </div>
              </div>
            ))}
          </div>
        </section>

        {/* 上传面板 */}
        <section className="panel panel-hud overflow-hidden">
          <div className="divider-y flex items-center justify-between px-5 py-3">
            <div className="t-muted flex items-center gap-2 text-[11px] tracking-[0.22em]">
              <FontAwesomeIcon icon={faBolt} className="t-accent" />
              UPLOAD CHANNEL
            </div>
            <div className="t-faint font-mono text-[10px]">tgchannel</div>
          </div>

          <div
            className={`dropzone m-4 ${dragActive ? 'is-active' : ''}`}
            onDrop={handleDrop}
            onDragOver={handleDragOver}
            onDragLeave={() => setDragActive(false)}
            onPaste={handlePaste}
          >
            <div className="relative min-h-[230px] p-4">
              <LoadingOverlay loading={uploading} />
              <div className="flex flex-wrap gap-3">
                {selectedFiles.map((file, index) => {
                  const type = String(file.type || '');
                  const preview = previewUrls.get(file);
                  return (
                    <div key={`${file.name}-${file.size}-${index}`} className="panel-soft w-[150px] p-2">
                      <div className="thumb relative h-[120px] w-full cursor-pointer" onClick={() => handleImageClick(index)}>
                        {type.startsWith('image/') && preview ? (
                          <Image src={preview} alt={`Preview ${file.name}`} fill={true} className="object-cover" />
                        ) : null}
                        {type.startsWith('image/') && !preview ? (
                          <div className="t-muted flex h-full w-full items-center justify-center p-2 text-center text-[11px]">
                            预览准备中
                          </div>
                        ) : null}
                        {type.startsWith('video/') && preview ? (
                          <video src={preview} className="h-full w-full object-cover" />
                        ) : null}
                        {!type.startsWith('image/') && !type.startsWith('video/') && (
                          <div className="t-muted flex h-full w-full items-center justify-center p-2 text-center text-[11px]">
                            {file.name}
                          </div>
                        )}
                      </div>
                    <div className="mt-2 flex items-center justify-between px-1">
                      <button
                        className="t-muted flex h-6 w-6 items-center justify-center rounded-md text-[10px] transition hover:bg-black/5 hover:t-accent"
                        onClick={() => handleImageClick(index)}
                        title="预览"
                      >
                        <FontAwesomeIcon icon={faSearchPlus} />
                      </button>
                      <button
                        className="flex h-6 w-6 items-center justify-center rounded-md text-[10px] text-rose-500/70 transition hover:bg-rose-500/10 hover:text-rose-600"
                        onClick={() => handleRemoveImage(index)}
                        title="移除"
                      >
                        <FontAwesomeIcon icon={faTrashAlt} />
                      </button>
                      <button
                        className="flex h-6 w-6 items-center justify-center rounded-md text-[10px] text-emerald-600/70 transition hover:bg-emerald-500/10 hover:text-emerald-600 disabled:cursor-not-allowed disabled:opacity-40"
                        onClick={() => handleUpload(file)}
                        disabled={uploading}
                        title={uploading ? '正在上传' : '上传'}
                      >
                        <FontAwesomeIcon icon={faUpload} />
                      </button>
                    </div>
                  </div>
                  );
                })}
              </div>

              {selectedFiles.length === 0 && (
                <div className="pointer-events-none absolute inset-0 flex flex-col items-center justify-center gap-3 text-center">
                  <div className="float-soft t-accent flex h-14 w-14 items-center justify-center rounded-2xl text-lg" style={{ border: '1px solid var(--line)', background: 'var(--panel-soft)' }}>
                    <FontAwesomeIcon icon={faImages} />
                  </div>
                  <div className="t-sub text-sm">拖拽文件到这里，或粘贴截图</div>
                  <div className="t-faint font-mono text-[10px] tracking-[0.16em]">
                    DROP · PASTE · SELECT &nbsp;/&nbsp; JPG PNG GIF MP4
                  </div>
                </div>
              )}
            </div>
          </div>

          <div className="divider-t flex flex-wrap items-center gap-3 px-4 py-3">
            <label htmlFor="file-upload" className="btn btn-ghost">
              <FontAwesomeIcon icon={faImages} />
              选择文件
            </label>
            <input id="file-upload" type="file" className="hidden" onChange={handleFileChange} multiple />

            <div className="panel-soft t-muted px-3 py-2 font-mono text-[11px]">
              <span className="t-accent">{selectedFiles.length}</span> 个 · {getTotalSizeInMB(selectedFiles)} MB
            </div>

            <div className="ml-auto flex items-center gap-2">
              <button className="btn btn-ghost" onClick={handleClear} disabled={selectedFiles.length === 0}>
                <FontAwesomeIcon icon={faTrashAlt} />
                清空
              </button>
              <button
                className="btn btn-primary min-w-[110px]"
                onClick={() => handleUpload()}
                disabled={uploading || selectedFiles.length === 0}
              >
                {uploading ? <FontAwesomeIcon icon={faCircleNotch} spin /> : <FontAwesomeIcon icon={faUpload} />}
                {uploading ? '上传中' : '开始上传'}
              </button>
            </div>
          </div>
        </section>

        {/* 结果 */}
        {uploadedImages.length > 0 && (
          <section className="mt-8">
            {uploadedImages.some(i => Number(i.rating_index) === 3) && (
              <div className="mb-4 rounded-xl border border-amber-400/50 bg-amber-500/10 px-4 py-3 text-xs leading-relaxed text-amber-700">
                有 {uploadedImages.filter(i => Number(i.rating_index) === 3).length} 张图被鉴黄判定为敏感：文件已保存，但不会出现在展示墙，直链会返回拦截图。可在后台用「屏蔽/上墙」开关调整。
              </div>
            )}
            {uploadedImages.some(i => i.mod_skipped) && (
              <div className="t-faint mb-4 text-[11px] leading-relaxed">
                未做鉴黄的文件：{uploadedImages.filter(i => i.mod_skipped).map(i => `${i.name}（${i.mod_skipped}）`).join('、')}
              </div>
            )}
            <div className="mb-4 flex flex-wrap items-center gap-2">
              <div className="t-faint mr-2 text-[11px] tracking-[0.22em]">OUTPUT</div>
              {[
                { key: 'preview', label: '预览' },
                { key: 'htmlLinks', label: 'HTML' },
                { key: 'markdownLinks', label: 'Markdown' },
                { key: 'bbcodeLinks', label: 'BBCode' },
                { key: 'viewLinks', label: '原图' },
                { key: 'previewLinks', label: '预览图' },
                { key: 'extLinks', label: 'file_id 链接' },
              ].map(t => (
                <button
                  key={t.key}
                  onClick={() => setActiveTab(t.key)}
                  className={`tab ${activeTab === t.key ? 'tab-active' : ''}`}
                >
                  {t.label}
                </button>
              ))}
              <button
                onClick={() => {
                  const urls = uploadedImages.map(i => i.url).join("\n");
                  handleCopy(urls);
                }}
                className="btn btn-ghost ml-auto h-8 text-[11px]"
              >
                <FontAwesomeIcon icon={faLink} />
                复制全部直链
              </button>
            </div>
            {renderTabContent()}
          </section>
        )}
        {/* 展示墙 */}
        <section className="mt-10">
          <div className="mb-4 flex flex-wrap items-center gap-2">
            <div className="t-faint mr-2 text-[11px] tracking-[0.22em]">RECENT WALL</div>
            <div className="t-faint text-[11px]">最近 {wall.length} 张 · 点击缩略图复制直链</div>
            <button onClick={getWall} className="btn btn-ghost ml-auto h-8 text-[11px]">刷新</button>
          </div>

          {wall.length === 0 ? (
            <div className="panel t-faint p-8 text-center text-xs">还没有图片，上传第一张就会出现在这里</div>
          ) : (
            <div className="grid grid-cols-3 gap-3 sm:grid-cols-4 md:grid-cols-5">
              {wall.map((item) => (
                <div key={item.id} className="panel overflow-hidden">
                  <div
                    className="thumb aspect-square cursor-pointer"
                    onClick={() => handleCopy(item.url)}
                    title="点击复制直链"
                  >
                    {/* eslint-disable-next-line @next/next/no-img-element */}
                    <img src={item.url_preview || item.url} alt={`recent-${item.id}`} loading="lazy" className="h-full w-full object-cover" />
                  </div>
                  <div className="flex items-center justify-between gap-1 px-2 py-1.5">
                    <span className="t-faint truncate font-mono text-[10px]">{item.path || `#${item.id}`}</span>
                    <button
                      className="t-accent whitespace-nowrap text-[10px]"
                      onClick={() => handleCopy(item.url_fileid || item.url)}
                      title="复制 file_id 直链（兼容老链接）"
                    >
                      file_id
                    </button>
                  </div>
                </div>
              ))}
            </div>
          )}
        </section>
      </div>
      {selectedImage && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-slate-900/70 p-6 backdrop-blur-sm" onClick={handleCloseImage}>
          <div className="relative flex max-h-full flex-col items-center" onClick={(e) => e.stopPropagation()}>
            <button
              className="absolute -right-2 -top-10 flex h-8 w-8 items-center justify-center rounded-full border border-white/40 text-white transition hover:bg-white/10"
              onClick={handleCloseImage}
            >
              &times;
            </button>
            {boxType === "img" ? (
              <img src={selectedImage} alt="Selected" className="max-h-[80vh] w-auto rounded-xl border border-white/20" />
            ) : boxType === "video" ? (
              <video src={selectedImage} className="max-h-[80vh] w-auto rounded-xl border border-white/20" controls />
            ) : boxType === "other" ? (
              <div className="rounded-xl bg-white p-6 text-slate-700">Unsupported file type</div>
            ) : (
              <div className="text-white">未知类型</div>
            )}
          </div>
        </div>
      )}

      <ToastContainer theme="light" position="top-center" autoClose={2200} />
      <Footer notice={site.footer_notice} />
    </main>
  );
}
