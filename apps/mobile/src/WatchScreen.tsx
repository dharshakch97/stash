import { safeName } from '@stash/shared';
import { useVideoPlayer, VideoView } from 'expo-video';
import { useEffect, useRef, useState } from 'react';
import { AppState, KeyboardAvoidingView, ScrollView, StyleSheet, TextInput, View } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { messageOf } from '../modules/stash-downloader/src';
import { formatSize, useAbout, type Library, type Video } from './library';
import { mark, placeOf } from './marks';
import { SoundPlayer } from './SoundPlayer';
import { Button, C, Chip, field, IconButton, T } from './ui';

export function Watch({ video, library, onChange, onBack }: { video: Video; library: Library; onChange: (v: Video) => void; onBack: () => void }) {
  const { top, bottom } = useSafeAreaInsets();
  const info = useAbout(video);
  const [failed, setFailed] = useState(false);
  const [panel, setPanel] = useState<'move' | 'rename' | 'delete' | null>(null);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');

  const player = useVideoPlayer({ uri: video.uri }, (p) => {
    p.timeUpdateEventInterval = 1;
    const at = placeOf(video);
    if (at) p.currentTime = at;
    p.play();
  });
  // A moved or renamed file gets a new address. The player then loads it again from the start, so it is sent back to
  // the same place, and its clock is ignored until then.
  const place = useRef({ at: placeOf(video), kept: placeOf(video), playing: true, loading: false, gone: false });
  const current = useRef(video);
  current.current = video;
  const keepPlace = (force: boolean) => {
    const p = place.current;
    if (p.gone || p.at === p.kept || (!force && Math.abs(p.at - p.kept) < 5)) return;
    p.kept = p.at;
    mark(current.current, { at: p.at });
  };
  useEffect(() => {
    const subs = [
      player.addListener('statusChange', ({ status }) => setFailed(status === 'error')),
      player.addListener('playingChange', ({ isPlaying }) => {
        if (place.current.loading) return;
        place.current.playing = isPlaying;
        if (!isPlaying) keepPlace(true);
      }),
      player.addListener('sourceLoad', () => {
        if (!place.current.loading) return;
        place.current.loading = false;
        player.currentTime = place.current.at;
        if (place.current.playing) player.play(); else player.pause();
      }),
      player.addListener('timeUpdate', ({ currentTime }) => {
        if (!player.duration || place.current.loading) return;
        // Near the end counts as finished, so the next play starts from the beginning.
        place.current.at = currentTime > player.duration * 0.95 ? 0 : Math.round(currentTime);
        keepPlace(false);
      }),
    ];
    return () => subs.forEach((sub) => sub.remove());
  }, [player]);
  useEffect(() => {
    const sub = AppState.addEventListener('change', () => keepPlace(true));
    return () => { sub.remove(); keepPlace(true); };
  }, []);

  const toggle = (p: typeof panel) => () => { setError(''); setPanel(panel === p ? null : p); };
  const act = async (job: () => Promise<Video | null>) => {
    if (busy) return;
    setBusy(true); setError('');
    try {
      keepPlace(true);
      const next = await job();
      if (next) { place.current.loading = next.uri !== video.uri; setPanel(null); onChange(next); }
    } catch (e) { setError(messageOf(e)); }
    setBusy(false);
  };
  const remove = () => act(async () => {
    player.pause();
    await library.remove(video);
    place.current.gone = true;
    library.setMessage({ text: 'Deleted.', bad: false });
    onBack();
    return null;
  });

  return (
    <KeyboardAvoidingView behavior="padding" style={{ flex: 1, backgroundColor: C.ground }}>
      <View style={[s.top, { paddingTop: top + 10 }]}><IconButton name="back" label="Back" onPress={onBack} /><T kind="heading" numberOfLines={1} style={{ flex: 1 }}>{video.folder}</T></View>
      <ScrollView contentContainerStyle={[s.page, { paddingBottom: 28 + bottom }]} keyboardShouldPersistTaps="handled">
        {video.isAudio ? <SoundPlayer player={player} app={video.id} /> : <VideoView style={s.video} player={player} nativeControls contentFit="contain" />}
        {failed && <T kind="error">This phone cannot play the file. Try another player app.</T>}
        <T kind="title">{video.title}</T>
        <T kind="quiet">In {video.app}, {video.folder}. {[formatSize(video.size), video.type, info?.lines ? `${info.lines}p` : ''].filter(Boolean).join(', ')}.</T>
        <View style={s.wrap}>
          <Chip label="Move to folder" on={panel === 'move'} onPress={toggle('move')} />
          <Chip label="Rename" on={panel === 'rename'} onPress={toggle('rename')} />
          <Chip label="Delete" on={panel === 'delete'} colour={C.red} onPress={toggle('delete')} />
        </View>
        {panel === 'move' && <Move video={video} library={library} busy={busy} onMove={(folder) => act(() => library.move(video, folder))} />}
        {panel === 'rename' && <Rename video={video} busy={busy} onRename={(title) => act(() => library.rename(video, title))} />}
        {panel === 'delete' && (
          <View style={s.box}>
            <T>This removes <T kind="bold">{video.name}</T> from your phone. It cannot be undone.</T>
            <Button look="red" label={busy ? 'Deleting' : video.isAudio ? 'Delete audio' : 'Delete video'} disabled={busy} onPress={remove} />
            <Button look="dashed" label="Keep it" disabled={busy} onPress={() => setPanel(null)} />
          </View>
        )}
        {!!error && <T kind="error" accessibilityLiveRegion="polite">{error}</T>}
        <Note video={video} library={library} />
      </ScrollView>
    </KeyboardAvoidingView>
  );
}

