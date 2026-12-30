import { useEffect, useRef, useState } from 'react';
import { Link } from 'react-router-dom';
import { APPS, extensionOf, isAudioChoice, safeName, startQuality, type AppId, type Preview } from '@stash/shared';
import { api, formatSize, formatTime } from '../api.ts';
import { useStore } from '../store.tsx';
import { FolderPicker } from './FolderPicker.tsx';

/** A subfolder chosen by hand is offered again next time. Kept in this browser. */
const lastFolder = {
  get: (app: AppId) => { try { return localStorage.getItem(`folder.${app}`) ?? ''; } catch { return ''; } },
  set: (app: AppId, folder: string) => { try { localStorage.setItem(`folder.${app}`, folder); } catch { /* private window */ } },
};

export function SaveDialog({ url, app, onClose, onStarted }: { url: string; app: AppId; onClose: () => void; onStarted: () => void }) {
  const { settings, setSettings, library, refreshJobs } = useStore();
  const usual = settings?.quality ?? '1080';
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
      setPreview(p); setName(p.title); setQuality(startQuality(p.qualities, usual));
      const last = lastFolder.get(app);
      setFolder(library?.apps.find((a) => a.id === app)?.folders.some((f) => f.name === last) ? last : p.folder);
    }, (e: Error) => { if (!stale) setError(e.message); });
    return () => { stale = true; };
  }, [url, attempt]); // eslint-disable-line react-hooks/exhaustive-deps

  const save = async () => {
    setBusy(true);
    try {
      await api.addJob({ previewId: preview!.id, name, quality, folder });
      // Remember only what was changed by hand, so a video without 1080p does not lower the usual quality.
      if (quality !== startQuality(preview!.qualities, usual)) api.saveSettings({ quality: quality === 'best' ? '1080' : quality }).then(setSettings, () => {});
      lastFolder.set(app, folder === preview!.folder ? '' : folder);
      await refreshJobs();
      onStarted();
    } catch (e) { setError((e as Error).message); setBusy(false); }
  };

  const ext = extensionOf(quality);
  const audio = isAudioChoice(quality);
  return (
    <dialog ref={dialog} className="save" aria-labelledby="save-title" onClose={onClose}>
      <div className={`save-head app-${app}`}><h2 id="save-title">Save from {appName}</h2><button className="text-button" onClick={() => dialog.current?.close()}>Cancel</button></div>
      <form className="save-body" onSubmit={(e) => { e.preventDefault(); void save(); }}>
        {!preview && <div className="save-video">
          <span className={`looking app-${app}`}>{!error && <span className="spinner" />}</span>
          <div role="status"><strong>{error ? 'Could not look up the video' : 'Looking up the video'}</strong><span className="quiet link">{url.replace(/^https?:\/\/(www\.)?/, '')}</span></div>
        </div>}
        {!preview && !error && <div className="outline" aria-hidden="true">
          {([['Name', 1], ['Video', 4], ['Audio', 2], [`Subfolder in ${appName}`, 3]] as const).map(([title, boxes]) => <div key={title}><span>{title}</span><div className={boxes === 1 ? undefined : 'boxes'}>{Array.from({ length: boxes }, (_, n) => <i key={n} />)}</div></div>)}
        </div>}
        {error && <div className="problem" role="alert"><span>{error}</span>{!preview && <button type="button" className="text-button" onClick={() => setAttempt(attempt + 1)}>Try again</button>}</div>}
        {preview && <>
          <div className="save-video">
            {preview.hasThumbnail && <img src={`/api/preview/${preview.id}/thumb`} alt="" onError={(e) => { e.currentTarget.hidden = true; }} />}
            <div><span className="quiet">Original title</span><strong>{preview.title}</strong><span className="quiet">{formatTime(preview.duration)}</span></div>
          </div>
          {preview.alreadySaved && <p className="notice">You already saved this as <Link to={`/watch/${preview.alreadySaved.id}`}>{preview.alreadySaved.title}</Link>. Saving again makes a second copy.</p>}
          {preview.count > 1 && <p className="notice">This post has {preview.count} items. Only the first one is saved.</p>}
          <label className="field">Name<span className="with-ext"><input value={name} placeholder={preview.title} onChange={(e) => setName(e.target.value)} /><span>{ext}</span></span></label>
          {([['Video', false], ['Audio', true]] as const).map(([title, sound]) => {
            const choices = preview.qualities.filter((q) => isAudioChoice(q.id) === sound);
            return choices.length > 0 && <fieldset key={title}><legend>{title}</legend><div className="qualities">{choices.map((q) => <button type="button" key={q.id} className="chip tall" aria-pressed={quality === q.id} onClick={() => setQuality(q.id)}><span>{q.label}</span>{q.size !== null && <small>About {formatSize(q.size)}</small>}</button>)}</div></fieldset>;
          })}
          <fieldset><legend>Subfolder in {appName}</legend><FolderPicker app={app} value={folder} onPick={setFolder} /></fieldset>
          <div className="path"><span className="quiet">It will be saved here</span><strong>Stash / {appName} / {folder} / {safeName(name, preview.title)}{ext}</strong></div>
          <button className={`button big app-${app}`} disabled={busy}>{audio ? 'Save audio' : 'Save video'}</button>
        </>}
      </form>
    </dialog>
  );
}
