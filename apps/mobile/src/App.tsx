import { BricolageGrotesque_700Bold } from '@expo-google-fonts/bricolage-grotesque/700Bold';
import { BricolageGrotesque_800ExtraBold } from '@expo-google-fonts/bricolage-grotesque/800ExtraBold';
import { Figtree_400Regular } from '@expo-google-fonts/figtree/400Regular';
import { Figtree_600SemiBold } from '@expo-google-fonts/figtree/600SemiBold';
import { Figtree_700Bold } from '@expo-google-fonts/figtree/700Bold';
import { APPS, findLink, type AppId } from '@stash/shared';
import { useFonts } from 'expo-font';
import { StatusBar } from 'expo-status-bar';
import { useVideoPlayer, VideoView } from 'expo-video';
import { useEffect, useRef, useState } from 'react';
import { ActivityIndicator, AppState, BackHandler, PermissionsAndroid, Platform, Pressable, ScrollView, StyleSheet, TextInput, View } from 'react-native';
import { SafeAreaProvider, useSafeAreaInsets } from 'react-native-safe-area-context';
import Stash, { messageOf } from '../modules/stash-downloader/src';
import { formatSize, plural, useAbout, useLibrary, type Library, type Video } from './library';
import { Menu } from './Menu';
import { NameFixes } from './NameFixes';
import { Profile } from './Profile';
import type { Link } from './save';
import { QueueList } from './QueueList';
import { add, addUsual, copiedLink, remember, resume } from './queue';
import { Save } from './SaveScreen';
import { SoundPlayer } from './SoundPlayer';
import { checkSometimes, UpdateCard } from './Update';
import { APP_LOOK, AppFill, Button, C, field, FONT, Icon, IconButton, LinkButton, T } from './ui';
import { useView, VideoList, ViewSwitch } from './VideoList';

type Screen = { name: 'home' } | { name: 'app'; app: AppId; folder?: string } | { name: 'profile' } | { name: 'save'; link: Link } | { name: 'watch'; video: Video };
const HOME: Screen = { name: 'home' };

export function App() {
  const [ready, failed] = useFonts({ BricolageGrotesque_700Bold, BricolageGrotesque_800ExtraBold, Figtree_400Regular, Figtree_600SemiBold, Figtree_700Bold });
  return <SafeAreaProvider>{ready || failed ? <Main /> : <View style={s.ground} />}</SafeAreaProvider>;
}

