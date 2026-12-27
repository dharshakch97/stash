import { useEffect, useRef, useState } from 'react';
import { Link } from 'react-router-dom';
import { APPS, safeName, type AppId, type Preview } from '../../shared/types.ts';
import { api, formatSize, formatTime } from '../api.ts';
import { useStore } from '../store.tsx';
import { FolderPicker } from './FolderPicker.tsx';

/** Starts on the usual quality, or the nearest one below it that this video has. */
function startQuality(p: Preview, usual: string): string {
  if (p.qualities.some((q) => q.id === usual)) return usual;
  const steps = p.qualities.filter((q) => Number(q.id));
  return (steps.find((q) => Number(q.id) <= Number(usual)) ?? steps.at(-1) ?? p.qualities[0]).id;
}

export function SaveDialog({ url, app, onClose, onStarted }: { url: string; app: AppId; onClose: () => void; onStarted: () => void }) {
  const { settings, refreshJobs } = useStore();
  const dialog = useRef<HTMLDialogElement>(null);
  const [preview, setPreview] = useState<Preview | null>(null);
  const [error, setError] = useState('');
  const [name, setName] = useState('');
  const [quality, setQuality] = useState('');
  const [folder, setFolder] = useState('');
  const [busy, setBusy] = useState(false);
  const [attempt, setAttempt] = useState(0);
  const appName = APPS.find((a) => a.id === app)!.name;

  useEffect(() => { dialog.current?.showModal(); }, []);
  useEffect(() => {
    let stale = false;
    setError('');
    api.preview(url).then((p) => {
      if (stale) return;
      setPreview(p); setName(p.title); setFolder(p.folder); setQuality(startQuality(p, settings?.quality ?? '1080'));
    }, (e: Error) => { if (!stale) setError(e.message); });
    return () => { stale = true; };
  }, [url, attempt]); // eslint-disable-line react-hooks/exhaustive-deps

  const save = async () => {
    setBusy(true);
    try {
      await api.addJob({ previewId: preview!.id, name, quality, folder });
      await refreshJobs();
      onStarted();
    } catch (e) { setError((e as Error).message); setBusy(false); }
  };

  const ext = quality === 'audio' ? '.m4a' : '.mp4';
  return (
    <dialog ref={dialog} className="save" aria-labelledby="save-title" onClose={onClose}>
      <div className={`save-head app-${app}`}><h2 id="save-title">Save from {appName}</h2><button className="text-button" onClick={() => dialog.current?.close()}>Cancel</button></div>
      <form className="save-body" onSubmit={(e) => { e.preventDefault(); void save(); }}>
        {!preview && !error && <p className="waiting" role="status"><span className="spinner" />Looking up the video. This can take a few seconds.</p>}
        {error && <div className="problem" role="alert"><span>{error}</span>{!preview && <button type="button" className="text-button" onClick={() => setAttempt(attempt + 1)}>Try again</button>}</div>}
        {preview && <>
          <div className="save-video">
            {preview.hasThumbnail && <img src={`/api/preview/${preview.id}/thumb`} alt="" onError={(e) => { e.currentTarget.hidden = true; }} />}
            <div><span className="quiet">Original title</span><strong>{preview.title}</strong><span className="quiet">{formatTime(preview.duration)}</span></div>
          </div>
          {preview.alreadySaved && <p className="notice">You already saved this as <Link to={`/watch/${preview.alreadySaved.id}`}>{preview.alreadySaved.title}</Link>. Saving again makes a second copy.</p>}
          {preview.count > 1 && <p className="notice">This post has {preview.count} items. Only the first one is saved.</p>}
          <label className="field">Name<span className="with-ext"><input value={name} placeholder={preview.title} onChange={(e) => setName(e.target.value)} /><span>{ext}</span></span></label>
          <fieldset><legend>Quality</legend><div className="qualities">{preview.qualities.map((q) => <button type="button" key={q.id} className="chip tall" aria-pressed={quality === q.id} onClick={() => setQuality(q.id)}><span>{q.label}</span>{q.size !== null && <small>{formatSize(q.size)}</small>}</button>)}</div></fieldset>
          <fieldset><legend>Subfolder in {appName}</legend><FolderPicker app={app} value={folder} onPick={setFolder} /></fieldset>
          <div className="path"><span className="quiet">It will be saved here</span><strong>Stash / {appName} / {folder} / {safeName(name, preview.title)}{ext}</strong></div>
          <button className={`button big app-${app}`} disabled={busy}>Save video</button>
        </>}
      </form>
    </dialog>
  );
}
