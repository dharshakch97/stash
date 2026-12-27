import { useState } from 'react';
import { Link } from 'react-router-dom';
import { APPS, type Video } from '../../shared/types.ts';
import { formatSize, formatTime } from '../api.ts';
import { Icon } from './Icon.tsx';

type View = 'grid' | 'names' | 'details';
const VIEWS: { id: View; label: string }[] = [{ id: 'grid', label: 'Grid' }, { id: 'names', label: 'Names' }, { id: 'details', label: 'Details' }];

/** The chosen view is remembered in this browser. */
export function useView(): [View, (v: View) => void] {
  const [view, setView] = useState<View>(() => {
    try { const v = localStorage.getItem('view'); return VIEWS.some((x) => x.id === v) ? (v as View) : 'grid'; } catch { return 'grid'; }
  });
  return [view, (v) => { setView(v); try { localStorage.setItem('view', v); } catch { /* private window */ } }];
}

export function ViewSwitch({ view, onChange }: { view: View; onChange: (v: View) => void }) {
  return (
    <div className="switch" role="group" aria-label="How to show videos">
      {VIEWS.map((v) => <button key={v.id} aria-pressed={view === v.id} aria-label={v.label} onClick={() => onChange(v.id)}><Icon name={v.id} size={18} /><span>{v.label}</span></button>)}
    </div>
  );
}

export function Picture({ video }: { video: Video }) {
  const [failed, setFailed] = useState(false);
  return (
    <span className="picture">
      {failed || video.isAudio
        ? <span className={`no-picture app-${video.app}`}><Icon name={video.isAudio ? 'music' : 'grid'} size={34} /></span>
        : <img src={`/api/videos/${video.id}/thumb?v=${video.size}`} alt="" loading="lazy" onError={() => setFailed(true)} />}
      {video.duration && <span className="time">{formatTime(video.duration)}</span>}
    </span>
  );
}

export function VideoList({ videos, view, showApp = false }: { videos: Video[]; view: View; showApp?: boolean }) {
  const where = (v: Video) => (showApp ? `${APPS.find((a) => a.id === v.app)!.name}, ${v.folder}` : v.folder);
  if (view === 'grid') {
    return (
      <div className="grid">
        {videos.map((v) => <Link key={v.id} className="card" to={`/watch/${v.id}`}><Picture video={v} /><span className="card-title">{v.title}</span><span className="card-where"><span className={`dot small app-${v.app}`} />{where(v)}</span></Link>)}
      </div>
    );
  }
  if (view === 'names') {
    return <div className="names">{videos.map((v) => <Link key={v.id} to={`/watch/${v.id}`}><span className={`dot small app-${v.app}`} /><span>{v.file}</span></Link>)}</div>;
  }
  return (
    <div className="details">
      <table>
        <thead><tr><th scope="col">File name</th><th scope="col" className="num">Size</th><th scope="col">Type</th><th scope="col">Quality</th></tr></thead>
        <tbody>{videos.map((v) => <tr key={v.id}><th scope="row"><Link to={`/watch/${v.id}`}><span className={`dot small app-${v.app}`} /><span>{v.title}</span></Link></th><td className="num">{formatSize(v.size)}</td><td>{v.type}</td><td>{v.quality}</td></tr>)}</tbody>
      </table>
    </div>
  );
}