function Main() {
  const [root, setRoot] = useState<string | null | undefined>(undefined);
  const [error, setError] = useState('');
  const [stack, setStack] = useState<Screen[]>([HOME]);
  const [menu, setMenu] = useState(false);
  const [query, setQuery] = useState<string | null>(null);
  const [url, setUrl] = useState('');
  const library = useLibrary(root);
  const screen = stack[stack.length - 1];

  useEffect(() => { Stash.getFolder().then(setRoot, () => setRoot(null)); }, []);
  useEffect(() => {
    const sub = BackHandler.addEventListener('hardwareBackPress', () => {
      if (menu) setMenu(false);
      else if (query !== null && screen.name !== 'watch' && screen.name !== 'save') setQuery(null);
      else if (stack.length > 1) setStack(stack.slice(0, -1));
      else return false;
      return true;
    });
    return () => sub.remove();
  }, [menu, query, screen, stack]);

  // On opening, go on with links left in the queue, then take a link that was shared or copied.
  useEffect(() => {
    if (!root) return;
    const check = () => {
      resume();
      checkSometimes();
      const ask = (link: Link) => { remember(link.url); setMenu(false); setQuery(null); setUrl(link.url); setStack([HOME, { name: 'save', link }]); };
      const text = Stash.takeShared();
      if (text) {
        const link = findLink(text);
        if (link.ok) return ask(link);
        setMenu(false); setQuery(null); setStack([HOME]);
        return library.setMessage({ text: link.reason, bad: true });
      }
      const copied = copiedLink();
      if (!copied) return;
      if (Stash.getSetting('sharedLinks') === 'ask') return ask(copied);
      addUsual(copied);
    };
    check();
    const sub = AppState.addEventListener('change', (state) => { if (state === 'active') check(); });
    // Android lets Stash see what was copied only once its window has the focus, which is a moment after it opens.
    const focus = AppState.addEventListener('focus', check);
    // Android 13 and newer hide progress unless this is allowed. Asked once.
    if (Number(Platform.Version) >= 33 && !Stash.getSetting('askedNotifications')) {
      Stash.setSetting('askedNotifications', 'yes');
      PermissionsAndroid.request('android.permission.POST_NOTIFICATIONS').catch(() => {});
    }
    return () => { sub.remove(); focus.remove(); };
  }, [root]);

  const pick = async () => {
    try {
      const name = await Stash.pickFolder();
      if (name) { setRoot(name); setError(''); await library.refresh(); }
    } catch (e) { setError(messageOf(e)); library.setMessage({ text: messageOf(e), bad: true }); }
  };

  if (root === undefined) return <View style={[s.ground, s.centre]}><ActivityIndicator color={C.ink} /></View>;
  if (root === null) return <Welcome error={error} onPick={pick} />;

  const open = (next: Screen) => setStack([...stack, next]);
  const back = () => setStack(stack.slice(0, -1));
  const bar = {
    query, setQuery, onMenu: () => setMenu(true), onProfile: () => open({ name: 'profile' }),
    onHome: () => { setQuery(null); setStack([HOME]); },
  };
  const watch = (video: Video) => open({ name: 'watch', video });
  return (
    <View style={s.ground}>
      <View style={s.ground} importantForAccessibility={menu ? 'no-hide-descendants' : 'auto'}>
        <StatusBar style={(screen.name === 'app' || screen.name === 'save') && !menu ? 'light' : 'dark'} />
        {screen.name === 'home' && <Home library={library} bar={bar} url={url} setUrl={setUrl} onLink={(link) => open({ name: 'save', link })} onWatch={watch} />}
        {screen.name === 'save' && <Save link={screen.link} library={library} onCancel={back} onSave={(choice) => { back(); setUrl(''); library.setMessage(add(screen.link, choice) ? null : { text: 'This link is already in the queue.', bad: false }); }} />}
        {screen.name === 'app' && <AppPage key={screen.app} library={library} bar={bar} app={screen.app} folder={screen.folder} onFolder={(folder) => setStack([...stack.slice(0, -1), { ...screen, folder }])} onWatch={watch} />}
        {screen.name === 'profile' && <Profile library={library} root={root} onChangeRoot={pick} onBack={back} />}
        {screen.name === 'watch' && <Watch video={screen.video} onBack={back} />}
      </View>
      {menu && <Menu library={library} onClose={() => setMenu(false)} onOpen={(app, folder) => { setMenu(false); setQuery(null); setStack([HOME, { name: 'app', app, folder }]); }} />}
    </View>
  );
}

function Welcome({ error, onPick }: { error: string; onPick: () => void }) {
  return (
    <View style={[s.ground, s.welcome]}>
      <StatusBar style="dark" />
      <T kind="brand">Stash</T>
      <T kind="title">Where should Stash keep your videos?</T>
      <T kind="quiet">Choose a folder on this phone. Stash makes its own folder inside it, with subfolders for YouTube, Instagram and X.</T>
      <T kind="quiet">Android does not allow the main Download folder. Open Movies, or make a new folder, then choose it.</T>
      <Button label="Choose a folder" onPress={onPick} />
      {!!error && <T kind="error">{error}</T>}
    </View>
  );
}

interface Bar { query: string | null; setQuery: (q: string | null) => void; onMenu: () => void; onProfile: () => void; onHome: () => void }

function TopBar({ query, setQuery, onMenu, onProfile, onHome, light = false }: Bar & { light?: boolean }) {
  const { top } = useSafeAreaInsets();
  const colour = light ? '#fff' : C.ink;
  return (
    <View style={[s.top, { paddingTop: top + 10 }, !light && { backgroundColor: C.card }]}>
      <View style={s.topRow}>
        <IconButton name="menu" label="Open the folder menu" colour={colour} onPress={onMenu} />
        <Pressable accessibilityRole="button" accessibilityLabel="Stash, home" onPress={onHome} style={{ flex: 1 }}><T kind="brand" style={{ color: colour }}>Stash</T></Pressable>
        <IconButton name={query === null ? 'search' : 'close'} label={query === null ? 'Search your videos' : 'Close search'} colour={colour} onPress={() => setQuery(query === null ? '' : null)} />
        <Pressable accessibilityRole="button" accessibilityLabel="Your profile" onPress={onProfile} style={[s.avatar, { backgroundColor: colour }]}><Icon name="person" size={22} colour={light ? C.ink : '#fff'} /></Pressable>
      </View>
      {query !== null && <TextInput autoFocus style={[field, s.search, light && { backgroundColor: '#fff' }]} accessibilityLabel="Search" placeholder="Search your videos" placeholderTextColor="#5d6776" returnKeyType="search" value={query} onChangeText={setQuery} />}
    </View>
  );
}

