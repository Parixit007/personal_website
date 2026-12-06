// What I'm playing on Spotify right now, or the last thing I played, for the music tile in About.
// Served at /api/now-playing. Spotify's secrets stay here on the server; visitors only ever get
// the track's name, artists, cover and link.
//
// Needs three environment variables in Netlify (Site configuration → Environment variables):
//   SPOTIFY_CLIENT_ID, SPOTIFY_CLIENT_SECRET, SPOTIFY_REFRESH_TOKEN
// `npm run spotify:token` gets the refresh token; the README walks through the setup.

const TOKEN_URL = 'https://accounts.spotify.com/api/token';
const API = 'https://api.spotify.com/v1';

export const config = { path: '/api/now-playing' };

/** Spotify access tokens last an hour; a warm function reuses one instead of asking every time. */
let cachedToken = null;

async function accessToken(env) {
  if (cachedToken && cachedToken.expires > Date.now() + 60_000) return cachedToken.value;
  const basic = Buffer.from(`${env.SPOTIFY_CLIENT_ID}:${env.SPOTIFY_CLIENT_SECRET}`).toString('base64');
  const res = await fetch(TOKEN_URL, {
    method: 'POST',
    headers: { Authorization: `Basic ${basic}`, 'Content-Type': 'application/x-www-form-urlencoded' },
    body: new URLSearchParams({ grant_type: 'refresh_token', refresh_token: env.SPOTIFY_REFRESH_TOKEN }),
  });
  if (!res.ok) throw new Error(`Spotify token request failed: ${res.status}`);
  const data = await res.json();
  cachedToken = { value: data.access_token, expires: Date.now() + data.expires_in * 1000 };
  return cachedToken.value;
}

async function spotify(path, token) {
  const res = await fetch(`${API}${path}`, { headers: { Authorization: `Bearer ${token}` } });
  if (res.status === 204) return null; // Nothing is playing.
  if (!res.ok) throw new Error(`Spotify ${path} failed: ${res.status}`);
  return res.json();
}

/** Only what the tile shows. The cover is the ~300px image: sharp at tile size, but small. */
function publicTrack(track) {
  const images = track.album?.images ?? [];
  const cover = images.find((i) => (i.width ?? 0) <= 320) ?? images[0];
  return {
    id: track.id,
    title: track.name,
    artists: (track.artists ?? []).map((a) => a.name).join(', '),
    album: track.album?.name ?? '',
    image: cover?.url ?? null,
    url: track.external_urls?.spotify ?? `https://open.spotify.com/track/${track.id}`,
  };
}

function json(body, status, cdnSeconds) {
  return new Response(JSON.stringify(body), {
    status,
    headers: {
      'Content-Type': 'application/json; charset=utf-8',
      // Browsers always ask again; Netlify's CDN answers for everyone for a few seconds,
      // so a busy page doesn't turn into one Spotify request per visitor. Kept short (and
      // without a long stale-while-revalidate) so a new song shows up within seconds.
      'Cache-Control': 'public, max-age=0, must-revalidate',
      'Netlify-CDN-Cache-Control': `public, durable, s-maxage=${cdnSeconds}, stale-while-revalidate=${cdnSeconds}`,
    },
  });
}

export default async function handler() {
  const env = process.env;
  if (!env.SPOTIFY_CLIENT_ID || !env.SPOTIFY_CLIENT_SECRET || !env.SPOTIFY_REFRESH_TOKEN) {
    return json({ error: 'not-configured' }, 503, 300);
  }

  try {
    const token = await accessToken(env);

    // Something playing (or paused) right now? Podcasts come back without a track, so skip those.
    const now = await spotify('/me/player/currently-playing', token);
    // Progress and length let the page check back right when this song should end.
    if (now?.item && now.currently_playing_type === 'track') {
      return json(
        {
          isPlaying: Boolean(now.is_playing),
          playedAt: null,
          progressMs: now.progress_ms ?? null,
          durationMs: now.item.duration_ms ?? null,
          track: publicTrack(now.item),
        },
        200,
        5,
      );
    }

    // Otherwise, the last song I finished.
    const recent = await spotify('/me/player/recently-played?limit=1', token);
    const last = recent?.items?.[0];
    if (last?.track) {
      return json({ isPlaying: false, playedAt: last.played_at ?? null, track: publicTrack(last.track) }, 200, 10);
    }

    return json({ error: 'nothing-played' }, 404, 60);
  } catch (error) {
    // Log for the Netlify function logs, but never send Spotify's response to visitors.
    console.error(error);
    return json({ error: 'spotify-unavailable' }, 502, 15);
  }
}
