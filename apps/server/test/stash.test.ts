import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { after, test } from 'node:test';
import { cleanTitle, explain, extensionOf, findLink, fixedName, formatArgs, matchLink, percentOf, qualitiesFrom, readInfo, safeName, siteChanged, startQuality } from '@stash/shared';

const root = fs.mkdtempSync(path.join(os.tmpdir(), 'stash-test-'));
process.env.STASH_DIR = root;
const lib = await import('../src/library.ts');
after(() => fs.rmSync(root, { recursive: true, force: true }));

const put = (rel: string, text = rel) => { fs.mkdirSync(path.dirname(path.join(root, rel)), { recursive: true }); fs.writeFileSync(path.join(root, rel), text); };

test('links are matched to the right app and subfolder', () => {
  const cases: [string, string, string, string][] = [
    ['https://www.youtube.com/watch?v=dQw4w9WgXcQ&list=PL1&t=3s', 'youtube', 'Videos', 'https://www.youtube.com/watch?v=dQw4w9WgXcQ'],
    ['youtu.be/dQw4w9WgXcQ?si=abc', 'youtube', 'Videos', 'https://www.youtube.com/watch?v=dQw4w9WgXcQ'],
    ['https://m.youtube.com/shorts/abcdefghijk', 'youtube', 'Shorts', 'https://www.youtube.com/shorts/abcdefghijk'],
    ['https://www.instagram.com/reel/ABC123/?igsh=zzz', 'instagram', 'Reels', 'https://www.instagram.com/reel/ABC123/'],
    ['https://www.instagram.com/someone/p/ABC123/', 'instagram', 'Posts', 'https://www.instagram.com/p/ABC123/'],
    ['https://www.instagram.com/stories/someone/123456/', 'instagram', 'Stories', 'https://www.instagram.com/stories/someone/123456/'],
    ['https://twitter.com/someone/status/123?s=20', 'x', 'Videos', 'https://x.com/someone/status/123'],
  ];
  for (const [raw, app, folder, url] of cases) assert.deepEqual(matchLink(raw), { ok: true, app, folder, url });
  for (const bad of ['', 'hello there', 'https://youtube.com/@channel', 'https://instagram.com/someone', 'https://x.com/someone', 'https://evil.com/x.com/a/status/1', 'https://notyoutube.com/watch?v=dQw4w9WgXcQ', 'https://threads.com/@a/post/b', 'file:///etc/passwd']) {
    assert.equal(matchLink(bad).ok, false, bad);
  }
});

test('names are made safe in any language', () => {
  assert.equal(safeName('../../etc/passwd'), 'etc passwd');
  assert.equal(safeName('a/b:c?'), 'a b c');
  assert.equal(safeName('.hidden'), 'hidden');
  assert.equal(safeName('టమాటా రైస్ 🍅'), 'టమాటా రైస్ 🍅');
  assert.ok(Buffer.byteLength(safeName('అ'.repeat(300))) <= 200);
  assert.equal(safeName('///', 'Untitled'), 'Untitled');
});

test('links at the end of X titles are left out', () => {
  assert.equal(cleanTitle('Someone - A nice clip https://t.co/AbC123'), 'Someone - A nice clip');
  assert.equal(cleanTitle('🦇 - https://t.co/FIC7a6zhza'), '🦇');
  assert.equal(cleanTitle('https://t.co/AbC123'), 'https://t.co/AbC123');
  assert.equal(cleanTitle('How https://t.co/x works'), 'How https://t.co/x works');
  assert.equal(cleanTitle("Anirudh - Nolan &amp; Anirudh&#39;s instant Drugs https://t.co/AbC123"), "Anirudh - Nolan & Anirudh's instant Drugs");
  assert.equal(cleanTitle('A &amp;lt; B & C &#x1F987; &#9999999; &unknown;'), 'A &lt; B & C 🦇 &#9999999; &unknown;');
});

