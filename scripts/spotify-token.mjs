// One-time helper for the Spotify music tile: signs you in to Spotify in your browser and
// prints the refresh token that netlify/functions/now-playing.mjs needs.
//
// 1. Create an app at https://developer.spotify.com/dashboard. Under Redirect URIs add
//    http://127.0.0.1:8888/callback and tick "Web API". Copy its Client ID and Client secret.
// 2. Put them in a .env file in this folder (it is git-ignored):
//      SPOTIFY_CLIENT_ID=...
//      SPOTIFY_CLIENT_SECRET=...
// 3. Run `npm run spotify:token`, open the link it prints, and approve.
// 4. Copy the three values into Netlify (Site configuration → Environment variables) and redeploy.
//
// It only asks to read what you're playing and what you played recently.

import http from 'node:http';
import crypto from 'node:crypto';

const PORT = 8888;
const REDIRECT_URI = `http://127.0.0.1:${PORT}/callback`;
const SCOPES = ['user-read-currently-playing', 'user-read-recently-played'];

try {
  process.loadEnvFile('.env');
} catch {
  // No .env file: fall back to variables set in the shell.
}

const clientId = process.env.SPOTIFY_CLIENT_ID;
const clientSecret = process.env.SPOTIFY_CLIENT_SECRET;
if (!clientId || !clientSecret) {
  console.error('Set SPOTIFY_CLIENT_ID and SPOTIFY_CLIENT_SECRET first (in .env or your shell). See the top of this file.');
  process.exit(1);
}

// A random value Spotify sends back unchanged, so the callback can't be forged by another page.
const state = crypto.randomBytes(16).toString('hex');
const authorizeUrl =
  'https://accounts.spotify.com/authorize?' +
  new URLSearchParams({
    response_type: 'code',
    client_id: clientId,
    scope: SCOPES.join(' '),
    redirect_uri: REDIRECT_URI,
    state,
  });

const escapeHtml = (text) =>
  String(text).replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' })[c]);

function page(res, status, message) {
  res.writeHead(status, { 'Content-Type': 'text/html; charset=utf-8' });
  res.end(`<!doctype html><meta charset="utf-8"><title>Spotify</title><p style="font:16px system-ui;margin:3rem">${message}</p>`);
}

const server = http.createServer(async (req, res) => {
  const url = new URL(req.url ?? '/', REDIRECT_URI);
  if (url.pathname !== '/callback') return page(res, 404, 'Not found.');

  if (url.searchParams.get('state') !== state) return page(res, 400, 'This sign-in link is out of date. Run the script again.');
  const error = url.searchParams.get('error');
  if (error) {
    page(res, 400, `Spotify said: ${escapeHtml(error)}. Nothing was saved.`);
    console.error(`Spotify sign-in failed: ${error}`);
    server.close();
    return;
  }

  try {
    const basic = Buffer.from(`${clientId}:${clientSecret}`).toString('base64');
    const tokenRes = await fetch('https://accounts.spotify.com/api/token', {
      method: 'POST',
      headers: { Authorization: `Basic ${basic}`, 'Content-Type': 'application/x-www-form-urlencoded' },
      body: new URLSearchParams({
        grant_type: 'authorization_code',
        code: url.searchParams.get('code') ?? '',
        redirect_uri: REDIRECT_URI,
      }),
    });
    const data = await tokenRes.json();
    if (!tokenRes.ok || !data.refresh_token) throw new Error(data.error_description ?? data.error ?? tokenRes.status);

    page(res, 200, 'Done. You can close this tab and go back to the terminal.');
    console.log('\nSigned in. Add these to Netlify (Site configuration → Environment variables), then redeploy:\n');
    console.log(`SPOTIFY_CLIENT_ID=${clientId}`);
    console.log('SPOTIFY_CLIENT_SECRET=(the secret from your .env)');
    console.log(`SPOTIFY_REFRESH_TOKEN=${data.refresh_token}\n`);
    console.log('Keep the refresh token private: anyone with it can see what you listen to.');
  } catch (err) {
    page(res, 500, 'Could not finish signing in. Check the terminal.');
    console.error('Token exchange failed:', err);
  } finally {
    server.close();
  }
});

server.listen(PORT, '127.0.0.1', () => {
  console.log('Open this link, sign in to Spotify and approve:\n');
  console.log(authorizeUrl + '\n');
  console.log(`Waiting for Spotify to send you back to ${REDIRECT_URI} ...`);
});
