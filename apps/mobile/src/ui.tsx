import type { AppId } from '@stash/shared';
import { LinearGradient } from 'expo-linear-gradient';
import type { ReactNode } from 'react';
import { Pressable, StyleSheet, Text, View, type StyleProp, type TextProps, type TextStyle, type ViewStyle } from 'react-native';
import Svg, { Circle, Path } from 'react-native-svg';

export const C = { ground: '#e6ebf1', card: '#fff', ink: '#14171c', quiet: '#4c5665', line: '#d5dce5', edge: '#c5ced9', red: '#b00020' };

/** Each app keeps its own colour. Instagram is a gradient, with a plain colour for thin lines. */
export const APP_LOOK: Record<AppId, { colours: [string, string, ...string[]]; line: string; deep: string }> = {
  youtube: { colours: ['#e0002d', '#e0002d'], line: '#e0002d', deep: '#b80025' },
  instagram: { colours: ['#7a2fc0', '#c4206e', '#d03c18'], line: '#c4206e', deep: '#7a1f6b' },
  x: { colours: ['#0f1419', '#0f1419'], line: '#0f1419', deep: '#2b333c' },
};

export const FONT = { text: 'Figtree_400Regular', semi: 'Figtree_600SemiBold', bold: 'Figtree_700Bold', head: 'BricolageGrotesque_700Bold', brand: 'BricolageGrotesque_800ExtraBold' };

/** A background in an app's colours. */
export function AppFill({ app, style, children }: { app: AppId; style?: StyleProp<ViewStyle>; children?: ReactNode }) {
  return <LinearGradient colors={APP_LOOK[app].colours} locations={app === 'instagram' ? [0, 0.55, 1] : undefined} start={{ x: 0, y: 0.3 }} end={{ x: 1, y: 0.7 }} style={style}>{children}</LinearGradient>;
}

export const Dot = ({ app, size = 14 }: { app: AppId; size?: number }) => <AppFill app={app} style={{ width: size, height: size, borderRadius: size * 0.3 }} />;

const KINDS = StyleSheet.create({
  brand: { fontFamily: FONT.brand, fontSize: 25 },
  title: { fontFamily: FONT.head, fontSize: 27, lineHeight: 32 },
  heading: { fontFamily: FONT.head, fontSize: 21, lineHeight: 27 },
  text: { fontFamily: FONT.text, fontSize: 16, lineHeight: 23 },
  semi: { fontFamily: FONT.semi, fontSize: 16, lineHeight: 22 },
  bold: { fontFamily: FONT.bold, fontSize: 16, lineHeight: 21 },
  quiet: { fontFamily: FONT.text, fontSize: 15, lineHeight: 21, color: C.quiet },
  error: { fontFamily: FONT.semi, fontSize: 15, lineHeight: 21, color: C.red },
});
export function T({ kind = 'text', style, ...rest }: TextProps & { kind?: keyof typeof KINDS; style?: StyleProp<TextStyle> }) {
  return <Text {...rest} style={[{ color: C.ink }, KINDS[kind], style]} />;
}

const PATHS = {
  menu: 'M4 6.5h16M4 12h16M4 17.5h16',
  close: 'M5.5 5.5l13 13M18.5 5.5l-13 13',
  back: 'M15 5l-7 7l7 7',
  play: 'M7 4.5v15l12-7.5z',
  pause: 'M8 5v14M16 5v14',
  music: 'M9 18V6l10-2v12M9 18a3 3 0 1 1-6 0a3 3 0 0 1 6 0M19 16a3 3 0 1 1-6 0a3 3 0 0 1 6 0',
  search: 'M17 17l4 4M4 11a7 7 0 1 0 14 0a7 7 0 1 0-14 0',
  grid: 'M4 4h6v6H4zM14 4h6v6h-6zM4 14h6v6H4zM14 14h6v6h-6z',
  names: 'M4 6h16M4 12h16M4 18h16',
  details: 'M4 6h9M17 6h3M4 12h9M17 12h3M4 18h9M17 18h3',
};
export type IconName = keyof typeof PATHS | 'person';
export function Icon({ name, size = 24, colour = C.ink }: { name: IconName; size?: number; colour?: string }) {
  if (name === 'person') return <Svg width={size} height={size} viewBox="0 0 24 24"><Circle cx={12} cy={8} r={4.4} fill={colour} /><Path d="M3.6 21a8.4 7.4 0 0 1 16.8 0Z" fill={colour} /></Svg>;
  return <Svg width={size} height={size} viewBox="0 0 24 24" fill="none"><Path d={PATHS[name]} fill={name === 'play' ? colour : 'none'} stroke={colour} strokeWidth={2.3} strokeLinecap="round" strokeLinejoin="round" /></Svg>;
}

