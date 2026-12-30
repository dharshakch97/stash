import { APPS, safeName, type AppId } from '@stash/shared';
import { useState } from 'react';
import { Pressable, ScrollView, StyleSheet, TextInput, View } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import Stash, { messageOf } from '../modules/stash-downloader/src';
import type { Library } from './library';
import { Button, C, Dot, field, IconButton, LinkButton, T } from './ui';

export function Menu({ library, onClose, onOpen }: { library: Library; onClose: () => void; onOpen: (app: AppId, folder?: string) => void }) {
  const { top, bottom } = useSafeAreaInsets();
  const [adding, setAdding] = useState(false);
  const [name, setName] = useState('');
  const [app, setApp] = useState<AppId>('youtube');
  const [error, setError] = useState('');
  const count = (id: AppId, folder?: string) => library.videos.filter((v) => v.id === id && (!folder || v.folder === folder)).length;

  const create = async () => {
    const clean = safeName(name);
    if (!clean) return setError('Give the subfolder a name.');
    try {
      await Stash.createFolder(APPS.find((a) => a.id === app)!.name, clean);
      await library.refresh();
      setAdding(false); setName(''); setError('');
    } catch (e) { setError(messageOf(e)); }
  };

  return (
    <View style={StyleSheet.absoluteFill} accessibilityViewIsModal>
      <Pressable style={s.scrim} accessibilityLabel="Close the folder menu" onPress={onClose} />
      <View style={[s.panel, { paddingTop: top + 10 }]}>
        <View style={s.head}><IconButton name="close" label="Close the folder menu" onPress={onClose} /><T kind="heading">Your folders</T></View>
        <ScrollView contentContainerStyle={{ paddingBottom: 24 + bottom, gap: 18 }} keyboardShouldPersistTaps="handled">
          {adding
            ? <View style={s.form}>
                <T kind="semi">Folder name</T>
                <TextInput autoFocus style={field} accessibilityLabel="Folder name" placeholder="For example, Recipes" placeholderTextColor="#5d6776" value={name} onChangeText={setName} onSubmitEditing={create} />
                <T kind="semi">Inside</T>
                <View style={s.choices}>{APPS.map((a) => <Pressable key={a.id} accessibilityRole="button" accessibilityState={{ selected: a.id === app }} onPress={() => setApp(a.id)} style={[s.chip, a.id === app && s.chosen]}><T kind="bold" style={{ fontSize: 15, color: a.id === app ? '#fff' : C.ink }}>{a.name}</T></Pressable>)}</View>
                {!!error && <T kind="error">{error}</T>}
                <Button label="Create" onPress={create} />
                <LinkButton label="Cancel" onPress={() => { setAdding(false); setError(''); }} />
              </View>
            : <Button look="dashed" label="New subfolder" onPress={() => setAdding(true)} />}
          {library.apps.map((a) => (
            <View key={a.id}>
              <Pressable accessibilityRole="button" style={s.app} onPress={() => onOpen(a.id)}><Dot app={a.id} size={20} /><T kind="bold" style={s.appName}>{a.name}</T><T kind="semi" style={s.count}>{count(a.id)}</T></Pressable>
              {a.folders.map((f) => <Pressable key={f} accessibilityRole="button" style={s.folder} onPress={() => onOpen(a.id, f)}><T style={s.grow}>{f}</T><T style={s.count}>{count(a.id, f)}</T></Pressable>)}
            </View>
          ))}
        </ScrollView>
      </View>
    </View>
  );
}

const s = StyleSheet.create({
  scrim: { ...StyleSheet.absoluteFill, backgroundColor: 'rgba(20,23,28,.55)' },
  panel: { width: 318, maxWidth: '86%', height: '100%', paddingHorizontal: 16, backgroundColor: C.card },
  head: { flexDirection: 'row', alignItems: 'center', gap: 6, marginLeft: -4, marginBottom: 10 },
  form: { gap: 10, padding: 14, borderRadius: 14, backgroundColor: C.ground },
  choices: { flexDirection: 'row', flexWrap: 'wrap', gap: 8 },
  chip: { minHeight: 44, paddingHorizontal: 12, justifyContent: 'center', borderWidth: 2, borderColor: C.edge, borderRadius: 12, backgroundColor: C.card },
  chosen: { backgroundColor: C.ink, borderColor: C.ink },
  app: { minHeight: 46, flexDirection: 'row', alignItems: 'center', gap: 12, paddingHorizontal: 10 },
  appName: { flex: 1, fontSize: 18, lineHeight: 24 },
  folder: { minHeight: 44, flexDirection: 'row', alignItems: 'center', gap: 12, paddingLeft: 42, paddingRight: 10 },
  grow: { flex: 1 },
  count: { color: C.quiet },
});
