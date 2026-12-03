import { useState } from 'react';
import { deleteObject, getDownloadURL, ref, uploadBytes } from 'firebase/storage';
import { storage, errorMessage } from '@/lib/firebase';
import { useToast } from '@/context/Toast';
import { slugify } from '@shared';
import { Field, btnGhost, inputCls } from './ui';

const TYPES = /^image\/(jpeg|png|webp|avif)$/;
const MAX = 10 * 1024 * 1024; // matches storage.rules for content/

const isOwnUpload = (url: string) => url.includes('firebasestorage') || url.includes('/o/content');

/**
 * Banner / campaign image field: upload to Firebase Storage (content/), preview, or paste a URL.
 * Uploading a replacement removes the previous uploaded file once the new one is in place.
 */
export function ImageUploadField({ label, value, onChange, hint, aspect = '16/9' }: {
  label: string; value: string; onChange: (url: string) => void; hint?: string; aspect?: string;
}) {
  const toast = useToast();
  const [busy, setBusy] = useState(false);

  const upload = async (file: File | undefined) => {
    if (!file) return;
    if (!TYPES.test(file.type)) return toast('Use a JPG, PNG, WebP or AVIF image.', 'error');
    if (file.size > MAX) return toast('Images must be under 10 MB.', 'error');
    setBusy(true);
    try {
      const r = ref(storage, `content/${Date.now()}-${slugify(file.name.replace(/\.[^.]+$/, ''))}.${file.name.split('.').pop()}`);
      await uploadBytes(r, file, { contentType: file.type, cacheControl: 'public,max-age=31536000' });
      const url = await getDownloadURL(r);
      const previous = value;
      onChange(url);
      if (previous && isOwnUpload(previous)) await deleteObject(ref(storage, previous)).catch(() => {});
      toast('Image uploaded. Save settings to publish it.', 'ok');
    } catch (e) { toast(errorMessage(e), 'error'); } finally { setBusy(false); }
  };

  return (
    <Field label={label} hint={hint ?? 'Upload a JPG/PNG/WebP/AVIF under 10 MB (at least 1600 px wide), or paste an image URL.'}>
      <div className="space-y-2">
        {value
          ? <img src={value} alt="" className="w-full max-w-sm border border-line bg-bone object-cover" style={{ aspectRatio: aspect }} />
          : <div className="grid w-full max-w-sm place-items-center border border-dashed border-line text-[12px] text-smoke" style={{ aspectRatio: aspect }}>No image</div>}
        <div className="flex flex-wrap gap-2">
          <label className={`${btnGhost} cursor-pointer`}>
            {busy ? 'Uploading…' : value ? 'Replace image' : 'Upload image'}
            <input type="file" accept="image/jpeg,image/png,image/webp,image/avif" className="sr-only" disabled={busy}
              onChange={(e) => { void upload(e.target.files?.[0]); e.target.value = ''; }} />
          </label>
          {value && <button type="button" className={btnGhost} onClick={() => onChange('')}>Clear</button>}
        </div>
        <input className={inputCls} value={value} onChange={(e) => onChange(e.target.value)} placeholder="…or paste an image URL" aria-label={`${label} URL`} />
      </div>
    </Field>
  );
}
