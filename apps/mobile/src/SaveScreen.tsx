import { extensionOf, isAudioChoice, safeName, startQuality, type Found } from '@stash/shared';
import { useEffect, useRef, useState, type ComponentRef } from 'react';
import { ActivityIndicator, Image, Keyboard, KeyboardAvoidingView, Pressable, ScrollView, StyleSheet, TextInput, View } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import Stash from '../modules/stash-downloader/src';
import { formatSize, formatTime, type Library } from './library';
import { lookUp, type Choice, type Link } from './save';
import { AppFill, Button, C, field, FONT, Icon, LinkButton, T } from './ui';

/** The last quality chosen by hand. */
export const usualQuality = () => Stash.getSetting('quality') || '1080';

export function Save({ link, library, onCancel, onSave }: { link: Link; library: Library; onCancel: () => void; onSave: (c: Choice) => void }) {
  const { top, bottom } = useSafeAreaInsets();
  const app = library.apps.find((a) => a.id === link.app)!;
  const [usual] = useState(usualQuality);
  const [found, setFound] = useState<Found | null>(null);
  const [error, setError] = useState('');
  const [attempt, setAttempt] = useState(0);
  const [name, setName] = useState('');
  const [quality, setQuality] = useState('');
  const [folder, setFolder] = useState('');
  const page = useRef<ComponentRef<typeof ScrollView>>(null);
  const [adding, setAdding] = useState<string | null>(null);

  useEffect(() => {
    let stale = false;
    setError('');
    const job = lookUp(link);
    job.found.then((f) => {
      if (stale) return;
      setFound(f); setName(f.title); setQuality(startQuality(f.qualities, usual));
      const last = Stash.getSetting(`folder.${link.app}`);
      setFolder(app.folders.includes(last) ? last : f.folder);
    }, (e: Error) => { if (!stale) setError(e.message); });
    return () => { stale = true; job.cancel(); };
  }, [link, attempt]);

  // The new subfolder box is at the bottom, where the keyboard opens.
  useEffect(() => {
    if (adding === null) return;
    const sub = Keyboard.addListener('keyboardDidShow', () => setTimeout(() => page.current?.scrollToEnd(), 100));
    return () => sub.remove();
  }, [adding === null]);

  const audio = isAudioChoice(quality);
  const ext = extensionOf(quality);
  const target = adding === null ? folder : safeName(adding);
  const save = () => {
    if (!target) return setError('Give the subfolder a name.');
    // Remember only what was changed by hand, so a video without 1080p does not lower the usual quality.
    if (quality !== startQuality(found!.qualities, usual)) Stash.setSetting('quality', quality === 'best' ? '1080' : quality);
    Stash.setSetting(`folder.${link.app}`, target === found!.folder ? '' : target);
    onSave({ name: safeName(name, found!.title), quality, folder: target });
  };

  return (
    <KeyboardAvoidingView behavior="padding" style={{ flex: 1, backgroundColor: C.card }}>
      <AppFill app={link.app} style={[s.head, { paddingTop: top + 12 }]}>
        <T kind="heading" style={s.title}>Save from {app.name}</T>
        <Pressable accessibilityRole="button" onPress={onCancel} style={s.cancel}><T kind="bold" style={{ color: '#fff', textDecorationLine: 'underline' }}>Cancel</T></Pressable>
      </AppFill>
      <ScrollView ref={page} contentContainerStyle={s.page} keyboardShouldPersistTaps="handled">
        {!found && !error && <View style={s.waiting}><ActivityIndicator color={C.ink} /><T style={{ flex: 1 }} accessibilityLiveRegion="polite">Looking up the video. This can take a few seconds.</T></View>}
        {!found && !!error && <><T kind="error" accessibilityLiveRegion="polite">{error}</T><LinkButton label="Try again" onPress={() => setAttempt(attempt + 1)} /></>}
        {found && <>
          <View style={s.video}>
            <View style={s.picture}>
              <AppFill app={link.app} style={s.noPicture}><Icon name={audio ? 'music' : 'grid'} size={28} colour="#fff" /></AppFill>
              {found.thumbUrl && <Image source={{ uri: found.thumbUrl }} style={StyleSheet.absoluteFill} resizeMode="cover" />}
            </View>
            <View style={{ flex: 1 }}><T kind="bold" numberOfLines={3}>{found.title}</T>{found.duration !== null && <T kind="quiet">{formatTime(found.duration)}</T>}</View>
          </View>
          {found.count > 1 && <T kind="quiet">This post has {found.count} items. Only the first one is saved.</T>}
          <View style={s.group}>
            <T kind="bold">Name</T>
            <View style={[field, s.name]}><TextInput style={s.nameInput} accessibilityLabel="Name" placeholder={found.title} placeholderTextColor="#5d6776" value={name} onChangeText={setName} /><T kind="semi" style={{ color: C.quiet }}>{ext}</T></View>
          </View>
          {([['Video', false], ['Audio', true]] as const).map(([title, sound]) => {
            const choices = found.qualities.filter((q) => isAudioChoice(q.id) === sound);
            return choices.length > 0 && (
              <View key={title} style={s.group}>
                <T kind="bold">{title}</T>
                <View style={s.wrap}>{choices.map((q) => {
                  const on = q.id === quality, colour = on ? '#fff' : C.ink;
                  return <Pressable key={q.id} accessibilityRole="button" accessibilityState={{ selected: on }} accessibilityLabel={q.size === null ? q.label : `${q.label}, about ${formatSize(q.size)}`} onPress={() => setQuality(q.id)} style={[s.chip, s.half, on && s.chosen]}><T kind="bold" style={{ color: colour }}>{q.label}</T>{q.size !== null && <T style={{ fontSize: 14, color: colour }}>~{formatSize(q.size)}</T>}</Pressable>;
                })}</View>
              </View>
            );
          })}
          <View style={s.group}>
            <T kind="bold">Subfolder in {app.name}</T>
            <View style={s.wrap}>
              {[...new Set([...app.folders, found.folder])].map((f) => { const on = adding === null && f === folder; return <Pressable key={f} accessibilityRole="button" accessibilityState={{ selected: on }} onPress={() => { setFolder(f); setAdding(null); setError(''); }} style={[s.chip, on && s.chosen]}><T kind="bold" style={{ color: on ? '#fff' : C.ink }}>{f}</T></Pressable>; })}
              <Pressable accessibilityRole="button" accessibilityState={{ selected: adding !== null }} onPress={() => setAdding(adding ?? '')} style={[s.chip, s.dashed, adding !== null && s.chosen]}><T kind="bold" style={{ color: adding === null ? C.ink : '#fff' }}>New subfolder</T></Pressable>
            </View>
            {adding !== null && <TextInput autoFocus style={field} accessibilityLabel="Folder name" placeholder="For example, Recipes" placeholderTextColor="#5d6776" value={adding} onChangeText={(t) => { setAdding(t); setError(''); }} />}
          </View>
          <View style={s.path}><T kind="quiet">It will be saved here</T><T kind="bold">Stash / {app.name} / {target || '…'} / {safeName(name, found.title)}{ext}</T></View>
          {!!error && <T kind="error" accessibilityLiveRegion="polite">{error}</T>}
        </>}
      </ScrollView>
      {found && <View style={[s.foot, { paddingBottom: bottom + 14 }]}><Button app={link.app} label={audio ? 'Save audio' : 'Save video'} onPress={save} /></View>}
    </KeyboardAvoidingView>
  );
}

