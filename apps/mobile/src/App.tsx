import { APPS, matchLink } from '@stash/shared';
import { StatusBar } from 'expo-status-bar';
import { useVideoPlayer, VideoView } from 'expo-video';
import { useCallback, useEffect, useState } from 'react';
import { ActivityIndicator, AppState, BackHandler, FlatList, Pressable, StyleSheet, Text, TextInput, View } from 'react-native';
import { SafeAreaProvider, SafeAreaView } from 'react-native-safe-area-context';
import Stash, { type SavedFile } from '../modules/stash-downloader/src';
import { saveVideo, type Step } from './save';

const COLOURS: Record<string, string> = { YouTube: '#e0002d', Instagram: '#c4206e', X: '#0f1419' };
const megabytes = (n: number) => (n < 1e6 ? `${Math.max(1, Math.round(n / 1e3))} KB` : `${Math.round(n / 1e6)} MB`);

export function App() {
  return <SafeAreaProvider><StatusBar style="dark" /><SafeAreaView style={s.page}><Main /></SafeAreaView></SafeAreaProvider>;
}

function Main() {
  const [folder, setFolder] = useState<string | null | undefined>(undefined);
  const [error, setError] = useState('');
  const [playing, setPlaying] = useState<SavedFile | null>(null);
  useEffect(() => { Stash.getFolder().then(setFolder, () => setFolder(null)); }, []);

  const pick = async () => {
    try { const name = await Stash.pickFolder(); if (name) { setFolder(name); setError(''); } } catch (e) { setError((e as Error).message); }
  };

  if (folder === undefined) return <View style={s.centre}><ActivityIndicator color="#14171c" /></View>;
  if (folder === null) return (
    <View style={s.welcome}>
      <Text style={s.brand}>Stash</Text>
      <Text style={s.h1}>Where should Stash keep your videos?</Text>
      <Text style={s.quiet}>Choose a folder on this phone. Stash makes its own folder inside it, with subfolders for YouTube, Instagram and X.</Text>
      <Text style={s.quiet}>Android does not allow the main Download folder. Open Movies, or make a new folder, then tap "Use this folder".</Text>
      <Button label="Choose a folder" onPress={pick} />
      {!!error && <Text style={s.error}>{error}</Text>}
    </View>
  );
  if (playing) return <Player file={playing} onBack={() => setPlaying(null)} />;
  return <Home folder={folder} onChange={pick} onPlay={setPlaying} />;
}

function Home({ folder, onChange, onPlay }: { folder: string; onChange: () => void; onPlay: (f: SavedFile) => void }) {
  const [url, setUrl] = useState('');
  const [step, setStep] = useState<Step | null>(null);
  const [message, setMessage] = useState<{ text: string; bad: boolean } | null>(null);
  const [files, setFiles] = useState<SavedFile[]>([]);
  const link = matchLink(url);
  const app = APPS.find((a) => a.id === link.app)?.name;
  const colour = app ? COLOURS[app] : '#14171c';

  const refresh = useCallback(() => Stash.list().then(setFiles, (e: Error) => setMessage({ text: e.message, bad: true })), []);
  useEffect(() => {
    void refresh();
    // Files may have been changed in another app.
    const sub = AppState.addEventListener('change', (state) => { if (state === 'active') void refresh(); });
    return () => sub.remove();
  }, [refresh, folder]);

  const save = async () => {
    if (!link.ok) return setMessage({ text: link.reason, bad: true });
    setMessage(null);
    try {
      await saveVideo(link, setStep);
      setUrl('');
      setMessage({ text: 'Saved. It is in the list below.', bad: false });
      await refresh();
    } catch (e) { setMessage({ text: (e as Error).message, bad: true }); }
    setStep(null);
  };

  return (
    <FlatList
      contentContainerStyle={s.list} data={files} keyExtractor={(f) => f.uri} keyboardShouldPersistTaps="handled"
      ListHeaderComponent={
        <View style={s.header}>
          <Text style={s.brand}>Stash</Text>
          <Text style={s.h2}>Paste a link. Keep the video.</Text>
          <TextInput style={[s.input, { borderColor: app ? colour : '#9aa6b5' }]} accessibilityLabel="Video link" placeholder="Paste a YouTube, Instagram or X link" placeholderTextColor="#5d6776" autoCapitalize="none" autoCorrect={false} inputMode="url" value={url} editable={!step} onChangeText={(t) => { setUrl(t); setMessage(null); }} />
          {step
            ? <View style={s.card}>
                <Text style={s.bold}>{step.text}{step.percent === null ? '' : `, ${step.percent}%`}</Text>
                <View style={s.track}><View style={[s.fill, { width: `${step.percent ?? 0}%`, backgroundColor: colour }]} /></View>
                <Text style={s.quiet}>Keep Stash open until it finishes.</Text>
                <Pressable accessibilityRole="button" style={s.link} onPress={() => Stash.cancel()}><Text style={s.linkText}>Cancel</Text></Pressable>
              </View>
            : <Button label={app ? `Save from ${app}` : 'Save video'} colour={colour} onPress={save} />}
          {message && <Text style={message.bad ? s.error : s.bold} accessibilityLiveRegion="polite">{message.text}</Text>}
          <View style={s.row}>
            <Text style={[s.quiet, s.grow]}>Saving in {folder.toLowerCase() === 'stash' ? folder : `${folder} / Stash`}</Text>
            <Pressable accessibilityRole="button" disabled={!!step} style={s.link} onPress={onChange}><Text style={s.linkText}>Change</Text></Pressable>
          </View>
          <Text style={s.h2}>Recently saved</Text>
        </View>
      }
      ListEmptyComponent={<Text style={s.quiet}>Nothing here yet.</Text>}
      renderItem={({ item }) => (
        <Pressable accessibilityRole="button" style={s.item} onPress={() => onPlay(item)}>
          <View style={[s.dot, { backgroundColor: COLOURS[item.app] ?? '#4c5665' }]} />
          <View style={s.grow}><Text style={s.bold}>{item.name}</Text><Text style={s.quiet}>{item.app}, {item.folder}. {megabytes(item.size)}</Text></View>
        </Pressable>
      )}
    />
  );
}

