import { useEffect, useState } from 'react';
import { Pressable, ScrollView, StyleSheet, TextInput, View } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import Stash, { messageOf } from '../modules/stash-downloader/src';
import { USUAL } from '@stash/shared';
import { about, formatSize, plural, type Library } from './library';
import { useQueue, usualQuality } from './queue';
import { installed, UpdateSection } from './Update';
import { AppFill, Button, C, Dot, field, Icon, IconButton, LinkButton, T } from './ui';

export function Profile({ library, root, onChangeRoot, onBack }: { library: Library; root: string; onChangeRoot: () => void; onBack: () => void }) {
  const { top, bottom } = useSafeAreaInsets();
  const [name, setName] = useState(() => Stash.getSetting('name'));
  const [username, setUsername] = useState(() => Stash.getSetting('username'));
  const [draft, setDraft] = useState<{ name: string; username: string } | null>(null);
  const [shared, setShared] = useState(() => Stash.getSetting('sharedLinks') || 'usual');
  const [copied, setCopied] = useState(() => Stash.getSetting('copiedLinks') || 'on');
  const [version, setVersion] = useState('');
  const [updating, setUpdating] = useState(false);
  const [updated, setUpdated] = useState<{ text: string; bad: boolean } | null>(null);
  const [seconds, setSeconds] = useState(0);
  const { videos, apps } = library;
  const { step } = useQueue();

  useEffect(() => { Stash.downloaderVersion().then(setVersion, () => setVersion('not known')); }, []);
  const update = async () => {
    setUpdating(true); setUpdated(null);
    try {
      const now = await Stash.updateDownloader();
      setUpdated({ text: now === version ? 'You already have the newest version.' : `Updated to ${now}.`, bad: false });
      setVersion(now);
    } catch (e) { setUpdated({ text: messageOf(e), bad: true }); }
    setUpdating(false);
  };

  useEffect(() => {
    let stale = false;
    Promise.all(videos.map((v) => about(v).then((i) => i.duration, () => 0))).then((all) => { if (!stale) setSeconds(all.reduce((a, b) => a + b, 0)); });
    return () => { stale = true; };
  }, [videos]);

  const stats = apps.map((a) => { const mine = videos.filter((v) => v.id === a.id); return { ...a, count: mine.length, size: mine.reduce((n, v) => n + v.size, 0) }; });
  const total = stats.reduce((n, a) => n + a.size, 0);
  const own = apps.reduce((n, a) => n + a.folders.length - a.defaults.length, 0);
  const watch = seconds >= 5400 ? `about ${Math.round(seconds / 3600)} hours` : plural(Math.max(1, Math.round(seconds / 60)), 'minute');
  const save = () => {
    const next = { name: draft!.name.trim(), username: draft!.username.trim().replace(/^@/, '') };
    Stash.setSetting('name', next.name); Stash.setSetting('username', next.username);
    setName(next.name); setUsername(next.username); setDraft(null);
  };

  return (
    <View style={{ flex: 1, backgroundColor: C.ground }}>
      <View style={[s.bar, { paddingTop: top + 10 }]}><IconButton name="back" label="Back" onPress={onBack} /><T kind="heading">Profile</T></View>
      <ScrollView contentContainerStyle={[s.page, { paddingBottom: 32 + bottom }]} keyboardShouldPersistTaps="handled">
        <View style={s.who}>
          <View style={s.face}><Icon name="person" size={46} colour="#fff" /></View>
          <View style={{ flex: 1 }}><T kind="title">{name || 'Add your name'}</T>{!!username && <T kind="quiet">@{username}</T>}<T kind="quiet">Joined {new Date(Stash.joined()).toLocaleDateString('en-IN', { day: 'numeric', month: 'long', year: 'numeric' })}</T></View>
        </View>
        {draft
          ? <View style={s.form}>
              <T kind="semi">Name</T><TextInput autoFocus style={field} accessibilityLabel="Name" value={draft.name} onChangeText={(t) => setDraft({ ...draft, name: t })} />
              <T kind="semi">Username</T><TextInput style={field} accessibilityLabel="Username" autoCapitalize="none" value={draft.username} onChangeText={(t) => setDraft({ ...draft, username: t })} />
              <Button label="Save changes" onPress={save} /><LinkButton label="Cancel" onPress={() => setDraft(null)} />
            </View>
          : <Button label="Edit profile" onPress={() => setDraft({ name, username })} />}
        <View style={s.section}>
          <T kind="heading">Your library</T>
          <T style={s.summary}>You have saved <T kind="bold" style={s.summary}>{plural(videos.length, 'video')}</T>{seconds > 0 && <>, <T kind="bold" style={s.summary}>{watch}</T> to watch</>}. They use <T kind="bold" style={s.summary}>{formatSize(total)}</T>, and you made <T kind="bold" style={s.summary}>{plural(own, 'subfolder')}</T> of your own.</T>
          {total > 0 && <View style={s.usage} accessible accessibilityLabel={stats.map((a) => `${a.name} ${formatSize(a.size)}`).join(', ')}>{stats.filter((a) => a.size).map((a) => <AppFill key={a.id} app={a.id} style={{ flexGrow: a.size / total, flexBasis: 0, minWidth: 6 }} />)}</View>}
          <View style={s.table}>{stats.map((a) => <View key={a.id} style={s.line}><Dot app={a.id} size={16} /><T kind="bold" style={{ flex: 1 }}>{a.name}</T><T>{plural(a.count, 'video')}</T><T style={s.size}>{formatSize(a.size)}</T></View>)}</View>
        </View>
        <View style={s.section}>
          <T kind="heading">Shared and copied links</T>
          <Choices value={shared} options={[['usual', 'Use my usual choice'], ['ask', 'Ask each time']]} onPick={(id) => { setShared(id); Stash.setSetting('sharedLinks', id); }} />
          <T kind="quiet">Your usual choice is {USUAL.find((q) => q.id === usualQuality())?.label ?? '1080p'}. It changes when you pick another one while saving.</T>
          <T kind="quiet">In YouTube, Instagram or X, tap Share, then Stash. It saves in the background and shows progress in a notification.</T>
          <T kind="bold">When Stash opens and you have copied a link</T>
          <Choices value={copied} options={[['on', 'Save it'], ['off', 'Do nothing']]} onPick={(id) => { setCopied(id); Stash.setSetting('copiedLinks', id); }} />
          <T kind="quiet">Each copied link is used only once. Other things you copy are ignored and never kept. Android may show a note when Stash checks.</T>
        </View>
        <View style={s.section}>
          <T kind="heading">Where videos are kept</T>
          <View style={s.line}><T style={{ flex: 1 }}>{root.toLowerCase() === 'stash' ? root : `${root} / Stash`}, on this phone</T><LinkButton label="Change" disabled={!!step} onPress={onChangeRoot} /></View>
          <T kind="quiet">Changing this does not move the videos you already have.</T>
        </View>
        <View style={s.section}>
          <T kind="heading">Stash {installed.version}</T>
          <UpdateSection />
        </View>
        <View style={s.section}>
          <T kind="heading">Downloader</T>
          <T>yt-dlp {version || '…'}</T>
          <T kind="quiet">This is the part that gets videos from YouTube, Instagram and X. Stash updates it once a day, and when a site has changed. Update it here if saving keeps failing.</T>
          <Button look="dashed" label={updating ? 'Updating' : 'Update downloader now'} disabled={updating || !!step} onPress={update} />
          {!!step && !updating && <T kind="quiet">You can update when the current video is saved.</T>}
          {updated && <T kind={updated.bad ? 'error' : 'semi'} accessibilityLiveRegion="polite">{updated.text}</T>}
        </View>
      </ScrollView>
    </View>
  );
}