test('folders cannot point outside Stash', () => {
  for (const bad of ['..', '../..', 'a/b', '', '.stash']) assert.throws(() => lib.folderPath('youtube', bad), bad);
  assert.throws(() => lib.folderPath('threads', 'Videos'));
});

test('the library follows the real folder, and notes follow a moved file', () => {
  put('YouTube/Videos/one.mp4');
  put('YouTube/Videos/readme.txt');
  let l = lib.scan();
  assert.equal(l.videos.length, 1);
  const id = l.videos[0].id;
  lib.updateVideo(id, { note: 'keep me', position: 12 });

  fs.mkdirSync(path.join(root, 'YouTube/Cooking'));
  fs.renameSync(path.join(root, 'YouTube/Videos/one.mp4'), path.join(root, 'YouTube/Cooking/renamed.mp4'));
  l = lib.scan();
  assert.deepEqual(l.videos.map((v) => [v.id, v.title, v.folder, v.note]), [[id, 'renamed', 'Cooking', 'keep me']]);
  assert.ok(l.apps[0].folders.some((f) => f.name === 'Cooking' && !f.isDefault));

  fs.rmSync(path.join(root, 'YouTube/Cooking/renamed.mp4'));
  assert.equal(lib.scan().videos.length, 0);
});

test('notes follow a moved file whose inode changed, but only when the match is certain', () => {
  const when = new Date('2026-01-02T03:04:05Z');
  // A copy with the same time has a new inode, which is how a move looks from inside Docker.
  const copy = (from: string, to: string) => { put(to, fs.readFileSync(path.join(root, from), 'utf8')); fs.utimesSync(path.join(root, to), when, when); };
  const start = (rel: string, text: string) => {
    put(rel, text); fs.utimesSync(path.join(root, rel), when, when);
    const v = lib.scan().videos.find((x) => x.path === path.normalize(rel))!;
    lib.updateVideo(v.id, { note: text });
    return v.id;
  };
  const find = (rel: string) => lib.scan().videos.find((v) => v.path === path.normalize(rel))!;

  const id = start('Instagram/Reels/m.mp4', 'moved note');
  copy('Instagram/Reels/m.mp4', 'Instagram/Posts/m.mp4');
  fs.rmSync(path.join(root, 'Instagram/Reels/m.mp4'));
  assert.deepEqual([find('Instagram/Posts/m.mp4').id, find('Instagram/Posts/m.mp4').note], [id, 'moved note']);

  start('Instagram/Reels/n.mp4', 'unsure');
  copy('Instagram/Reels/n.mp4', 'Instagram/Posts/n1.mp4');
  copy('Instagram/Reels/n.mp4', 'Instagram/Posts/n2.mp4');
  fs.rmSync(path.join(root, 'Instagram/Reels/n.mp4'));
  assert.equal(find('Instagram/Posts/n1.mp4').note, '');
  assert.equal(find('Instagram/Posts/n2.mp4').note, '');
});

test('moving and renaming change the real file and never overwrite', () => {
  put('X/Videos/a.mp4', 'first');
  put('X/Videos/b.mp4', 'second!');
  const b = lib.scan().videos.find((v) => v.title === 'b')!;
  assert.equal(lib.updateVideo(b.id, { title: 'a' }).file, 'a (2).mp4');
  assert.equal(fs.readFileSync(path.join(root, 'X/Videos/a.mp4'), 'utf8'), 'first');
  lib.createFolder('x', 'Tech clips');
  assert.equal(lib.updateVideo(b.id, { folder: 'Tech clips' }).path, path.join('X', 'Tech clips', 'a (2).mp4'));
  assert.throws(() => lib.updateVideo(b.id, { folder: 'Nope' }));
  assert.throws(() => lib.updateVideo(b.id, { title: '  ' }));
});

