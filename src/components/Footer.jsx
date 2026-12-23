export default function Footer({ notice }) {
  const text = (notice || '').trim() || '请勿上传违反所在地法律法规的内容，违者后果自负';
  return (
    <footer className="relative w-full py-3 text-center" style={{ borderTop: '1px solid var(--line-soft)' }}>
      <p className="t-faint whitespace-pre-line text-[11px] tracking-wide">{text}</p>
    </footer>
  );
}
