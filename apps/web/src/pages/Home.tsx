import { useState } from 'react';
import { APPS, matchLink, type AppId } from '@stash/shared';
import { Downloads } from '../components/Downloads.tsx';
import { NameFixes } from '../components/NameFixes.tsx';
import { SaveDialog } from '../components/SaveDialog.tsx';
import { useView, VideoList, ViewSwitch } from '../components/VideoList.tsx';
import { useStore } from '../store.tsx';

const RECENT = 40;

export function Home() {
  const { library, query } = useStore();
  const [url, setUrl] = useState('');
  const [problem, setProblem] = useState('');
  const [saving, setSaving] = useState<{ url: string; app: AppId } | null>(null);
  const [view, setView] = useView();

  const link = matchLink(url);
  const app = link.app === 'threads' ? null : link.app;
  const label = link.app === 'threads' ? 'Threads' : APPS.find((a) => a.id === app)?.name ?? 'Link';

  const q = query.trim().toLowerCase();
  const all = library!.videos;
  const videos = q ? all.filter((v) => `${v.title} ${v.folder} ${v.note}`.toLowerCase().includes(q)) : all.slice(0, RECENT);

  return (
    <div className="page">
      <section className="paste">
        <h1>Paste a link. Keep the video.</h1>
        <form className={`paste-bar app-${app ?? 'none'}`} onSubmit={(e) => {
          e.preventDefault();
          if (link.ok) { setProblem(''); setSaving({ url: link.url, app: link.app }); } else setProblem(link.reason);
        }}>
          <span className="paste-app" role="status">{label}</span>
          <input aria-label="Video link" placeholder="Paste a YouTube, Instagram or X link" autoComplete="off" spellCheck={false} value={url} onChange={(e) => { setUrl(e.target.value); setProblem(''); }} />
          <button>Save video</button>
        </form>
        {problem && <p className="field-error" role="alert">{problem}</p>}
      </section>
      <Downloads />
      <NameFixes />
      <section className="recent">
        <div className="section-head"><h2>{q ? 'Search results' : 'Recently saved'}</h2>{all.length > 0 && <ViewSwitch view={view} onChange={setView} />}</div>
        {videos.length > 0 ? <VideoList videos={videos} view={view} showApp />
          : <p className="empty">{q ? 'No saved video matches that. Try a shorter word.' : `Nothing here yet. Paste a link above and the video is saved in ${library!.root}`}</p>}
      </section>
      {saving && <SaveDialog {...saving} onClose={() => setSaving(null)} onStarted={() => { setSaving(null); setUrl(''); }} />}
    </div>
  );
}
