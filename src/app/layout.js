import { Inter } from "next/font/google";
import "./globals.css";
import 'react-toastify/dist/ReactToastify.css';
import 'react-toastify/ReactToastify.min.css';
import 'react-photo-view/dist/react-photo-view.css';
import { GoogleAnalytics } from '@next/third-parties/google'


const inter = Inter({ subsets: ["latin"] });

export const metadata = {
  title: "TELEGRAPH/IMAGE · 图床",
  description: "Telegram 频道直链图床，支持图片与视频上传，生成永久直链。",
};

export const viewport = {
  themeColor: "#eef4fb",
};

const themeScript = `try{var t=localStorage.getItem('ti-theme');document.documentElement.dataset.theme=(t==='dark'?'dark':'light')}catch(e){}`;

export default function RootLayout({ children }) {
  return (
    <html lang="zh-CN" data-theme="light" suppressHydrationWarning>
      <head>
        <script dangerouslySetInnerHTML={{ __html: themeScript }} />
      </head>
      <body className={inter.className}>{children}</body>
      {process.env.NEXT_PUBLIC_GA_ID ? <GoogleAnalytics gaId={process.env.NEXT_PUBLIC_GA_ID} /> : null}
    </html>
  );
}
