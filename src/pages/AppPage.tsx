import { useState } from 'react';
import { Link, Navigate, useNavigate, useParams } from 'react-router-dom';
import { APPS } from '../../shared/types.ts';
import { api, formatSize, plural } from '../api.ts';
import { useView, VideoList, ViewSwitch } from '../components/VideoList.tsx';
import { useStore } from '../store.tsx';

export function AppPage() {
  const { app: id, folder } = useParams();
  const info = APPS.find((a) => a.id === id);
  if (!info) return <Navigate to="/" replace />;
  return <Inner key={`${id}/${folder ?? ''}`} info={info} folder={folder} />;
}

function Inner({ info, folder }: { info: (typeof APPS)[number]; folder?: string }) {
  const { library, query, act } = useStore();
  const navigate = useNavigate();
  const [view, setView] = useView();
  const [sort, setSort] = useState('newest');
  const [form, setForm] = useState<'new' | 'rename' | null>(null);
  const [name, setName] = useState('');

  const folders = library!.apps.find((a) => a.id === info.id)!.folders;
  const current = folders.find((f) => f.name === folder);
  if (folder && !current) return <Navigate to={`/app/${info.id}`} replace />;

  const mine = library!.videos.filter((v) => v.app === info.id);
  const q = query.trim().toLowerCase();
  const videos = mine
    .filter((v) => (!folder || v.folder === folder) && (!q || `${v.title} ${v.note}`.toLowerCase().includes(q)))
    .sort((a, b) => (sort === 'name' ? a.title.localeCompare(b.title) : sort === 'size' ? b.size - a.size : 0));
  const to = (f?: string) => `/app/${info.id}${f ? `/${encodeURIComponent(f)}` : ''}`;

  return (
    <div className="page">
      <div>
        <nav className="tabs" aria-label="Apps">{APPS.map((a) => <Link key={a.id} className={`app-${a.id}`} aria-current={a.id === info.id ? 'page' : undefined} to={`/app/${a.id}`}>{a.name}</Link>)}</nav>
        <div className={`sheet app-${info.id}`}>
          <section className="sheet-head">
            <div className="sheet-title"><h1>{info.name}</h1><span>{plural(mine.length, 'video')}, {formatSize(mine.reduce((n, v) => n + v.size, 0))}</span></div>
            <div className="subfolders">
              <Link className="subfolder" aria-current={!folder ? 'page' : undefined} to={to()}><strong>All</strong><span>{plural(mine.length, 'video')}</span></Link>
              {folders.map((f) => <Link key={f.name} className="subfolder" aria-current={f.name === folder ? 'page' : undefined} to={to(f.name)}><strong>{f.name}</strong><span>{plural(mine.filter((v) => v.folder === f.name).length, 'video')}</span></Link>)}
              <button className="subfolder add" onClick={() => { setForm('new'); setName(''); }}>New subfolder</button>
            </div>
            {form && (
              <form className="folder-form" onSubmit={async (e) => {
                e.preventDefault();
                let made = '';
                const ok = await act(async () => { made = (form === 'new' ? await api.createFolder(info.id, name) : await api.renameFolder(info.id, folder!, name)).name; });
                if (ok) navigate(to(made));
              }}>
                <input autoFocus required aria-label="Subfolder name" placeholder="Folder name" value={name} onChange={(e) => setName(e.target.value)} />
                <button className="button dark">{form === 'new' ? 'Create' : 'Rename'}</button>
                <button type="button" className="text-button" onClick={() => setForm(null)}>Cancel</button>
              </form>
            )}
          </section>
          <section className="sheet-body">
            <div className="section-head">
              <h2>{folder ?? 'All videos'}</h2>
              <div className="row">
                {current && !current.isDefault && <>
                  <button className="text-button" onClick={() => { setForm('rename'); setName(current.name); }}>Rename</button>
                  <button className="text-button danger" onClick={async () => { if (await act(() => api.deleteFolder(info.id, current.name))) navigate(to()); }}>Delete</button>
                </>}
                <select aria-label="Sort by" value={sort} onChange={(e) => setSort(e.target.value)}><option value="newest">Newest first</option><option value="name">By name</option><option value="size">Largest first</option></select>
                <ViewSwitch view={view} onChange={setView} />
              </div>
            </div>
            {videos.length ? <VideoList videos={videos} view={view} /> : <p className="empty">{q ? 'No video here matches that search.' : 'No videos here yet.'}</p>}
          </section>
        </div>
      </div>
    </div>
  );
}