function Move({ video, library, busy, onMove }: { video: Video; library: Library; busy: boolean; onMove: (folder: string) => void }) {
  const [adding, setAdding] = useState<string | null>(null);
  const { folders } = library.apps.find((a) => a.id === video.id)!;
  const typed = safeName(adding ?? '');
  // Android treats "recipes" and "Recipes" as the same folder.
  const folder = folders.find((f) => f.toLowerCase() === typed.toLowerCase()) ?? typed;
  return (
    <View style={s.box}>
      <T kind="bold">Move to a subfolder in {video.app}</T>
      <View style={s.wrap}>
        {folders.map((f) => <Chip key={f} label={f} on={f === video.folder} disabled={busy || f === video.folder} onPress={() => onMove(f)} />)}
        <Chip label="New subfolder" look="dashed" on={adding !== null} onPress={() => setAdding(adding === null ? '' : null)} />
      </View>
      {adding !== null && <>
        <TextInput autoFocus style={field} accessibilityLabel="Folder name" placeholder="For example, Recipes" placeholderTextColor="#5d6776" value={adding} onChangeText={setAdding} />
        <Button label="Create and move" disabled={busy || !folder || folder === video.folder} onPress={() => onMove(folder)} />
      </>}
    </View>
  );
}

function Rename({ video, busy, onRename }: { video: Video; busy: boolean; onRename: (title: string) => void }) {
  const [title, setTitle] = useState(video.title);
  const clean = safeName(title);
  const save = () => { if (clean && clean !== video.title) onRename(clean); };
  return (
    <View style={s.box}>
      <T kind="bold">Name</T>
      <TextInput autoFocus style={field} accessibilityLabel="Name" value={title} onChangeText={setTitle} onSubmitEditing={save} />
      <Button label={busy ? 'Renaming' : 'Rename'} disabled={busy || !clean || clean === video.title} onPress={save} />
    </View>
  );
}

/** Kept a moment after you stop typing, and when you leave the page. */
function Note({ video, library }: { video: Video; library: Library }) {
  const [note, setNote] = useState(video.note);
  const [saved, setSaved] = useState(false);
  const latest = useRef({ note, video, kept: video.note });
  latest.current.note = note;
  latest.current.video = video;
  const save = () => {
    const l = latest.current;
    if (l.note.trim() === l.kept) return;
    l.kept = l.note.trim();
    library.setNote(l.video, l.kept);
    setSaved(true);
  };
  useEffect(() => { const wait = setTimeout(save, 700); return () => clearTimeout(wait); }, [note]);
  useEffect(() => {
    const sub = AppState.addEventListener('change', save);
    return () => { sub.remove(); save(); };
  }, []);
  return (
    <View style={{ gap: 10, marginTop: 8 }}>
      <View style={s.noteHead}><T kind="heading">Your note</T>{saved && <T kind="quiet" accessibilityLiveRegion="polite">Saved</T>}</View>
      <TextInput multiline style={[field, s.note]} accessibilityLabel="Your note" placeholder="Anything you want to remember about this video" placeholderTextColor="#5d6776" value={note} onChangeText={(t) => { setNote(t); setSaved(false); }} />
    </View>
  );
}

const s = StyleSheet.create({
  top: { flexDirection: 'row', alignItems: 'center', gap: 6, paddingHorizontal: 12, paddingBottom: 10, backgroundColor: C.card },
  page: { paddingHorizontal: 16, paddingTop: 20, gap: 12 },
  video: { width: '100%', aspectRatio: 16 / 9, borderRadius: 14, backgroundColor: C.ink },
  wrap: { flexDirection: 'row', flexWrap: 'wrap', gap: 8 },
  box: { padding: 16, gap: 12, borderRadius: 14, backgroundColor: C.card },
  noteHead: { flexDirection: 'row', alignItems: 'baseline', gap: 10 },
  note: { minHeight: 120, paddingTop: 12, lineHeight: 23, textAlignVertical: 'top' },
});
