import { useEffect, useState } from 'react';
import { api, headers, openFile, upload } from './api';
import { preparePhoto } from './photo';

/** Authenticated thumbnail (the file endpoint needs the auth header, so a plain <img src> won't do). */
export function Thumb({ id, name }: { id: number; name: string }) {
  const [src, setSrc] = useState<string | null>(null);
  useEffect(() => {
    let url: string | null = null;
    let live = true;
    (async () => {
      const res = await fetch(`/api/evidence/${id}/file`, { headers: await headers() });
      if (!res.ok || !live) return;
      url = URL.createObjectURL(await res.blob());
      setSrc(url);
    })().catch(() => {});
    return () => { live = false; if (url) URL.revokeObjectURL(url); };
  }, [id]);
  return (
    <button type="button" className="thumb" title={name} aria-label={`Open photo ${name}`} onClick={() => openFile(`/api/evidence/${id}/file`)}>
      {src ? <img src={src} alt={name} /> : <span className="muted small">…</span>}
    </button>
  );
}

/**
 * Camera + photo library buttons, upload progress and thumbnails.
 * On iPhone/iPad, "Camera" opens the camera directly; "Library" offers Photos, Files and the camera, and allows several at once.
 */
export function PhotoStrip({ photos, uploadPath, locked, onChange, fields = { type: 'photo' } }: {
  photos: { id: number; file_name: string; captured_on?: string | null }[];
  uploadPath: string; locked: boolean; onChange: () => void; fields?: Record<string, string>;
}) {
  const [busy, setBusy] = useState('');
  const [err, setErr] = useState('');
  const send = async (list: FileList | null) => {
    if (!list?.length) return;
    const files = Array.from(list);
    setErr('');
    try {
      for (let i = 0; i < files.length; i++) {
        setBusy(files.length > 1 ? `Uploading ${i + 1} of ${files.length}…` : 'Uploading…');
        await upload(uploadPath, await preparePhoto(files[i]), fields);
      }
      onChange();
    } catch (e: any) {
      setErr(`${e.message}. Check your signal and try again.`);
    } finally {
      setBusy('');
    }
  };
  const remove = async (id: number) => {
    if (!confirm('Remove this photo?')) return;
    try { await api(`/api/evidence/${id}`, { method: 'DELETE' }); onChange(); } catch (e: any) { setErr(e.message); }
  };
  return (
    <div className="photos">
      {photos.map((p) => (
        <span key={p.id} className="thumb-wrap">
          <Thumb id={p.id} name={p.file_name} />
          {!locked && <button type="button" className="thumb-x" aria-label="Remove photo" onClick={() => remove(p.id)}>×</button>}
        </span>
      ))}
      {!locked && (
        <>
          <label className="photo-btn">📷 Camera<input type="file" accept="image/*" capture="environment" hidden disabled={!!busy} onChange={(e) => { send(e.target.files); e.target.value = ''; }} /></label>
          <label className="photo-btn">🖼 Library<input type="file" accept="image/*" multiple hidden disabled={!!busy} onChange={(e) => { send(e.target.files); e.target.value = ''; }} /></label>
        </>
      )}
      {busy && <span className="small muted">{busy}</span>}
      {err && <span className="small" style={{ color: 'var(--red)' }}>{err}</span>}
    </div>
  );
}
