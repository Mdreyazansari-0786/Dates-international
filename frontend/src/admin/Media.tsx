import { useEffect, useState } from 'react';
import { Link, useSearchParams } from 'react-router';
import { getDownloadURL, ref } from 'firebase/storage';
import { errorMessage } from '@/lib/firebase';
import { storage } from '@/lib/storage';
import { useToast } from '@/context/Toast';
import { formatDate } from '@/lib/util';
import { adminApi, type MediaAudit, type MediaUse } from './adminApi';
import { AdminPage, Panel, Stat, btnDanger, btnGhost } from './ui';

const TABS = [['library', 'In use'], ['problems', 'Problems'], ['unused', 'Unused uploads']] as const;
type Tab = (typeof TABS)[number][0];
const mb = (b: number) => `${(b / 1024 / 1024).toFixed(b > 10 * 1024 * 1024 ? 0 : 1)} MB`;
const useLink = (u: MediaUse) => (u.type === 'product' ? `/admin/products/${u.id}` : u.type === 'category' ? '/admin/categories' : '/admin/settings');
const isVideo = (url: string) => /\.(mp4|webm)(\?|$)/i.test(url) || /video/.test(url);

/** Thumbnail for a stored file without a saved URL (unused uploads). */
function StoredThumb({ path, video }: { path: string; video: boolean }) {
  const [url, setUrl] = useState<string | null>(null);
  useEffect(() => { getDownloadURL(ref(storage, path)).then(setUrl).catch(() => setUrl('')); }, [path]);
  if (url === null) return <div className="aspect-[4/5] w-full animate-pulse bg-bone" />;
  if (!url) return <div className="grid aspect-[4/5] w-full place-items-center bg-bone text-[11px] text-smoke">No preview</div>;
  return video ? <video src={url} muted preload="metadata" className="aspect-[4/5] w-full bg-bone object-cover" /> : <img src={url} alt="" loading="lazy" className="aspect-[4/5] w-full bg-bone object-cover" />;
}

/**
 * Image management: every photo and video the store uses and where, photo problems (missing photos, alt text,
 * colours without a photo, broken links), and uploaded files nothing uses any more — which can be deleted.
 */