const s = StyleSheet.create({
  head: { flexDirection: 'row', alignItems: 'center', paddingHorizontal: 18, paddingBottom: 12 },
  title: { flex: 1, color: '#fff' },
  cancel: { minHeight: 44, justifyContent: 'center', paddingLeft: 12 },
  page: { padding: 18, gap: 22 },
  waiting: { flexDirection: 'row', alignItems: 'center', gap: 14 },
  video: { flexDirection: 'row', alignItems: 'center', gap: 14 },
  picture: { width: 118, height: 66, borderRadius: 10, overflow: 'hidden', backgroundColor: C.line },
  noPicture: { flex: 1, alignItems: 'center', justifyContent: 'center' },
  group: { gap: 10 },
  name: { flexDirection: 'row', alignItems: 'center', gap: 8 },
  nameInput: { flex: 1, minHeight: 46, padding: 0, fontFamily: FONT.text, fontSize: 16, color: C.ink },
  wrap: { flexDirection: 'row', flexWrap: 'wrap', gap: 8 },
  chip: { minHeight: 48, flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', gap: 8, paddingHorizontal: 14, borderWidth: 2, borderColor: C.edge, borderRadius: 12, backgroundColor: C.card },
  half: { flexBasis: '46%', flexGrow: 1, maxWidth: '49%' },
  dashed: { borderStyle: 'dashed', borderColor: '#6b7686' },
  chosen: { backgroundColor: C.ink, borderColor: C.ink },
  path: { padding: 14, borderRadius: 12, backgroundColor: C.ground },
  foot: { paddingHorizontal: 18, paddingTop: 12, borderTopWidth: 1, borderTopColor: C.line },
});
