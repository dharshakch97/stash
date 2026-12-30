import { Pressable, StyleSheet, View } from 'react-native';
import { AppFill, C, Dot, LinkButton, T } from './ui';
import { remove, retry, useQueue, type Item } from './queue';

const nameOf = (i: Item) => i.name ?? i.text.match(/https?:\/\/(?:www\.)?(\S+)/)?.[1] ?? i.text;

/** What is being saved, what is waiting, and what did not work. */
export function QueueList() {
  const { items, step } = useQueue();
  if (!items.length) return null;
  const busy = items.some((i) => i.status !== 'failed');
  return (
    <View style={s.box}>
      {items.map((i) => (
        <View key={i.id} style={s.item}>
          <View style={s.row}>
            {i.app && <Dot app={i.app} />}
            <T kind="bold" numberOfLines={1} style={{ flex: 1 }}>{nameOf(i)}</T>
            {i.status !== 'failed' && <Pressable accessibilityRole="button" accessibilityLabel={`Cancel ${nameOf(i)}`} onPress={() => remove(i.id)} style={s.cancel}><T kind="bold" style={{ textDecorationLine: 'underline' }}>Cancel</T></Pressable>}
          </View>
          {i.copied && i.status !== 'failed' && <T kind="quiet">You copied this link.</T>}
          {i.status === 'waiting' && <T kind="quiet">Waiting</T>}
          {i.status === 'saving' && <>
            <T kind="quiet">{step ? `${step.text}${step.percent === null ? '' : `, ${step.percent}%`}` : 'Getting ready'}</T>
            <View style={s.track}>{i.app && <AppFill app={i.app} style={{ height: 8, width: `${step?.percent ?? 0}%` }} />}</View>
          </>}
          {i.status === 'failed' && <>
            <T kind="error">{i.error}</T>
            <View style={s.row}>{i.app && <LinkButton label="Try again" onPress={() => retry(i.id)} />}<LinkButton label="Remove" onPress={() => remove(i.id)} /></View>
          </>}
        </View>
      ))}
      {busy && <T kind="quiet">You can leave Stash. It keeps saving in the background.</T>}
    </View>
  );
}

const s = StyleSheet.create({
  box: { padding: 16, gap: 14, borderRadius: 14, backgroundColor: C.card },
  item: { gap: 6 },
  row: { flexDirection: 'row', alignItems: 'center', gap: 10 },
  cancel: { minHeight: 44, justifyContent: 'center', paddingLeft: 10 },
  track: { height: 8, borderRadius: 4, backgroundColor: C.line, overflow: 'hidden' },
});
