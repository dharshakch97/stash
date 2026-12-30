import { useState } from 'react';
import { fixedName } from '@stash/shared';
import { api } from '../api.ts';
import { useStore } from '../store.tsx';

const KEY = 'nameFixes';
const read = () => { try { return localStorage.getItem(KEY); } catch { return null; } };

/** Offers to rename files that were saved with codes such as &amp; in their names. Notes stay with the files. */
export function NameFixes() {
  const { library, act } = useStore();
  const [hidden, setHidden] = useState(() => read() === 'no');
  const [busy, setBusy] = useState(false);
  const fixes = library!.videos.flatMap((v) => { const to = fixedName(v.title); return to ? [{ v, to }] : []; });
  if (hidden || !fixes.length) return null;

  const rename = async () => {
    setBusy(true);
    // One at a time, so two files that want the same name do not clash.
    await act(async () => { for (const { v, to } of fixes) await api.updateVideo(v.id, { title: to }); });
    setBusy(false);
  };
  const hide = () => { setHidden(true); try { localStorage.setItem(KEY, 'no'); } catch { /* private window */ } };

  return (
    <section className="name-fixes">
      <details>
        <summary>{fixes.length === 1 ? 'One saved file has' : `${fixes.length} saved files have`} codes such as &amp;amp; in the name</summary>
        <ul>{fixes.map(({ v, to }) => <li key={v.id}><s>{v.title}</s><span>{to}</span></li>)}</ul>
        <p className="quiet">No file is overwritten. If a name is taken, (2) is added. Notes are kept.</p>
        <button className="button" disabled={busy} onClick={rename}>{busy ? 'Renaming' : fixes.length === 1 ? 'Rename it' : 'Rename all'}</button>
        <button className="text-button" disabled={busy} onClick={hide}>Leave them as they are</button>
      </details>
    </section>
  );
}