test('subfolders can be created, renamed and removed only when safe', () => {
  assert.throws(() => lib.createFolder('x', 'Tech clips'), /already/);
  assert.throws(() => lib.renameFolder('x', 'Videos', 'Other'));
  assert.throws(() => lib.deleteFolder('x', 'Tech clips'), /first/);
  lib.renameFolder('x', 'Tech clips', 'Code');
  assert.ok(lib.scan().videos.some((v) => v.folder === 'Code'));
  lib.createFolder('x', 'Empty');
  lib.deleteFolder('x', 'Empty');
  assert.ok(!fs.existsSync(path.join(root, 'X/Empty')));
});

test('qualities use the shorter side, so upright videos are labelled correctly', () => {
  const q = qualitiesFrom([
    { width: 1080, height: 1920, vcodec: 'avc1', acodec: 'none', filesize: 900 },
    { width: 716, height: 1272, vcodec: 'avc1', acodec: 'none', filesize: 500 },
    { vcodec: 'none', acodec: 'mp4a', filesize: 100, tbr: 128 },
  ], 10);
  assert.deepEqual(q, [{ id: '1080', label: '1080p', size: 1000 }, { id: '720', label: '720p', size: 600 }, { id: 'mp3', label: 'MP3', size: 306250 }, { id: 'audio', label: 'M4A', size: 100 }]);
  assert.equal(qualitiesFrom([{ url: 'x' }], null)[0].id, 'best');
  assert.ok(formatArgs('720').includes('res:720,vcodec:h264,acodec:aac'));
});

test('MP3 and M4A are offered only when there is sound, and get the right file type', () => {
  assert.deepEqual(formatArgs('mp3').slice(-5), ['-x', '--audio-format', 'mp3', '--audio-quality', '0']);
  assert.deepEqual(['mp3', 'audio', '720', 'best'].map(extensionOf), ['.mp3', '.m4a', '.mp4', '.mp4']);
  const link = { app: 'x' as const, folder: 'Videos' };
  const gif = readInfo({ title: 'g', formats: [{ height: 480, width: 480, url: 'https://video.twimg.com/tweet_video/a.mp4' }] }, link);
  assert.deepEqual([gif.folder, gif.qualities.map((q) => q.id)], ['GIFs', ['480']]);
  const silent = readInfo({ title: 's', formats: [{ height: 240, width: 320, vcodec: 'avc1', acodec: 'none' }] }, link);
  assert.deepEqual(silent.qualities.map((q) => q.id), ['240']);
  const post = readInfo({ title: 'p', duration: 53, formats: [{ height: 720, width: 1280, tbr: 1000 }] }, link);
  assert.equal(post.qualities.find((q) => q.id === 'audio')?.size, 848000);
  assert.throws(() => readInfo({ is_live: true }, link), /live/);
  assert.throws(() => readInfo({ entries: [] }, link), /no video/);
});

test('the save screen starts on the usual choice, or the nearest below it', () => {
  const has = (...ids: string[]) => ids.map((id) => ({ id, label: id, size: null }));
  assert.equal(startQuality(has('1080', '720', 'mp3'), 'mp3'), 'mp3');
  assert.equal(startQuality(has('2160', '720', '480'), '1080'), '720');
  assert.equal(startQuality(has('2160', '1080', '480'), 'mp3'), '1080');
  assert.equal(startQuality(has('720'), '360'), '720');
});

test('progress counts sound as the last part of a video, but as everything for audio', () => {
  assert.equal(percentOf('PROG 50 100 NA avc1', '1080'), 46);
  assert.equal(percentOf('PROG 50 NA 100 none', '1080'), 96);
  assert.equal(percentOf('PROG 50 100 NA none', 'mp3'), 46);
  assert.equal(percentOf('POST', 'mp3'), null);
});

