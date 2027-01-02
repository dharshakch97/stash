import { useSyncExternalStore } from 'react';
import { StyleSheet, View } from 'react-native';
import Stash, { messageOf } from '../modules/stash-downloader/src';
import { useQueue } from './queue';
import { Button, C, LinkButton, T } from './ui';

/** The parts of version.json the page needs. Kotlin reads the address and checksum. */
interface Update { versionCode: number; version: string; notes: string }
interface State { found: Update | null; hidden: boolean; doing: 'checking' | 'downloading' | 'installing' | null; percent: number; message: { text: string; bad: boolean } | null }

export const installed = Stash.appVersion();
const SOME_HOURS = 6 * 60 * 60 * 1000;

// Kept on the phone, so a found update is still offered the next time Stash opens.
function kept(): Update | null {
  try {
    const u: Update = JSON.parse(Stash.getSetting('update'));
    return u.versionCode > installed.code ? u : null;
  } catch { return null; }
}
const isHidden = (u: Update | null) => !!u && Stash.getSetting('updateHidden') === String(u.versionCode);

let now: State = { found: kept(), hidden: isHidden(kept()), doing: null, percent: 0, message: null };
const watchers = new Set<() => void>();
const tell = (change: Partial<State>) => { now = { ...now, ...change }; watchers.forEach((w) => w()); };
const useUpdate = () => useSyncExternalStore((w) => { watchers.add(w); return () => watchers.delete(w); }, () => now);
Stash.addListener('onUpdate', ({ percent }) => tell({ percent, doing: percent < 100 ? 'downloading' : 'installing' }));

async function look() {
  Stash.setSetting('update', await Stash.newestVersion());
  Stash.setSetting('updateChecked', String(Date.now()));
  const found = kept();
  tell({ found, hidden: isHidden(found) });
  return found;
}

async function check() {
  if (now.doing) return;
  tell({ doing: 'checking', message: null });
  try { tell({ message: await look() ? null : { text: 'You have the newest version.', bad: false }, doing: null }); }
  catch (e) { tell({ doing: null, message: { text: messageOf(e), bad: true } }); }
}

/** Looks for a new version when Stash opens, every few hours. Says nothing when that does not work. */
export function checkSometimes() {
  const ago = Date.now() - Number(Stash.getSetting('updateChecked') || 0);
  if (ago >= 0 && ago < SOME_HOURS) return;
  void check().then(() => tell({ message: null }));
}

async function install() {
  if (now.doing) return;
  if (!Stash.mayInstall()) {
    tell({ message: { text: 'Allow Stash to install apps, come back here, then tap Update again. Android asks for this once.', bad: false } });
    return Stash.askToInstall();
  }
  tell({ doing: 'downloading', percent: 0, message: null });
  // Looked up again, because a newer version may have come out since.
  try { if (await look()) await Stash.installUpdate(Stash.getSetting('update')); tell({ doing: null }); }
  catch (e) { tell({ doing: null, message: { text: messageOf(e), bad: true } }); }
}

/** Offers the new version. Shows nothing when there is none. */
export function UpdateCard({ canHide = false }: { canHide?: boolean }) {
  const { found, hidden, doing, percent, message } = useUpdate();
  const { step } = useQueue();
  if (!found || (canHide && hidden)) return null;
  const busy = doing === 'downloading' || doing === 'installing';
  return (
    <View style={s.box}>
      <T kind="bold">Update available: Stash {found.version}</T>
      {!!found.notes && <T kind="quiet">{found.notes}</T>}
      {busy
        ? <>
            <T>{doing === 'downloading' ? `Downloading the update, ${percent}%` : 'Getting ready to install. Android asks you first.'}</T>
            <View style={s.track}><View style={[s.done, { width: `${percent}%` }]} /></View>
            <T kind="quiet">Keep Stash open. It closes by itself when the update is installed.</T>
          </>
        : <Button label="Update" disabled={!!step} onPress={install} />}
      {!!step && !busy && <T kind="quiet">You can update when the current video is saved.</T>}
      {message && <T kind={message.bad ? 'error' : 'semi'} accessibilityLiveRegion="polite">{message.text}</T>}
      {canHide && !busy && <LinkButton label="Not now" onPress={() => { Stash.setSetting('updateHidden', String(found.versionCode)); tell({ hidden: true }); }} />}
    </View>
  );
}

export function UpdateSection() {
  const { found, doing, message } = useUpdate();
  if (found) return <UpdateCard />;
  return (
    <>
      <T kind="quiet">Stash looks for a new version when you open it, and asks before installing. Your videos and settings stay.</T>
      <Button look="dashed" label={doing === 'checking' ? 'Checking' : 'Check for updates'} disabled={!!doing} onPress={check} />
      {message && <T kind={message.bad ? 'error' : 'semi'} accessibilityLiveRegion="polite">{message.text}</T>}
    </>
  );
}

const s = StyleSheet.create({
  box: { padding: 16, gap: 12, borderRadius: 14, backgroundColor: C.card },
  track: { height: 8, borderRadius: 4, backgroundColor: C.line, overflow: 'hidden' },
  done: { height: 8, backgroundColor: C.ink },
});
