import { useEffect, useRef, useState } from 'react';
import { Link, useNavigate, useParams } from 'react-router-dom';
import { APPS, type Video } from '@stash/shared';
import { api, formatSize, formatTime } from '../api.ts';
import { FolderPicker } from '../components/FolderPicker.tsx';
import { Picture } from '../components/VideoList.tsx';
import { useStore } from '../store.tsx';

export function Watch() {
  const { id } = useParams();
  const { library } = useStore();
  const video = library!.videos.find((v) => v.id === Number(id));
  if (!video) return <div className="page"><p className="empty">That video is no longer in your Stash folder. It may have been deleted or moved out. <Link to="/">Go to your videos</Link></p></div>;
  return <Player key={video.id} video={video} />;
}

function Player({ video }: { video: Video }) {
  const { library, act, refresh } = useStore();
  const navigate = useNavigate();
  const [panel, setPanel] = useState<'move' | 'rename' | 'delete' | null>(null);
  const [title, setTitle] = useState(video.title);
  const [note, setNote] = useState(video.note);
  const [noteState, setNoteState] = useState('');
  const [cannotPlay, setCannotPlay] = useState(false);
  const media = useRef<HTMLVideoElement>(null);
  const saved = useRef(video.position);
  const appName = APPS.find((a) => a.id === video.app)!.name;
  const more = library!.videos.filter((v) => v.app === video.app && v.folder === video.folder && v.id !== video.id).slice(0, 5);

  const keepPlace = (force = false) => {
    const el = media.current;
    if (!el || !el.duration) return;
    // Near the end counts as finished, so the next play starts from the beginning.
    const at = el.currentTime > el.duration * 0.95 ? 0 : el.currentTime;
    if (!force && Math.abs(at - saved.current) < 5) return;
    if (at === saved.current) return;
    saved.current = at;
    api.updateVideo(video.id, { position: at }).catch(() => {});
  };
  useEffect(() => () => { void refresh(); }, [refresh]);

  const saveNote = async () => {
    if (note === video.note) return;
    if (await act(() => api.updateVideo(video.id, { note }))) setNoteState('Saved');
  };

  const player = {
    ref: media, controls: true, src: `/api/videos/${video.id}/file`,
    onLoadedMetadata: () => { if (video.position > 0 && media.current) media.current.currentTime = video.position; },
    onTimeUpdate: () => keepPlace(), onPause: () => keepPlace(true), onError: () => setCannotPlay(true),
  };
  const toggle = (p: typeof panel) => () => setPanel(panel === p ? null : p);

  return (
    <div className="page watch">
      <div className="watch-main">
        <Link className={`button back app-${video.app}`} to={`/app/${video.app}/${encodeURIComponent(video.folder)}`}>Back to {video.folder}</Link>
        {video.isAudio
          ? <div className={`audio app-${video.app}`}><audio {...player} ref={media as never} /></div>
          : <video {...player} playsInline poster={video.position ? undefined : `/api/videos/${video.id}/thumb?v=${video.size}`} />}
        {cannotPlay && <p className="notice">Your browser cannot play this file. Open it from your Stash folder in another player.</p>}
        <div><h1>{video.title}</h1><p className="quiet">In {appName}, {video.folder}. {[formatSize(video.size), video.type, video.quality].filter(Boolean).join(', ')}.</p></div>
        <div className="row actions">
          {!library!.inDocker && <button className="button dark" onClick={() => act(() => api.showVideo(video.id))}>Show in Finder</button>}
          <button className="button" aria-expanded={panel === 'move'} onClick={toggle('move')}>Move to folder</button>
          <button className="button" aria-expanded={panel === 'rename'} onClick={toggle('rename')}>Rename</button>
          {video.sourceUrl && <a className="button" href={video.sourceUrl} target="_blank" rel="noreferrer">Open original</a>}
          <button className="text-button danger" aria-expanded={panel === 'delete'} onClick={toggle('delete')}>Delete</button>
        </div>
        {panel === 'move' && <section className="box"><h2>Move to a subfolder in {appName}</h2><FolderPicker app={video.app} value={video.folder} onPick={(folder) => { if (folder !== video.folder) void act(() => api.updateVideo(video.id, { folder })); }} /></section>}
        {panel === 'rename' && (
          <form className="box" onSubmit={async (e) => { e.preventDefault(); if (await act(() => api.updateVideo(video.id, { title }))) setPanel(null); }}>
            <label className="field">Name<input autoFocus required value={title} onChange={(e) => setTitle(e.target.value)} /></label>
            <div className="row"><button className="button dark">Rename</button></div>
          </form>
        )}
        {panel === 'delete' && (
          <section className="box" role="alertdialog" aria-label="Delete this video">
            <p>This removes <strong>{video.file}</strong> from your computer. It cannot be undone.</p>
            <div className="row"><button className="button red" onClick={async () => { if (await act(() => api.deleteVideo(video.id))) navigate(`/app/${video.app}`); }}>Delete video</button><button className="text-button" onClick={() => setPanel(null)}>Keep it</button></div>
          </section>
        )}
      </div>
      <aside>
        {more.length > 0 && <section><h2>More in {video.folder}</h2>{more.map((v) => <Link key={v.id} className="more" to={`/watch/${v.id}`}><Picture video={{ ...v, duration: null }} /><span><strong>{v.title}</strong><span className="quiet">{formatTime(v.duration)}</span></span></Link>)}</section>}
        <section><label htmlFor="note"><h2>Your note</h2></label><textarea id="note" rows={5} value={note} placeholder="Anything you want to remember about this video" onChange={(e) => { setNote(e.target.value); setNoteState(''); }} onBlur={saveNote} /><span className="quiet" role="status">{noteState}</span></section>
      </aside>
    </div>
  );
}
