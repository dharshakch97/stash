const PATHS = {
  menu: 'M4 6.5h16M4 12h16M4 17.5h16',
  close: 'M5.5 5.5l13 13M18.5 5.5l-13 13',
  search: 'M17 17l4 4M4 11a7 7 0 1 0 14 0a7 7 0 1 0-14 0',
  grid: 'M4 4h6v6H4zM14 4h6v6h-6zM4 14h6v6H4zM14 14h6v6h-6z',
  names: 'M4 6h16M4 12h16M4 18h16',
  details: 'M4 6h9M17 6h3M4 12h9M17 12h3M4 18h9M17 18h3',
  music: 'M9 18V6l10-2v12M9 18a3 3 0 1 1-6 0a3 3 0 0 1 6 0M19 16a3 3 0 1 1-6 0a3 3 0 0 1 6 0',
};

export function Icon({ name, size = 22 }: { name: keyof typeof PATHS | 'person'; size?: number }) {
  if (name === 'person') {
    return <svg aria-hidden="true" width={size} height={size} viewBox="0 0 24 24" fill="currentColor"><circle cx="12" cy="8" r="4.4" /><path d="M3.6 21a8.4 7.4 0 0 1 16.8 0Z" /></svg>;
  }
  return <svg aria-hidden="true" width={size} height={size} viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.3" strokeLinecap="round" strokeLinejoin="round"><path d={PATHS[name]} /></svg>;
}