const matches = (v: Video, query: string | null) => { const q = query?.trim().toLowerCase(); return !q || `${v.title} ${v.folder}`.toLowerCase().includes(q); };

function Home({ library, bar, url, setUrl, onLink, onWatch }: { library: Library; bar: Bar; url: string; setUrl: (u: string) => void; onLink: (l: Link) => void; onWatch: (v: Video) => void }) {
  const [view, setView] = useView();
  const { message, setMessage, videos } = library;
  const link = findLink(url);
  const app = link.app === 'threads' ? null : link.app;
  const label = link.app === 'threads' ? 'Threads' : APPS.find((a) => a.id === app)?.name ?? 'Link';
  const searching = !!bar.query?.trim();
  const waiting = useRef<ReturnType<typeof setTimeout>>(undefined);
  useEffect(() => () => clearTimeout(waiting.current), []);
  const save = () => {
    clearTimeout(waiting.current);
    if (!link.ok) return setMessage({ text: link.reason, bad: true });
    setMessage(null);
    onLink(link);
  };
  const change = (t: string) => {
    if (t === url) return;
    setUrl(t);
    if (t) setMessage(null);
    // Typing changes one letter at a time. More than that is a paste, so look the video up at once.
    const pasted = findLink(t);
    clearTimeout(waiting.current);
    // A slow phone can hand over typed letters in groups, so wait until the text stops changing.
    if (pasted.ok && Math.abs(t.length - url.length) !== 1) { remember(pasted.url); waiting.current = setTimeout(() => onLink(pasted), 400); }
  };

  return (
    <View style={s.ground}>
      <TopBar {...bar} />
      <VideoList
        videos={videos.filter((v) => matches(v, bar.query))} view={view} showFolder ground={C.ground} onOpen={onWatch}
        empty={searching ? 'No saved video matches that. Try a shorter word.' : 'Nothing here yet. Paste a link above to save your first video.'}
        header={
          <View style={s.header}>
            {!searching && <>
              <T kind="heading">Paste a link. Keep the video.</T>
              <View style={[s.paste, { borderColor: app ? APP_LOOK[app].line : '#9aa6b5' }]}>
                {app ? <AppFill app={app} style={s.pasteApp}><T kind="bold" style={{ color: '#fff' }}>{label}</T></AppFill> : <View style={[s.pasteApp, { backgroundColor: C.line }]}><T kind="bold">{label}</T></View>}
                <TextInput style={s.pasteInput} accessibilityLabel="Video link" placeholder="Paste a link" placeholderTextColor="#5d6776" autoCapitalize="none" autoCorrect={false} inputMode="url" value={url} onChangeText={change} />
              </View>
              <Button label="Save video" app={app ?? undefined} onPress={save} />
              <UpdateCard canHide />
              <QueueList />
              <NameFixes library={library} />
              {message && <T kind={message.bad ? 'error' : 'semi'} accessibilityLiveRegion="polite">{message.text}</T>}
            </>}
            <View style={s.sectionHead}><T kind="heading" style={{ flex: 1 }}>{searching ? 'Search results' : 'Recently saved'}</T><ViewSwitch view={view} onChange={setView} /></View>
          </View>
        }
      />
    </View>
  );
}

