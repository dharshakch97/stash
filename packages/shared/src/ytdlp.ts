import type { AppId } from './index.ts';

/** Turns yt-dlp's error into something a person can act on. The original text is kept at the end. */
export function explain(stderr: string, app: AppId, loginHelp: string, updateHelp = 'Update yt-dlp, then try again.'): string {
  const line = stderr.split('\n').filter((l) => l.startsWith('ERROR')).pop()?.replace(/^ERROR:\s*/, '').trim() ?? '';
  const l = line.toLowerCase();
  let help = '';
  if (/not a bot|sign in to confirm/.test(l)) help = 'YouTube is asking to confirm you are not a bot. Wait a while, then try again.';
  else if (/no video|there is no video|unsupported url/.test(l)) help = 'There is no video at that link.';
  else if (/login|log in|cookies|private|rate-limit|registered users|not available.*(logged|authentic)/.test(l)) help = app === 'youtube' ? 'This video is private or needs a login.' : loginHelp;
  else if (/http error 404|video unavailable|has been removed|does not exist/.test(l)) help = 'That video was not found. It may have been deleted.';
  else if (/requested format/.test(l)) help = 'That quality is not available. Choose another.';
  else if (/http error 403|unable to extract|nsig|signature/.test(l)) help = `The site refused the download or has changed something. ${updateHelp}`;
  else if (/getaddrinfo|resolve|timed out|connection|network/.test(l)) help = 'Could not reach the site. Check your internet connection.';
  return [help || 'The video could not be downloaded.', line && `(${line.slice(0, 300)})`].filter(Boolean).join(' ');
}

export function formatArgs(quality: string): string[] {
  if (quality === 'audio') return ['-f', 'ba[ext=m4a]/ba/b', '-x', '--audio-format', 'm4a'];
  // "res" is the shorter side, so 1080 also means 1080 wide for upright videos. H.264 plays everywhere.
  const sort = quality === 'best' ? 'vcodec:h264,acodec:aac' : `res:${quality},vcodec:h264,acodec:aac`;
  return ['-f', 'bv*+ba/b', '-S', sort, '--merge-output-format', 'mp4', '--remux-video', 'mp4'];
}
