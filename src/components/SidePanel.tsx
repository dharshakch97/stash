import { useState } from 'react';
import { NavLink } from 'react-router-dom';
import { APPS, type AppId } from '../../shared/types.ts';
import { api } from '../api.ts';
import { useStore } from '../store.tsx';
import { Icon } from './Icon.tsx';

export function SidePanel({ onClose }: { onClose: () => void }) {
  const { library, act } = useStore();
  const [adding, setAdding] = useState(false);
  const [name, setName] = useState('');
  const [app, setApp] = useState<AppId>('youtube');
  const count = (id: AppId, folder?: string) => library!.videos.filter((v) => v.app === id && (!folder || v.folder === folder)).length;

  if (!library) return null;
  return (
    <nav className="panel" aria-label="Folders">
      <div className="panel-head"><button className="icon-button" aria-label="Close the folder menu" onClick={onClose}><Icon name="close" /></button><span>Your folders</span></div>
      {adding ? (
        <form className="new-folder" onSubmit={async (e) => {
          e.preventDefault();
          if (await act(() => api.createFolder(app, name))) { setAdding(false); setName(''); }
        }}>
          <label>Folder name<input autoFocus required value={name} placeholder="For example, Recipes" onChange={(e) => setName(e.target.value)} /></label>
          <label>Inside<select value={app} onChange={(e) => setApp(e.target.value as AppId)}>{APPS.map((a) => <option key={a.id} value={a.id}>{a.name}</option>)}</select></label>
          <div className="row"><button className="button dark">Create</button><button type="button" className="text-button" onClick={() => setAdding(false)}>Cancel</button></div>
        </form>
      ) : <button className="button dashed" onClick={() => setAdding(true)}>New subfolder</button>}
      {library.apps.map((a) => (
        <section key={a.id}>
          <NavLink className="panel-app" end to={`/app/${a.id}`}><span className={`dot app-${a.id}`} /><span>{APPS.find((i) => i.id === a.id)!.name}</span><span>{count(a.id)}</span></NavLink>
          {a.folders.map((f) => <NavLink key={f.name} className="panel-folder" to={`/app/${a.id}/${encodeURIComponent(f.name)}`}><span>{f.name}</span><span>{count(a.id, f.name)}</span></NavLink>)}
        </section>
      ))}
    </nav>
  );
}