function AppPage({ library, bar, app, folder, onFolder, onWatch }: { library: Library; bar: Bar; app: AppId; folder?: string; onFolder: (f?: string) => void; onWatch: (v: Video) => void }) {
  const [view, setView] = useView();
  const info = library.apps.find((a) => a.id === app)!;
  const mine = library.videos.filter((v) => v.id === app);
  const shown = mine.filter((v) => (!folder || v.folder === folder) && matches(v, bar.query));
  return (
    <View style={{ flex: 1, backgroundColor: C.card }}>
      <AppFill app={app}>
        <TopBar {...bar} light />
        <View style={s.appTitle}><T style={s.appName}>{info.name}</T><T kind="semi" style={{ color: '#fff' }}>{plural(mine.length, 'video')}</T></View>
        <ScrollView horizontal showsHorizontalScrollIndicator={false} contentContainerStyle={s.tabs}>
          {[undefined, ...info.folders].map((f) => (
            <Pressable key={f ?? ''} accessibilityRole="button" accessibilityState={{ selected: f === folder }} onPress={() => onFolder(f)} style={[s.tab, { backgroundColor: f === folder ? '#fff' : APP_LOOK[app].deep }]}><T kind="bold" style={{ color: f === folder ? C.ink : '#fff' }}>{f ?? 'All'}</T></Pressable>
          ))}
        </ScrollView>
      </AppFill>
      <VideoList
        videos={shown} view={view} showFolder={false} tall={app === 'instagram'} ground={C.card} onOpen={onWatch}
        empty={bar.query?.trim() ? 'No video here matches that search.' : 'No videos here yet.'}
        header={<View style={[s.header, s.sectionHead]}><T kind="heading" style={{ flex: 1 }}>{folder ?? 'All videos'}</T><ViewSwitch view={view} onChange={setView} ground={C.ground} /></View>}
      />
    </View>
  );
}

function Watch({ video, onBack }: { video: Video; onBack: () => void }) {
  const { top, bottom } = useSafeAreaInsets();
  const player = useVideoPlayer({ uri: video.uri }, (p) => p.play());
  const info = useAbout(video);
  const [failed, setFailed] = useState(false);
  useEffect(() => {
    const sub = player.addListener('statusChange', ({ status }) => setFailed(status === 'error'));
    return () => sub.remove();
  }, [player]);
  return (
    <ScrollView style={s.ground} contentContainerStyle={{ paddingBottom: 28 + bottom }}>
      <View style={[s.top, s.topRow, { paddingTop: top + 10, backgroundColor: C.card }]}><IconButton name="back" label="Back" onPress={onBack} /><T kind="heading" numberOfLines={1} style={{ flex: 1 }}>{video.folder}</T></View>
      <View style={s.header}>
        {video.isAudio ? <SoundPlayer player={player} app={video.id} /> : <VideoView style={s.video} player={player} nativeControls contentFit="contain" />}
        {failed && <T kind="error">This phone cannot play the file. Try another player app.</T>}
        <T kind="title">{video.title}</T>
        <T kind="quiet">In {video.app}, {video.folder}. {[formatSize(video.size), video.type, info?.lines ? `${info.lines}p` : ''].filter(Boolean).join(', ')}.</T>
      </View>
    </ScrollView>
  );
}

const s = StyleSheet.create({
  ground: { flex: 1, backgroundColor: C.ground },
  centre: { alignItems: 'center', justifyContent: 'center' },
  welcome: { justifyContent: 'center', padding: 24, gap: 18 },
  top: { paddingHorizontal: 12, paddingBottom: 10, gap: 10 },
  topRow: { flexDirection: 'row', alignItems: 'center', gap: 6 },
  avatar: { width: 44, height: 44, borderRadius: 22, alignItems: 'center', justifyContent: 'center' },
  search: { borderWidth: 0, borderRadius: 25, backgroundColor: C.ground, paddingHorizontal: 18 },
  header: { paddingHorizontal: 16, paddingTop: 20, paddingBottom: 14, gap: 12 },
  paste: { flexDirection: 'row', borderWidth: 3, borderRadius: 16, backgroundColor: C.card, overflow: 'hidden' },
  pasteApp: { minWidth: 72, paddingHorizontal: 12, alignItems: 'center', justifyContent: 'center' },
  pasteInput: { flex: 1, minHeight: 52, paddingHorizontal: 12, fontFamily: FONT.text, fontSize: 16, color: C.ink },
  sectionHead: { flexDirection: 'row', alignItems: 'center', gap: 12, marginTop: 6 },
  appTitle: { flexDirection: 'row', alignItems: 'flex-end', justifyContent: 'space-between', paddingHorizontal: 20, paddingBottom: 14 },
  appName: { fontFamily: FONT.brand, fontSize: 34, lineHeight: 40, color: '#fff' },
  tabs: { gap: 8, paddingHorizontal: 20, paddingBottom: 18 },
  tab: { minHeight: 46, paddingHorizontal: 16, justifyContent: 'center', borderRadius: 12, borderTopLeftRadius: 4 },
  video: { width: '100%', aspectRatio: 16 / 9, borderRadius: 14, backgroundColor: C.ink },
});
