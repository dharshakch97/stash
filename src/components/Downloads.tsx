import { Link } from 'react-router-dom';
import type { Job } from '../../shared/types.ts';
import { api } from '../api.ts';
import { isActive, useStore } from '../store.tsx';

const STATUS: Record<Job['status'], string> = { queued: 'Waiting', downloading: '', finishing: 'Finishing', done: 'Saved', failed: 'Not saved', cancelled: 'Stopped' };

export function Downloads() {
  const { jobs, refreshJobs, act } = useStore();
  if (!jobs.length) return null;
  const then = (fn: () => Promise<unknown>) => () => void act(async () => { await fn(); await refreshJobs(); });
  return (
    <section className="downloads" aria-label="Downloads">
      {jobs.map((j) => (
        <div key={j.id} className="download">
          <div className="download-line">
            <span className={`dot small app-${j.app}`} />
            <strong>{j.status === 'done' && j.videoId ? <Link to={`/watch/${j.videoId}`}>{j.name}</Link> : j.name}</strong>
            <span className="quiet">{j.status === 'downloading' ? `${Math.round(j.progress)}%` : STATUS[j.status]}</span>
            {j.status === 'failed' && <button className="text-button" onClick={then(() => api.retryJob(j.id))}>Try again</button>}
            <button className="text-button" onClick={then(() => api.removeJob(j.id))}>{isActive(j) ? 'Cancel' : 'Clear'}</button>
          </div>
          {isActive(j) && <progress className={`app-${j.app}`} max={100} value={j.progress} aria-label={`${j.name}, download progress`} />}
          {j.error && <p className="field-error">{j.error}</p>}
        </div>
      ))}
    </section>
  );
}