function Choices({ value, options, onPick }: { value: string; options: [string, string][]; onPick: (id: string) => void }) {
  return <View style={s.choices}>{options.map(([id, label]) => <Pressable key={id} accessibilityRole="radio" accessibilityState={{ checked: value === id }} onPress={() => onPick(id)} style={[s.choice, value === id && s.chosen]}><T kind="bold" style={{ color: value === id ? '#fff' : C.ink }}>{label}</T></Pressable>)}</View>;
}

const s = StyleSheet.create({
  bar: { flexDirection: 'row', alignItems: 'center', gap: 6, paddingHorizontal: 12, paddingBottom: 10, backgroundColor: C.card },
  page: { padding: 18, paddingTop: 24, gap: 26 },
  who: { flexDirection: 'row', alignItems: 'center', gap: 18 },
  face: { width: 84, height: 84, borderRadius: 42, alignItems: 'center', justifyContent: 'center', backgroundColor: C.ink },
  form: { gap: 10 },
  section: { gap: 14 },
  choices: { flexDirection: 'row', flexWrap: 'wrap', gap: 8 },
  choice: { minHeight: 48, paddingHorizontal: 14, justifyContent: 'center', borderWidth: 2, borderColor: C.edge, borderRadius: 12, backgroundColor: C.card },
  chosen: { backgroundColor: C.ink, borderColor: C.ink },
  summary: { fontSize: 18, lineHeight: 26 },
  usage: { height: 30, flexDirection: 'row', gap: 3, borderRadius: 10, overflow: 'hidden' },
  table: { paddingHorizontal: 16, paddingVertical: 4, borderRadius: 14, backgroundColor: C.card },
  line: { minHeight: 50, flexDirection: 'row', alignItems: 'center', gap: 10 },
  size: { width: 72, textAlign: 'right' },
});