export default function Media() {
  const toast = useToast();
  const [sp, setSp] = useSearchParams();
  const tab = (sp.get('tab') ?? 'library') as Tab;
  const [a, setA] = useState<MediaAudit | null>(null);
  const [broken, setBroken] = useState<Set<string>>(new Set());
  const [picked, setPicked] = useState<Set<string>>(new Set());
  const [busy, setBusy] = useState(false);
  const [q, setQ] = useState('');

  const load = () => adminApi.mediaAudit().then((r) => { setA(r); setPicked(new Set()); }).catch((e) => toast(errorMessage(e), 'error'));
  useEffect(() => { void load(); }, []); // eslint-disable-line react-hooks/exhaustive-deps

  if (!a) return <AdminPage title="Media"><p className="text-smoke">Scanning images…</p></AdminPage>;
  const unused = a.files.filter((f) => !f.usedBy.length);
  const used = a.inUse.filter((m) => !q || m.usedBy.some((u) => u.label.toLowerCase().includes(q.toLowerCase())));
  const issues = [...a.issues, ...[...broken].map((url) => {
    const u = a.inUse.find((m) => m.url === url)?.usedBy[0];
    return { severity: 'error' as const, text: `${u?.label ?? 'Image'}: ${u?.field ?? 'image'} does not load (${url.slice(0, 80)})`, link: u ? useLink(u) : '/admin/media' };
  })];
  const total = a.files.reduce((s, f) => s + f.size, 0);
  const unusedSize = unused.reduce((s, f) => s + f.size, 0);

  const del = async () => {
    if (!picked.size || !confirm(`Delete ${picked.size} unused file(s) permanently?`)) return;
    setBusy(true);
    try { const r = await adminApi.mediaDelete({ paths: [...picked] }); toast(`${r.deleted} file(s) deleted`, 'ok'); await load(); }
    catch (e) { toast(errorMessage(e), 'error'); } finally { setBusy(false); }
  };

  return (
    <AdminPage title="Media" subtitle="Product photos, videos and banners. Upload product photos on each product, and banners under Content, SEO & team."
      actions={<button type="button" className={btnGhost} onClick={() => void load()}>Rescan</button>}>
      <div className="grid gap-4 sm:grid-cols-4">
        <Stat label="In use" value={String(a.inUse.length)} hint="photos, videos and banners" />
        <Stat label="Uploaded files" value={String(a.files.length)} hint={mb(total)} />
        <Stat label="Problems" value={String(issues.length)} hint={issues.some((i) => i.severity === 'error') ? 'some need fixing' : undefined} />
        <Stat label="Unused uploads" value={String(unused.length)} hint={unused.length ? `${mb(unusedSize)} can be freed` : undefined} />
      </div>
      <div role="tablist" className="flex flex-wrap gap-1 border-b border-line">
        {TABS.map(([k, label]) => (
          <button key={k} type="button" role="tab" aria-selected={tab === k} onClick={() => setSp(k === 'library' ? {} : { tab: k })}
            className={`-mb-px border-b-2 px-3 py-2 text-[13px] ${tab === k ? 'border-ink font-semibold' : 'border-transparent text-smoke hover:text-ink'}`}>
            {label} ({k === 'library' ? a.inUse.length : k === 'problems' ? issues.length : unused.length})
          </button>
        ))}
      </div>

      {tab === 'library' && (
        <>
          <input className="field h-10 w-72 text-[14px]" placeholder="Filter by product or section" value={q} onChange={(e) => setQ(e.target.value)} aria-label="Filter media" />
          <ul className="grid grid-cols-2 gap-4 sm:grid-cols-4 lg:grid-cols-6">
            {used.map((m) => (
              <li key={m.url} className="space-y-1 text-[12px]">
                {isVideo(m.url)
                  ? <video src={m.url} muted preload="metadata" className="aspect-[4/5] w-full bg-bone object-cover" />
                  : <img src={m.url} alt="" loading="lazy" className={`aspect-[4/5] w-full bg-bone object-cover ${broken.has(m.url) ? 'outline outline-2 outline-sale' : ''}`}
                      onError={() => setBroken((b) => new Set(b).add(m.url))} />}
                {m.usedBy.map((u, i) => <Link key={i} to={useLink(u)} className="block truncate link" title={`${u.label} · ${u.field}`}>{u.label} · {u.field}</Link>)}
                <span className="text-smoke">{m.stored ? 'Uploaded' : 'Site file'}{broken.has(m.url) ? ' · does not load' : ''}</span>
              </li>
            ))}
          </ul>
        </>
      )}

      {tab === 'problems' && (
        <Panel>
          {issues.length === 0 ? <p className="text-[14px] text-ok">No problems found.</p> : (
            <ul className="space-y-2 text-[14px]">
              {issues.map((i, k) => <li key={k} className={i.severity === 'error' ? 'text-sale' : ''}><Link to={i.link} className="link">{i.text}</Link></li>)}
            </ul>
          )}
        </Panel>
      )}

      {tab === 'unused' && (
        <>
          <p className="text-[13px] text-smoke">Files uploaded to storage that no product, category or homepage section uses — usually replaced photos or deleted products. Deleting them frees space; the server re-checks that each is unused.</p>
          {unused.length > 0 && (
            <div className="flex gap-2">
              <button type="button" className={btnGhost} onClick={() => setPicked(picked.size === unused.length ? new Set() : new Set(unused.map((f) => f.path)))}>{picked.size === unused.length ? 'Select none' : 'Select all'}</button>
              <button type="button" className={btnDanger} disabled={!picked.size || busy} onClick={() => void del()}>{busy ? 'Deleting…' : `Delete ${picked.size || ''} selected`}</button>
            </div>
          )}
          {unused.length === 0 ? <p className="text-[14px]">Nothing to clean up.</p> : (
            <ul className="grid grid-cols-2 gap-4 sm:grid-cols-4 lg:grid-cols-6">
              {unused.map((f) => (
                <li key={f.path} className="space-y-1 text-[12px]">
                  <label className="block cursor-pointer">
                    <StoredThumb path={f.path} video={f.contentType.startsWith('video/')} />
                    <span className="mt-1 flex items-center gap-2"><input type="checkbox" checked={picked.has(f.path)} onChange={(e) => setPicked((p) => { const n = new Set(p); if (e.target.checked) n.add(f.path); else n.delete(f.path); return n; })} />{mb(f.size)}</span>
                  </label>
                  <span className="block truncate text-smoke" title={f.path}>{f.path}</span>
                  {f.updated && <span className="block text-smoke">{formatDate(Date.parse(f.updated))}</span>}
                </li>
              ))}
            </ul>
          )}
        </>
      )}
    </AdminPage>
  );
}
