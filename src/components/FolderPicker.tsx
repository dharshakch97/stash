import { useState } from 'react';
import type { AppId } from '../../shared/types.ts';
import { api } from '../api.ts';
import { useStore } from '../store.tsx';

/** Choose one of an app's subfolders, or make a new one and choose that. */
export function FolderPicker({ app, value, onPick }: { app: AppId; value: string; onPick: (folder: string) => void }) {
  const { library, refresh } = useStore();
  const [adding, setAdding] = useState(false);
  const [name, setName] = useState('');
  const [error, setError] = useState('');
  const folders = library!.apps.find((a) => a.id === app)!.folders;

  const create = async () => {
    try {
      const made = await api.createFolder(app, name);
      await refresh();
      setAdding(false); setName(''); setError('');
      onPick(made.name);
    } catch (e) { setError((e as Error).message); }
  };
  return (
    <>
      <div className="chips">
        {folders.map((f) => <button type="button" key={f.name} className="chip" aria-pressed={value === f.name} onClick={() => onPick(f.name)}>{f.name}</button>)}
        {adding
          ? <span className="chip-form"><input autoFocus aria-label="New subfolder name" placeholder="Folder name" value={name} onChange={(e) => setName(e.target.value)} onKeyDown={(e) => { if (e.key === 'Enter') { e.preventDefault(); void create(); } }} /><button type="button" className="button dark" onClick={create}>Create</button></span>
          : <button type="button" className="chip dashed" onClick={() => setAdding(true)}>New subfolder</button>}
      </div>
      {error && <p className="field-error" role="alert">{error}</p>}
    </>
  );
}
