import { useEffect, useState } from 'react';
import { APPS, type Health, type Settings } from '@stash/shared';
import { api, formatSize, plural } from '../api.ts';
import { Icon } from '../components/Icon.tsx';
import { useStore } from '../store.tsx';

const BROWSERS = [['', 'Do not use a login'], ['chrome', 'Chrome'], ['safari', 'Safari'], ['firefox', 'Firefox'], ['brave', 'Brave'], ['edge', 'Edge']];
const QUALITIES = [['2160', '2160p (4K)'], ['1440', '1440p'], ['1080', '1080p'], ['720', '720p'], ['480', '480p'], ['360', '360p'], ['audio', 'Audio only']];

export function Profile() {
  const { library, settings, setSettings, act } = useStore();
  const [editing, setEditing] = useState(false);
  const [name, setName] = useState('');
  const [username, setUsername] = useState('');
  const [health, setHealth] = useState<Health | null>(null);
  useEffect(() => { api.health().then(setHealth, () => {}); }, []);
  if (!settings) return null;

  const { videos, apps, root, inDocker } = library!;
  const save = (patch: Partial<Settings>) => act(async () => setSettings(await api.saveSettings(patch)));
  const own = apps.reduce((n, a) => n + a.folders.filter((f) => !f.isDefault).length, 0);
  const seconds = videos.reduce((n, v) => n + (v.duration ?? 0), 0);
  const watch = seconds >= 5400 ? `about ${Math.round(seconds / 3600)} hours` : plural(Math.max(1, Math.round(seconds / 60)), 'minute');
  const stats = APPS.map((a) => {
    const mine = videos.filter((v) => v.app === a.id);
    return { ...a, videos: mine.length, folders: apps.find((x) => x.id === a.id)!.folders.length, size: mine.reduce((n, v) => n + v.size, 0) };
  });
  const total = stats.reduce((n, s) => n + s.size, 0);

  return (
    <div className="page profile">
      <section className="who">
        <span className="avatar large"><Icon name="person" size={70} /></span>
        {editing ? (
          <form onSubmit={async (e) => { e.preventDefault(); if (await save({ name, username: username.replace(/^@/, '') })) setEditing(false); }}>
            <label className="field">Name<input autoFocus value={name} onChange={(e) => setName(e.target.value)} /></label>
            <label className="field">Username<input value={username} onChange={(e) => setUsername(e.target.value)} /></label>
            <div className="row"><button className="button dark">Save changes</button><button type="button" className="text-button" onClick={() => setEditing(false)}>Cancel</button></div>
          </form>
        ) : <>
          <div><h1>{settings.name || 'Add your name'}</h1>{settings.username && <p className="quiet">@{settings.username}</p>}<p className="quiet">Joined {new Date(settings.joined).toLocaleDateString('en-IN', { day: 'numeric', month: 'long', year: 'numeric' })}</p></div>
          <div className="row"><button className="button dark" onClick={() => { setName(settings.name); setUsername(settings.username); setEditing(true); }}>Edit profile</button></div>
        </>}
      </section>
      <div className="profile-main">
        <section>
          <h2>Your library</h2>
          <p className="summary">You have saved <b>{plural(videos.length, 'video')}</b>{seconds > 0 && <>, <b>{watch}</b> to watch</>}. They use <b>{formatSize(total)}</b>, and you made <b>{plural(own, 'subfolder')}</b> of your own.</p>
          {total > 0 && <div className="usage" role="img" aria-label={stats.map((s) => `${s.name} ${formatSize(s.size)}`).join(', ')}>{stats.filter((s) => s.size).map((s) => <span key={s.id} className={`app-${s.id}`} style={{ flexGrow: s.size }} />)}</div>}
          <div className="details"><table>
            <thead><tr><th scope="col">App</th><th scope="col" className="num">Videos</th><th scope="col" className="num">Subfolders</th><th scope="col" className="num">Size</th></tr></thead>
            <tbody>{stats.map((s) => <tr key={s.id}><th scope="row"><span className="cell"><span className={`dot small app-${s.id}`} />{s.name}</span></th><td className="num">{s.videos}</td><td className="num">{s.folders}</td><td className="num">{formatSize(s.size)}</td></tr>)}</tbody>
          </table></div>
          <p className="quiet">Everything is on this computer, in <span className="root">{root}</span></p>
        </section>
        <section>
          <h2>When you save</h2>
          <div className="two">
            <label className="field">Usual quality<select value={settings.quality} onChange={(e) => save({ quality: e.target.value })}>{QUALITIES.map(([v, l]) => <option key={v} value={v}>{l}</option>)}</select></label>
            <label className="field">Login for Instagram and X<select disabled={inDocker} value={inDocker ? '' : settings.loginFrom} onChange={(e) => save({ loginFrom: e.target.value })}>{BROWSERS.map(([v, l]) => <option key={v} value={v}>{l}</option>)}</select></label>
          </div>
          <p className="quiet">{inDocker && 'Logins do not work in Docker. Use npm start when a post needs one. '}Some posts only open when you are logged in. Choosing a browser lets the downloader use your login there. Saving a lot this way can get an account limited, so leave it off until a post needs it.</p>
        </section>
        {health && <section>
          <h2>Downloader</h2>
          {health.ytdlp && health.ffmpeg
            ? <p>yt-dlp {health.ytdlp} is ready. If downloads start failing, run <code>{inDocker ? 'npm run docker:update' : 'brew upgrade yt-dlp'}</code> in Terminal.</p>
            : <p className="notice">{[!health.ytdlp && 'yt-dlp', !health.ffmpeg && 'ffmpeg'].filter(Boolean).join(' and ')} is missing. In Terminal, run <code>brew install yt-dlp ffmpeg</code>, then start Stash again.</p>}
        </section>}
      </div>
    </div>
  );
}
