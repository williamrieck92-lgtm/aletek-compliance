import { useEffect, useRef, useState } from 'react';
import { saveFile } from './api';
import type { LocalFile } from './local/runtime';

/**
 * Full-screen viewer for photos, certificates and reports. Replaces opening a new tab,
 * which doesn't work well from an app added to the iPhone/iPad home screen.
 */
export function FileViewer() {
  const [f, setF] = useState<(LocalFile & { url: string }) | null>(null);
  const frame = useRef<HTMLIFrameElement>(null);
  useEffect(() => {
    const on = (e: Event) => {
      const file = (e as CustomEvent<LocalFile>).detail;
      setF((old) => { if (old) URL.revokeObjectURL(old.url); return { ...file, url: URL.createObjectURL(file.blob) }; });
    };
    window.addEventListener('open-file', on);
    return () => window.removeEventListener('open-file', on);
  }, []);
  useEffect(() => {
    if (!f) return;
    const k = (e: KeyboardEvent) => e.key === 'Escape' && close();
    window.addEventListener('keydown', k);
    return () => window.removeEventListener('keydown', k);
  });
  if (!f) return null;
  const close = () => { URL.revokeObjectURL(f.url); setF(null); };
  const isImg = f.mime.startsWith('image/');
  const isFrame = f.mime.includes('html') || f.mime === 'application/pdf';
  return (
    <div className="viewer" role="dialog" aria-modal="true" aria-label={f.name}>
      <div className="viewer-bar">
        <span className="viewer-name">{f.name}</span>
        {f.mime.includes('html') && <button onClick={() => frame.current?.contentWindow?.print()}>Print / PDF</button>}
        <button onClick={() => saveFile(f)}>Share / save</button>
        <button className="primary" onClick={close}>Close</button>
      </div>
      <div className="viewer-body">
        {isImg && <img src={f.url} alt={f.name} />}
        {isFrame && <iframe ref={frame} src={f.url} title={f.name} />}
        {!isImg && !isFrame && <p className="muted">This file type can't be shown here. Use Share / save to open it in another app.</p>}
      </div>
    </div>
  );
}