function Player({ file, onBack }: { file: SavedFile; onBack: () => void }) {
  const player = useVideoPlayer({ uri: file.uri }, (p) => p.play());
  const [failed, setFailed] = useState(false);
  useEffect(() => {
    const back = BackHandler.addEventListener('hardwareBackPress', () => { onBack(); return true; });
    const status = player.addListener('statusChange', ({ status: now }) => setFailed(now === 'error'));
    return () => { back.remove(); status.remove(); };
  }, [onBack, player]);
  return (
    <View style={s.player}>
      <Button label="Back" onPress={onBack} />
      <VideoView style={s.video} player={player} nativeControls contentFit="contain" />
      {failed && <Text style={s.error}>This phone cannot play the file. Try another player app.</Text>}
      <Text style={s.h2}>{file.name}</Text>
      <Text style={s.quiet}>{file.app}, {file.folder}. {megabytes(file.size)}</Text>
    </View>
  );
}

function Button({ label, onPress, colour = '#14171c' }: { label: string; onPress: () => void; colour?: string }) {
  return <Pressable accessibilityRole="button" style={({ pressed }) => [s.button, { backgroundColor: colour, opacity: pressed ? 0.8 : 1 }]} onPress={onPress}><Text style={s.buttonText}>{label}</Text></Pressable>;
}

const s = StyleSheet.create({
  page: { flex: 1, backgroundColor: '#e6ebf1' },
  centre: { flex: 1, justifyContent: 'center' },
  welcome: { flex: 1, justifyContent: 'center', padding: 24, gap: 18 },
  list: { padding: 18, gap: 10 },
  header: { gap: 14, marginBottom: 4 },
  player: { flex: 1, padding: 18, gap: 14 },
  brand: { fontSize: 28, fontWeight: '800', color: '#14171c' },
  h1: { fontSize: 26, fontWeight: '700', color: '#14171c' },
  h2: { fontSize: 20, fontWeight: '700', color: '#14171c' },
  bold: { fontSize: 16, fontWeight: '700', color: '#14171c' },
  quiet: { fontSize: 15, lineHeight: 21, color: '#4c5665' },
  error: { fontSize: 15, fontWeight: '600', color: '#b00020' },
  input: { minHeight: 56, paddingHorizontal: 16, borderWidth: 3, borderRadius: 14, backgroundColor: '#fff', fontSize: 16, color: '#14171c' },
  button: { minHeight: 54, paddingHorizontal: 20, borderRadius: 12, alignItems: 'center', justifyContent: 'center' },
  buttonText: { color: '#fff', fontSize: 17, fontWeight: '700' },
  card: { padding: 16, gap: 10, borderRadius: 14, backgroundColor: '#fff' },
  track: { height: 8, borderRadius: 4, backgroundColor: '#d5dce5', overflow: 'hidden' },
  fill: { height: 8 },
  row: { flexDirection: 'row', alignItems: 'center', gap: 10 },
  grow: { flex: 1 },
  link: { minHeight: 44, justifyContent: 'center', paddingHorizontal: 6 },
  linkText: { fontSize: 16, fontWeight: '700', textDecorationLine: 'underline', color: '#14171c' },
  item: { flexDirection: 'row', alignItems: 'center', gap: 14, padding: 14, borderRadius: 14, backgroundColor: '#fff' },
  dot: { width: 16, height: 16, borderRadius: 5 },
  video: { width: '100%', aspectRatio: 16 / 9, borderRadius: 14, backgroundColor: '#14171c' },
});