test('the link is found in text shared from another app', () => {
  const url = (text: string) => { const l = findLink(text); return l.ok ? l.url : l.app; };
  assert.equal(url('Watch "A video" on YouTube\nhttps://youtu.be/jNQXAC9IVRw?si=abc'), 'https://www.youtube.com/watch?v=jNQXAC9IVRw');
  assert.equal(url('Nice (https://x.com/someone/status/2137188842902024231?s=19).'), 'https://x.com/someone/status/2137188842902024231');
  assert.equal(url('https://example.com and https://www.instagram.com/reel/AbCd123/?igsh=x'), 'https://www.instagram.com/reel/AbCd123/');
  assert.equal(url('https://example.com https://www.threads.net/@a/post/b'), 'threads');
  assert.equal(url('https://example.com'), null);
  assert.equal(url('youtube.com/watch?v=jNQXAC9IVRw'), 'https://www.youtube.com/watch?v=jNQXAC9IVRw');
  assert.equal(findLink('no link here').ok, false);
});

test('HTML codes are read before a title becomes a file name', () => {
  const link = { app: 'x' as const, folder: 'Videos' };
  const name = (title: string) => readInfo({ title, formats: [] }, link).title;
  assert.equal(name('Tom &amp; Jerry&#39;s &#x201C;best&#8221;'), 'Tom & Jerry\'s “best”');
  for (const title of ['a &lt;b&gt; &quot;c&quot;', 'a &#60;b&#62; &#34;c&#34;', 'a &#x3c;b&#x3E; &#x22;c&#x22;']) assert.doesNotMatch(name(title), /[<>"&;]/);
  assert.doesNotMatch(name('..&#47;..&#x2F;etc'), /\//);
  assert.equal(fixedName('Nolan &amp; Anirudh'), 'Nolan & Anirudh');
  for (const fine of ['Nolan & Anirudh', 'AT&T; more', 'plain']) assert.equal(fixedName(fine), null);
});

test('fixing a name never overwrites a file, and keeps the note', () => {
  put('X/Videos/A &amp; B.mp4', 'coded'); put('X/Videos/A & B.mp4', 'already there');
  const find = (title: string) => lib.scan().videos.find((v) => v.app === 'x' && v.title === title)!;
  const old = find('A &amp; B');
  lib.updateVideo(old.id, { note: 'keep me', position: 7 });
  lib.updateVideo(old.id, { title: fixedName(old.title)! });
  const now = find('A & B (2)');
  assert.deepEqual([now.id, now.note, now.position], [old.id, 'keep me', 7]);
  assert.equal(fs.readFileSync(path.join(root, 'X/Videos/A & B.mp4'), 'utf8'), 'already there');
  assert.equal(fs.readFileSync(path.join(root, 'X/Videos/A & B (2).mp4'), 'utf8'), 'coded');
  for (const v of [now, find('A & B')]) lib.deleteVideo(v.id);
});

test('only errors that a newer yt-dlp may fix lead to an update', () => {
  for (const e of ['unable to download video data: HTTP Error 403: Forbidden', '[youtube] x: Unable to extract player response', '[youtube] x: nsig extraction failed', '[X] 1: Requested format is not available', "[Instagram] a: KeyError('items'); please report this issue on https://github.com/yt-dlp/yt-dlp/issues"])
    assert.equal(siteChanged(`WARNING: old\nERROR: ${e}`), true, e);
  for (const e of ['[youtube] x: Sign in to confirm you’re not a bot', '[Instagram] a: login required', 'HTTP Error 404: Not Found', '[youtube] x: Private video', '[Errno 7] No address associated with hostname', 'The read operation timed out; please report this issue on x', ''])
    assert.equal(siteChanged(`ERROR: ${e}`), false, e);
});

test('errors say what to do', () => {
  assert.match(explain("ERROR: [youtube] x: Unable to download API page: [Errno 7] No address associated with hostname", 'youtube', ''), /internet connection/);
  assert.match(explain('ERROR: [Instagram] x: login required', 'instagram', 'Use the profile page.'), /profile page/);
  assert.match(explain("ERROR: [youtube] Sign in to confirm you're not a bot", 'youtube', ''), /not a bot/);
  assert.match(explain('', 'x', ''), /could not be downloaded/);
});
