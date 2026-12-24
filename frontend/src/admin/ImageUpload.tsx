import { useState } from 'react';
import { deleteObject, getDownloadURL, ref, uploadBytes } from 'firebase/storage';
import { errorMessage } from '@/lib/firebase';
import { storage } from '@/lib/storage';
import { useToast } from '@/context/Toast';
import { slugify } from '@shared';
import { Field, btnGhost, inputCls } from './ui';

const KINDS = {
  image: { types: /^image\/(jpeg|png|webp|avif)$/, max: 10 * 1024 * 1024, accept: 'image/jpeg,image/png,image/webp,image/avif', rule: 'a JPG, PNG, WebP or AVIF image under 10 MB' },
  video: { types: /^video\/(mp4|webm)$/, max: 60 * 1024 * 1024, accept: 'video/mp4,video/webm', rule: 'an MP4 or WebM video under 60 MB' },
}; // limits match backend/storage.rules for content/

const isOwnUpload = (url: string) => url.includes('firebasestorage') || url.includes('/o/content');

/**
 * Banner / campaign image field: upload to Firebase Storage (content/), preview, or paste a URL.
 * Uploading a replacement removes the previous uploaded file once the new one is in place, unless `keepPrevious` is set
 * (for fields whose previous value may be another record's file, such as a product photo picked for a campaign; unused
 * uploads are then cleared from Admin → Media).
 */
export function ImageUploadField({ label, value, onChange, hint, aspect = '16/9', kind = 'image', keepPrevious = false }: {
  label: string; value: string; onChange: (url: string) => void; hint?: string; aspect?: string; kind?: 'image' | 'video'; keepPrevious?: boolean;
}) {
  const k = KINDS[kind];
  const noun = kind === 'video' ? 'video' : 'image';
  const toast = useToast();
  const [busy, setBusy] = useState(false);

  const upload = async (file: File | undefined) => {
    if (!file) return;
    if (!k.types.test(file.type) || file.size > k.max) return toast(`Use ${k.rule}.`, 'error');
    setBusy(true);
    try {
      const r = ref(storage, `content/${Date.now()}-${slugify(file.name.replace(/\.[^.]+$/, ''))}.${file.name.split('.').pop()}`);
      await uploadBytes(r, file, { contentType: file.type, cacheControl: 'public,max-age=31536000' });
      const url = await getDownloadURL(r);
      const previous = value;
      onChange(url);
      if (!keepPrevious && previous && isOwnUpload(previous)) await deleteObject(ref(storage, previous)).catch(() => {});
      toast(`${kind === 'video' ? 'Video' : 'Image'} uploaded. Save settings to publish it.`, 'ok');
    } catch (e) { toast(errorMessage(e), 'error'); } finally { setBusy(false); }
  };

  return (
    <Field label={label} hint={hint ?? `Upload ${k.rule}${kind === 'image' ? ' (at least 1600 px wide)' : ''}, or paste a URL.`}>
      <div className="space-y-2">
        {value
          ? kind === 'video'
            ? <video src={value} muted playsInline controls preload="metadata" className="w-full max-w-sm border border-line bg-bone object-cover" style={{ aspectRatio: aspect }} />
            : <img src={value} alt="" className="w-full max-w-sm border border-line bg-bone object-cover" style={{ aspectRatio: aspect }} />
          : <div className="grid w-full max-w-sm place-items-center border border-dashed border-line text-[12px] text-smoke" style={{ aspectRatio: aspect }}>{kind === 'video' ? 'Default campaign film' : 'No image'}</div>}
        <div className="flex flex-wrap gap-2">
          <label className={`${btnGhost} cursor-pointer`}>
            {busy ? 'Uploading…' : value ? `Replace ${noun}` : `Upload ${noun}`}
            <input type="file" accept={k.accept} className="sr-only" disabled={busy}
              onChange={(e) => { void upload(e.target.files?.[0]); e.target.value = ''; }} />
          </label>
          {value && <button type="button" className={btnGhost} onClick={() => onChange('')}>Clear</button>}
        </div>
        <input className={inputCls} value={value} onChange={(e) => onChange(e.target.value)} placeholder={`…or paste a${kind === 'image' ? 'n image' : ' video'} URL`} aria-label={`${label} URL`} />
      </div>
    </Field>
  );
}
