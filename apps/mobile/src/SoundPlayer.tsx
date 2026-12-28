import type { AppId } from '@stash/shared';
import type { VideoPlayer } from 'expo-video';
import { useEffect, useState } from 'react';
import { StyleSheet, View } from 'react-native';
import { formatTime } from './library';
import { AppFill, Icon, IconButton, T } from './ui';

/** Play, pause and seek for files with no picture. The video player's own buttons hide after a moment and leave a black box. */
export function SoundPlayer({ player, app }: { player: VideoPlayer; app: AppId }) {
  const [playing, setPlaying] = useState(player.playing);
  const [time, setTime] = useState(0);
  const [length, setLength] = useState(0);
  const [width, setWidth] = useState(1);
  const [drag, setDrag] = useState<number | null>(null);

  useEffect(() => {
    player.timeUpdateEventInterval = 0.25;
    const subs = [
      player.addListener('playingChange', ({ isPlaying }) => setPlaying(isPlaying)),
      player.addListener('timeUpdate', ({ currentTime }) => { setTime(currentTime); setLength(player.duration); }),
      player.addListener('statusChange', () => setLength(player.duration)),
    ];
    return () => subs.forEach((sub) => sub.remove());
  }, [player]);

  const go = (to: number) => { const at = Math.max(0, Math.min(length, to)); player.currentTime = at; setTime(at); };
  const toggle = () => {
    if (playing) return player.pause();
    if (length && time >= length - 0.3) go(0);
    player.play();
  };
  const at = (x: number) => Math.max(0, Math.min(1, x / width)) * length;
  const shown = drag ?? time;
  return (
    <AppFill app={app} style={s.box}>
      <Icon name="music" size={64} colour="#fff" />
      <View style={s.row}>
        <IconButton name={playing ? 'pause' : 'play'} label={playing ? 'Pause' : 'Play'} colour="#fff" onPress={toggle} />
        <View
          style={s.touch} accessible accessibilityRole="adjustable" accessibilityLabel="Position" accessibilityValue={{ text: `${formatTime(shown)} of ${formatTime(length)}` }}
          accessibilityActions={[{ name: 'increment' }, { name: 'decrement' }]} onAccessibilityAction={(e) => go(time + (e.nativeEvent.actionName === 'increment' ? 10 : -10))}
          onLayout={(e) => setWidth(e.nativeEvent.layout.width || 1)}
          onStartShouldSetResponder={() => length > 0} onResponderTerminationRequest={() => false}
          onResponderGrant={(e) => setDrag(at(e.nativeEvent.locationX))} onResponderMove={(e) => setDrag(at(e.nativeEvent.locationX))}
          onResponderRelease={(e) => { go(at(e.nativeEvent.locationX)); setDrag(null); }} onResponderTerminate={() => setDrag(null)}
        >
          <View pointerEvents="none" style={s.track}><View style={[s.done, { width: `${length ? (shown / length) * 100 : 0}%` }]} /></View>
        </View>
        <T kind="semi" style={s.time}>{formatTime(shown)} / {formatTime(length)}</T>
      </View>
    </AppFill>
  );
}

const s = StyleSheet.create({
  box: { borderRadius: 14, alignItems: 'center', gap: 22, paddingTop: 44, paddingBottom: 14, paddingHorizontal: 10 },
  row: { flexDirection: 'row', alignItems: 'center', gap: 8 },
  touch: { flex: 1, height: 44, justifyContent: 'center' },
  track: { height: 6, borderRadius: 3, backgroundColor: 'rgba(255,255,255,.35)', overflow: 'hidden' },
  done: { height: 6, backgroundColor: '#fff' },
  time: { color: '#fff', fontSize: 14, minWidth: 84, textAlign: 'right' },
});
