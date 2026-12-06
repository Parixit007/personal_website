# personal_website

I'm making a personal website to have my own space on the internet where I can post my thoughts, and it also works as a portfolio for me. Through this project I'm learning how to work with GitHub, VS Code and web development.

**Live:** https://parixit.netlify.app/

## What's inside

- **Home**: a hero with the red ghost (it watches your cursor and says boo when clicked), an About section whose words light up as you scroll, a live New Delhi clock with a sky that follows the time of day, a music tile showing what I'm playing on Spotify (with a preview you can play), featured projects with little animated demos, a Journey timeline, Skills and Contact.
- **Notes**: a small blog. Write Markdown, and it gets its own page, a spot on the home page and an RSS feed.
- **Light and dark mode**: follows your system setting, with a toggle that reveals the new theme in a circle.
- Glassy, Apple-style design with spring animations. Everything calms down if your OS has "reduce motion" turned on.

## Tech

- [Astro](https://astro.build) builds the site into plain static HTML.
- Hand-written CSS (no framework). Design tokens live in `src/styles/global.css`.
- About 3 KB of TypeScript for the interactive bits (`src/scripts/`). No UI framework.
- Hosted on Netlify. `netlify.toml` tells it how to build.

## Running it locally

You need [Node.js](https://nodejs.org) 22.12 or newer.

```bash
npm install      # once
npm run dev      # start a dev server at http://localhost:4321
npm run build    # build the real site into dist/
npm run preview  # serve the built site locally
npm run check    # type-check everything
```

## Editing content

Most edits don't need you to touch any layout code:

| What | Where |
| --- | --- |
| Name, email, links, "open to internships" status | `src/data/site.ts` |
| Projects (featured and grid) | `src/data/projects.ts` |
| Journey timeline | `src/data/journey.ts` |
| Skills and the logo marquee | `src/data/skills.ts` |
| About text and hobby tiles | `src/components/About.astro` |

**Résumé button:** drop a PDF at `public/resume.pdf` and a "Résumé" button appears in the hero and contact section automatically. Remove the file and the buttons go away.

## Writing a note

1. Create `src/content/notes/my-note.md`. The file name becomes the URL (`/notes/my-note/`).
2. Start it with frontmatter:

   ```yaml
   ---
   title: My note
   description: One line for the list and link previews.
   date: 2026-10-01
   tags: [learning]
   draft: false
   ---
   ```

3. Write Markdown below it, then commit and push.

Notes with `draft: true` only show up in `npm run dev`, never on the live site. `src/content/notes/how-to-write-a-note.md` is a draft template you can copy. The Notes section and nav link only appear once at least one note is published.

## Spotify music tile

The "Music, always" tile in About shows what I'm playing on Spotify right now, or the last song I played, with a button that plays a preview in Spotify's own player. Until it's set up, the tile just shows its normal text.

How it works: `netlify/functions/now-playing.mjs` runs on Netlify at `/api/now-playing`. It keeps the Spotify secrets on the server and only sends the song's name, artists, cover and link to the page. Netlify caches its answer for 30–60 seconds, so visitors don't each hit Spotify. Spotify's player script only loads when someone presses play. Visitors who aren't signed in to Spotify hear Spotify's 30-second preview.

**Setup (once):**

1. You need Spotify Premium: Spotify's developer apps stop working if the owner's account isn't Premium.
2. Go to the [Spotify developer dashboard](https://developer.spotify.com/dashboard) and create an app. Add `http://127.0.0.1:8888/callback` as a Redirect URI and tick "Web API".
3. Put the app's keys in a `.env` file in this folder (it's git-ignored, never commit it):

   ```bash
   SPOTIFY_CLIENT_ID=your-client-id
   SPOTIFY_CLIENT_SECRET=your-client-secret
   ```

4. Run `npm run spotify:token`, open the link it prints and approve. It prints a `SPOTIFY_REFRESH_TOKEN`. It only asks to read what you're playing and what you played recently.
5. In Netlify, go to Site configuration → Environment variables and add `SPOTIFY_CLIENT_ID`, `SPOTIFY_CLIENT_SECRET` and `SPOTIFY_REFRESH_TOKEN`. Then redeploy.

`npm run dev` doesn't run Netlify functions, so locally the tile shows its normal text. To try the real thing locally, use the [Netlify CLI](https://docs.netlify.com/cli/get-started/): `npx netlify dev`.

## Deploying

Pushing to `main` deploys automatically. Netlify reads `netlify.toml`, runs `npm run build` and publishes `dist/`, so nothing needs to change in the Netlify dashboard apart from the Spotify variables above. (Drag-and-drop deploys of `dist` still work, but they skip the Spotify function, so the music tile shows its normal text.)

## Project structure

```
netlify/functions/   now-playing.mjs (the Spotify music tile's server side)
public/              favicon, app icons, share image, robots.txt
scripts/             generate-icons.mjs (renders the PNG icons + share image),
                     spotify-token.mjs (one-time Spotify sign-in)
src/
  components/        page sections (Hero, About, Work, …) and the ghost
    visuals/         the animated project demos
  content/notes/     your notes, in Markdown
  data/              all the editable content
  layouts/           the page shell: <head>, nav, footer
  pages/             routes: /, /notes, /notes/[slug], 404, rss.xml
  scripts/           theme, nav, scroll effects, ghost, clock, Spotify tile
  styles/            global design tokens + note typography
```

## Colours

| | Light | Dark |
| --- | --- | --- |
| Background | `#f5f5f7` | `#000000` |
| Text | `#1d1d1f` | `#f5f5f7` |
| Ghost red | `#db3b3b` | `#db3b3b` |
| Warm gradient | `#ff453a → #ff9f0a → #ffc53d` | same |

After changing the ghost or the share-card text in `scripts/generate-icons.mjs`, run `npm run icons` to regenerate the PNGs.
