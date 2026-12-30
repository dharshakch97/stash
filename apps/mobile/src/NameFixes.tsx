import { fixedName } from '@stash/shared';
import { useState } from 'react';
import { StyleSheet, View } from 'react-native';
import Stash, { messageOf } from '../modules/stash-downloader/src';
import type { Library } from './library';
import { Button, C, LinkButton, T } from './ui';

/** Offers to rename files that were saved with codes such as &amp; in their names. */
export function NameFixes({ library }: { library: Library }) {
  const [hidden, setHidden] = useState(() => Stash.getSetting('nameFixes') === 'no');
  const [open, setOpen] = useState(false);
  const [busy, setBusy] = useState(false);
  const fixes = library.videos.flatMap((v) => { const to = fixedName(v.title); return to ? [{ v, to }] : []; });
  if (hidden || !fixes.length) return null;

  const rename = async () => {
    setBusy(true);
    const problems: string[] = [];
    // One at a time, so two files that want the same name do not clash.
    for (const { v, to } of fixes) await Stash.rename(v.uri, v.app, v.folder, to).catch((e) => problems.push(messageOf(e)));
    await library.refresh();
    library.setMessage(problems.length ? { text: problems.join(' '), bad: true } : { text: 'The names are fixed.', bad: false });
    setBusy(false);
  };

  return (
    <View style={s.box}>
      <T kind="bold">{fixes.length === 1 ? 'One saved file has' : `${fixes.length} saved files have`} codes such as &amp;amp; in the name</T>
      {open
        ? <>
            {fixes.map(({ v, to }) => <View key={v.uri}><T kind="quiet" style={{ textDecorationLine: 'line-through' }}>{v.title}</T><T>{to}</T></View>)}
            <T kind="quiet">No file is overwritten. If a name is taken, (2) is added.</T>
            <Button label={busy ? 'Renaming' : fixes.length === 1 ? 'Rename it' : 'Rename all'} disabled={busy} onPress={rename} />
          </>
        : <LinkButton label="Show the new names" onPress={() => setOpen(true)} />}
      <LinkButton label="Leave them as they are" disabled={busy} onPress={() => { setHidden(true); Stash.setSetting('nameFixes', 'no'); }} />
    </View>
  );
}

const s = StyleSheet.create({ box: { padding: 16, gap: 10, borderRadius: 14, backgroundColor: C.card } });