export function IconButton({ name, label, onPress, colour, expanded }: { name: IconName; label: string; onPress: () => void; colour?: string; expanded?: boolean }) {
  return <Pressable accessibilityRole="button" accessibilityLabel={label} accessibilityState={{ expanded }} onPress={onPress} style={s.icon}><Icon name={name} colour={colour} /></Pressable>;
}

export function Button({ label, onPress, app, look = 'dark', disabled }: { label: string; onPress: () => void; app?: AppId; look?: 'dark' | 'dashed' | 'red'; disabled?: boolean }) {
  const text = <T kind="bold" style={{ fontSize: 17, color: look === 'dashed' ? C.ink : '#fff' }}>{label}</T>;
  return (
    <Pressable accessibilityRole="button" disabled={disabled} onPress={onPress} style={({ pressed }) => ({ opacity: pressed || disabled ? 0.7 : 1 })}>
      {app && look === 'dark' ? <AppFill app={app} style={s.button}>{text}</AppFill> : <View style={[s.button, look === 'dashed' ? s.dashed : { backgroundColor: look === 'red' ? C.red : C.ink }]}>{text}</View>}
    </Pressable>
  );
}

/** A small button that stays dark while it is the chosen one. */
export function Chip({ label, on = false, onPress, look, colour = C.ink, disabled }: { label: string; on?: boolean; onPress: () => void; look?: 'dashed'; colour?: string; disabled?: boolean }) {
  return <Pressable accessibilityRole="button" accessibilityState={{ selected: on, disabled }} disabled={disabled} onPress={onPress} style={[s.chip, look === 'dashed' && s.chipDashed, on && s.chipOn]}><T kind="bold" style={{ color: on ? '#fff' : colour }}>{label}</T></Pressable>;
}

/** Text with a line under it. Android cuts off a normal underline in this font, so the line is a border. */
export function LinkText({ label, colour = C.ink }: { label: string; colour?: string }) {
  return <View style={{ alignSelf: 'flex-start', borderBottomWidth: 2, borderBottomColor: colour }}><T kind="bold" style={{ color: colour }}>{label}</T></View>;
}

export function LinkButton({ label, onPress, disabled }: { label: string; onPress: () => void; disabled?: boolean }) {
  return <Pressable accessibilityRole="button" disabled={disabled} onPress={onPress} style={s.link}><LinkText label={label} /></Pressable>;
}

export const field = StyleSheet.create({
  input: { minHeight: 50, paddingHorizontal: 14, borderWidth: 2, borderColor: C.edge, borderRadius: 12, backgroundColor: C.card, fontFamily: FONT.text, fontSize: 16, color: C.ink },
}).input;

const s = StyleSheet.create({
  icon: { width: 46, height: 46, alignItems: 'center', justifyContent: 'center' },
  button: { minHeight: 54, paddingHorizontal: 20, borderRadius: 14, alignItems: 'center', justifyContent: 'center' },
  dashed: { minHeight: 48, borderWidth: 2, borderStyle: 'dashed', borderColor: '#6b7686' },
  chip: { minHeight: 48, justifyContent: 'center', paddingHorizontal: 14, borderWidth: 2, borderColor: C.edge, borderRadius: 12, backgroundColor: C.card },
  chipDashed: { borderStyle: 'dashed', borderColor: '#6b7686' },
  chipOn: { backgroundColor: C.ink, borderColor: C.ink },
  link: { minHeight: 44, justifyContent: 'center', paddingHorizontal: 6 },
});
