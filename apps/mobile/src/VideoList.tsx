import { useState, type ReactElement } from 'react';
import { FlatList, Image, Pressable, StyleSheet, View } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import Stash from '../modules/stash-downloader/src';
import { formatSize, formatTime, useAbout, type Video } from './library';
import { APP_LOOK, AppFill, C, Dot, Icon, T } from './ui';

const VIEWS = [{ id: 'grid', label: 'Grid' }, { id: 'names', label: 'Names only' }, { id: 'details', label: 'Details' }] as const;
export type View3 = (typeof VIEWS)[number]['id'];

export function useView(): [View3, (v: View3) => void] {
  const [view, setView] = useState<View3>(() => VIEWS.find((v) => v.id === Stash.getSetting('view'))?.id ?? 'grid');
  return [view, (v) => { setView(v); Stash.setSetting('view', v); }];
}

export function ViewSwitch({ view, onChange, ground = C.card }: { view: View3; onChange: (v: View3) => void; ground?: string }) {
  return (
    <View style={[s.switch, { backgroundColor: ground }]}>
      {VIEWS.map((v) => <Pressable key={v.id} accessibilityRole="button" accessibilityLabel={v.label} accessibilityState={{ selected: view === v.id }} onPress={() => onChange(v.id)} style={[s.choice, view === v.id && { backgroundColor: C.ink }]}><Icon name={v.id} size={20} colour={view === v.id ? '#fff' : C.ink} /></Pressable>)}
    </View>
  );
}

export function VideoList({ videos, view, header, empty, onOpen, showFolder, tall = false, ground }: { videos: Video[]; view: View3; header: ReactElement; empty: string; onOpen: (v: Video) => void; showFolder: boolean; tall?: boolean; ground: string }) {
  const { bottom } = useSafeAreaInsets();
  const grid = view === 'grid';
  return (
    <FlatList
      key={grid ? 'grid' : 'rows'} style={{ backgroundColor: ground }} contentContainerStyle={{ paddingBottom: 28 + bottom }}
      data={videos} keyExtractor={(v) => v.uri} numColumns={grid ? 2 : 1} columnWrapperStyle={grid ? s.columns : undefined}
      keyboardShouldPersistTaps="handled" ListHeaderComponent={header} ListEmptyComponent={<T kind="quiet" style={s.empty}>{empty}</T>}
      renderItem={({ item }) => grid
        ? <Card video={item} tall={tall} showFolder={showFolder} onPress={() => onOpen(item)} />
        : <Row video={item} details={view === 'details'} onPress={() => onOpen(item)} />}
    />
  );
}

function Card({ video, tall, showFolder, onPress }: { video: Video; tall: boolean; showFolder: boolean; onPress: () => void }) {
  const info = useAbout(video);
  return (
    <Pressable accessibilityRole="button" accessibilityLabel={video.title} onPress={onPress} style={s.card}>
      <View style={[s.picture, { aspectRatio: tall ? 0.86 : 1.62 }]}>
        {info?.picture ? <Image source={{ uri: info.picture }} style={StyleSheet.absoluteFill} resizeMode="cover" />
          : info && <AppFill app={video.id} style={s.noPicture}><Icon name={video.isAudio ? 'music' : 'grid'} size={34} colour="#fff" /></AppFill>}
        {!!info?.duration && <T kind="semi" style={s.time}>{formatTime(info.duration)}</T>}
      </View>
      <T kind="bold" numberOfLines={2}>{video.title}</T>
      <View style={s.where}>{showFolder && <Dot app={video.id} size={12} />}<T kind="quiet" numberOfLines={1} style={{ flex: 1 }}>{showFolder ? video.folder : formatSize(video.size)}</T></View>
    </Pressable>
  );
}

function Row({ video, details, onPress }: { video: Video; details: boolean; onPress: () => void }) {
  return (
    <Pressable accessibilityRole="button" accessibilityLabel={video.title} onPress={onPress} style={s.row}>
      {video.isAudio ? <View style={s.note}><Icon name="music" size={18} colour={APP_LOOK[video.id].line} /></View> : <Dot app={video.id} />}
      <View style={{ flex: 1 }}><T kind="semi" numberOfLines={details ? 2 : 1}>{details ? video.title : video.name}</T>{details && <Facts video={video} />}</View>
    </Pressable>
  );
}
function Facts({ video }: { video: Video }) {
  const info = useAbout(video);
  return <T kind="quiet">{[formatSize(video.size), video.type, info?.lines ? `${info.lines}p` : ''].filter(Boolean).join('   ')}</T>;
}

const s = StyleSheet.create({
  switch: { flexDirection: 'row', gap: 2, padding: 3, borderRadius: 14 },
  choice: { width: 44, height: 44, borderRadius: 11, alignItems: 'center', justifyContent: 'center' },
  columns: { gap: 14, paddingHorizontal: 16, marginBottom: 20 },
  empty: { paddingHorizontal: 16 },
  // Half the width, so a last video on its own does not stretch.
  card: { flex: 1, maxWidth: '48.2%', gap: 6 },
  picture: { borderRadius: 10, overflow: 'hidden', backgroundColor: C.line },
  noPicture: { flex: 1, alignItems: 'center', justifyContent: 'center' },
  time: { position: 'absolute', right: 6, bottom: 6, paddingHorizontal: 7, borderRadius: 6, backgroundColor: C.ink, color: '#fff', fontSize: 13, overflow: 'hidden' },
  where: { flexDirection: 'row', alignItems: 'center', gap: 7 },
  note: { width: 18, marginHorizontal: -2 },
  row: { flexDirection: 'row', alignItems: 'center', gap: 14, minHeight: 54, marginHorizontal: 16, paddingHorizontal: 16, paddingVertical: 10, backgroundColor: C.card, borderBottomWidth: 1, borderBottomColor: C.line },
});
