/**
 * The music tile in About: shows what I'm playing on Spotify (or played last), from
 * /api/now-playing (netlify/functions/now-playing.mjs), and plays a preview of it in
 * Spotify's own embed player. If the function isn't set up, the tile keeps its plain text.
 *
 * Spotify's player script only loads when someone presses play, so nothing is fetched
 * from Spotify just by visiting. Signed-out visitors hear Spotify's 30-second preview.
 */

interface NowPlaying {
  isPlaying: boolean;
  playedAt: string | null;
  /** How far into the song, and its length, when the server asked Spotify (only while playing). */
  progressMs?: number | null;
  durationMs?: number | null;
  track: { id: string; title: string; artists: string; album: string; image: string | null; url: string };
}

// The parts of Spotify's iFrame API this uses: https://developer.spotify.com/documentation/embeds
interface EmbedController {
  loadUri(uri: string): void;
  play(): void;
  pause(): void;
  addListener(event: 'ready', cb: () => void): void;
}
interface IFrameAPI {
  createController(
    el: HTMLElement,
    options: { uri: string; width?: string | number; height?: string | number },
    cb: (controller: EmbedController) => void,
  ): void;
}
declare global {
  interface Window {
    onSpotifyIframeApiReady?: (api: IFrameAPI) => void;
  }
}

const ENDPOINT = '/api/now-playing';
/** Ask again this often while the page is visible; skipping a song shows up within this. */
const POLL_MS = 15_000;
/** Spotify takes a moment to report the next song, so check a little after one should end. */
const SONG_END_GRACE_MS = 3_000;

let iframeApi: Promise<IFrameAPI> | null = null;
function loadIframeApi(): Promise<IFrameAPI> {
  iframeApi ??= new Promise((resolve, reject) => {
    window.onSpotifyIframeApiReady = resolve;
    const script = document.createElement('script');
    script.src = 'https://open.spotify.com/embed/iframe-api/v1';
    script.async = true;
    script.onerror = () => {
      iframeApi = null;
      reject(new Error('Spotify player failed to load'));
    };
    document.head.append(script);
  });
  return iframeApi;
}

const relative = new Intl.RelativeTimeFormat('en', { numeric: 'auto' });
function ago(iso: string) {
  const minutes = Math.round((Date.parse(iso) - Date.now()) / 60_000);
  if (Math.abs(minutes) < 60) return relative.format(minutes, 'minute');
  const hours = Math.round(minutes / 60);
  if (Math.abs(hours) < 24) return relative.format(hours, 'hour');
  return relative.format(Math.round(hours / 24), 'day');
}

export function initSpotify() {
  const found = document.querySelector<HTMLElement>('[data-spotify]');
  if (!found) return;
  const tile: HTMLElement = found;
  const q = <T extends HTMLElement>(sel: string) => tile.querySelector<T>(sel)!;
  const fallback = q('[data-np-fallback]');
  const box = q('[data-np]');
  const art = q<HTMLImageElement>('[data-np-art]');
  const label = q('[data-np-label]');
  const title = q<HTMLAnchorElement>('[data-np-title]');
  const artist = q('[data-np-artist]');
  const button = q<HTMLButtonElement>('[data-np-play]');
  const playerBox = q('[data-np-player]');

  let current: NowPlaying['track'] | null = null;
  let controller: EmbedController | null = null;
  let loadedId: string | null = null;
  let open = false;

  function render(data: NowPlaying) {
    const changed = current?.id !== data.track.id;
    current = data.track;
    tile.dataset.npState = data.isPlaying ? 'live' : 'recent';
    label.textContent = data.isPlaying
      ? 'Listening now on Spotify'
      : data.playedAt
        ? `Played ${ago(data.playedAt)} on Spotify`
        : 'Last played on Spotify';
    if (changed) {
      title.textContent = data.track.title;
      title.href = data.track.url;
      artist.textContent = data.track.artists;
      art.hidden = !data.track.image;
      if (data.track.image) art.src = data.track.image;
      button.setAttribute('aria-label', `Play a preview of ${data.track.title}`);
    }
    fallback.hidden = true;
    box.hidden = false;
  }

  /** Fetches and renders; returns how long until it's worth asking again. */
  async function refresh(): Promise<number> {
    try {
      const res = await fetch(ENDPOINT, { headers: { Accept: 'application/json' }, cache: 'no-cache' });
      if (!res.ok) return POLL_MS;
      const data = (await res.json()) as NowPlaying;
      if (!data?.track?.id) return POLL_MS;
      render(data);
      // While a song plays, also check back just after it should end. The answer may have
      // waited in Netlify's cache for a few seconds; its Age header says how many.
      if (data.isPlaying && data.progressMs != null && data.durationMs) {
        const ageMs = Number(res.headers.get('age') ?? 0) * 1000;
        const leftMs = data.durationMs - data.progressMs - ageMs;
        if (leftMs > 0) return Math.min(POLL_MS, leftMs + SONG_END_GRACE_MS);
      }
      return POLL_MS;
    } catch {
      // Offline, or the function isn't deployed (e.g. `astro dev`): keep the plain tile.
      return POLL_MS;
    }
  }

  // One timer at a time. Hidden tabs stop asking; coming back to the tab asks straight away.
  let timer: number | undefined;
  let busy = false;
  async function tick() {
    window.clearTimeout(timer);
    if (busy || document.visibilityState !== 'visible') return;
    busy = true;
    const next = await refresh();
    busy = false;
    timer = window.setTimeout(tick, next);
  }

  function setOpen(next: boolean) {
    open = next;
    playerBox.hidden = !next;
    button.setAttribute('aria-expanded', String(next));
    tile.dataset.npOpen = String(next);
  }

  button.addEventListener('click', async () => {
    if (!current) return;
    if (open) {
      controller?.pause();
      setOpen(false);
      return;
    }
    const track = current;
    const uri = `spotify:track:${track.id}`;
    setOpen(true);
    if (controller) {
      if (loadedId !== track.id) {
        controller.loadUri(uri);
        loadedId = track.id;
      }
      controller.play();
      return;
    }
    try {
      const api = await loadIframeApi();
      const host = document.createElement('div');
      playerBox.replaceChildren(host);
      api.createController(host, { uri, width: '100%', height: 80 }, (ctrl) => {
        controller = ctrl;
        loadedId = track.id;
        ctrl.addListener('ready', () => ctrl.play());
      });
    } catch {
      // Blocked (an ad blocker, say): open the song on Spotify instead.
      setOpen(false);
      window.open(track.url, '_blank', 'noopener');
    }
  });

  document.addEventListener('visibilitychange', () => {
    if (document.visibilityState === 'visible') tick();
  });
  tick();
}
