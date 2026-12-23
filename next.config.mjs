/** @type {import('next').NextConfig} */
const nextConfig = {
    // 只保留 /api/cfile/<file_id> 一条取图路径，
    // 旧的 /file/* 兼容重写随旧存储后端一并移除。
    reactStrictMode: true,
};

export default nextConfig;
