# Flashcards

A personal study app built with React, TypeScript and Vite. Start with **New deck**, pick an icon, and write both sides of each card. The three included decks can be edited or deleted.

- **Flashcards** lets you flip cards in 3D, drag them off the deck with a finger or mouse, shuffle a deck, star difficult cards and study either side first. Use **All cards** to search or edit the deck.
- **Quiz** shows feedback immediately. **Test** lets you revise your answers before grading. Choose multiple choice, written answers or a mix. Both modes let you retry missed questions.
- **Progress** shows distinct cards flipped and completed quiz and test scores. Each retry counts as its own attempt. Editing a card clears its review mark. Deleting a deck keeps past scores.

Written answers ignore capitalization, repeated spaces and differences between straight and curly apostrophes. Accents and punctuation still matter. The app uses written questions when no distinct multiple-choice alternatives exist.

## Lists on cards

On the front or back, select lines and use the bulleted or numbered list button. You can also type `-` then Space, or `1.` then Space, at the start of a line. Enter adds an item. Enter on an empty item exits the list. Tab nests an item under its predecessor and Shift+Tab brings it back out. The arrow buttons work with touch.

Lists are saved as readable lines of text, so they survive deck downloads, backups and sync. Written answers can omit list markers. The words and their order still count.

## Account and sync

Flashcards is a single-owner app. The Vercel functions check the Google ID token, a browser nonce, the verified email and the Google account's permanent subject ID. A signed, HTTP-only session lasts seven days. Sign out from **Settings**. Only the sign-in screen and application assets are public.

The local app and production share one private Vercel Blob library. Decks, cards, stars, bookmarks, review times and completed results sync while online. Open the app on another device or reload it to get the latest version. If another device saved first, the app warns before overwriting anything. Download any unsaved changes before reloading. An unfinished quiz or test remains in the current tab.

### Saving your decks

Deck and card edits, stars and completed scores save immediately. To conserve the [Vercel Hobby storage allowance](https://vercel.com/docs/vercel-blob/usage-and-pricing), study progress and deck selection save together after 15 seconds of inactivity, after 90 seconds of continuous study, or when the page is hidden. Use **Save now** (the upload cloud on small screens) to sync pending progress earlier. Wait for the checkmarked cloud before closing the app.

Choose **Download deck** from the cloud menu or the deck's options for a single `.flashcards.json` file. Use **Settings → Import deck** to add the file as a new deck without changing the others. This includes cards and stars. Use **Download backup** for a full library with scores and positions. Downloaded files are readable without signing in, so keep them somewhere private.

### Bring in older cards

Sign in on the same device, site and browser profile where you studied. Choose **Import from browser** when prompted or find it later in **Settings**. Repeat on each site or device with an older library. The app leaves the old browser copy in place and only uploads it when you choose to import it. On a shared computer, clear that site's local storage yourself after verifying the import and downloading a backup.

**Settings → Download backup** saves a JSON copy. **Restore backup** replaces the synced library on all devices after confirmation. Use the browser import for merging instead. Read aloud uses a local speech voice when available.

## Run locally

Use Node.js 24 and npm. For the linked project, pull the development variables from Vercel and run

```sh
npm ci
vercel env pull .env.local
npm run dev
```

Open [the local app](http://localhost:5173/). If you used [the previous address](http://127.0.0.1:5173/), visit it once in the same browser profile. It redirects to localhost and offers an import after you sign in. Keep the dev server on loopback. The Vite middleware runs the same API handlers as production. A static file server alone cannot sign you in.

### Configuring another instance

Create a [Google web client](https://developers.google.com/identity/gsi/web/guides/get-google-api-clientid) and allow the site's HTTPS origin and the local development origins. Set the production origin in `server/account.ts` for your deployment. Connect a private Vercel Blob store. Configure these server variables for production and development, keeping preview deployments isolated.

| Variable | Value |
| --- | --- |
| `GOOGLE_CLIENT_ID` | Web application client ID. No Google client secret required. |
| `FLASHCARDS_OWNER_EMAIL` | Exact allowed Google email address |
| `FLASHCARDS_OWNER_SUB` | The matching account's Google OpenID Connect subject ID |
| `SESSION_SECRET` | Generate at least 32 random bytes separately per environment. Rotate to invalidate all sessions. |
| `BLOB_READ_WRITE_TOKEN` | Vercel's private Blob connection token |

Keep these in Vercel or the ignored `.env.local`. Never use a `VITE_` prefix. Requests fail closed if configuration is missing. The library API accepts JSON requests up to 4 MB.

## Importing cards

To append several cards to a deck, open **Deck options → Import cards**. Paste two spreadsheet columns or choose a CSV or TSV file. An optional header is supported.

```csv
Front,Back
Hello,Hola
"Hello, friend","Hola, amigo"
```

## Shortcuts

| Key | Action |
| --- | --- |
| Space | Flip |
| ← and → | Previous and next card |
| S | Toggle star |
| E | Edit card |
| F | Toggle focus mode |
| Esc | Close a menu or exit focus mode |

## Verify and build

```sh
npm test
npm run test:browser
npm run build
```

Browser tests run in isolated Playwright contexts with Google Chrome installed. Playwright starts the local server if needed. The suites use simulated Google responses and in-memory libraries, with no writes to the owner's account. On Vercel use the Vite preset with `npm run build`, the `dist` output directory and the Node functions in `api/`.

<details>
<summary>Artwork</summary>

The built-in OpenAI image generation tool produced the study background. The result is stored as [public/alpine.webp](public/alpine.webp). The text and buttons are separate interface elements.

<details>
<summary>Generation prompt</summary>

```text
Use case: illustration-story
Asset type: fully bleed, panoramic background art for a horizontal study flashcard, aspect ratio 2.5:1 landscape, as wide as possible. Only the illustration itself.
Primary request: A gorgeous, contemporary storybook travel illustration of distant blue Alpine mountain ranges, pine tree silhouettes and a tiny bright coral-orange and cream striped hot air balloon floating on the right. Fresh optimistic crisp morning. The overwhelming majority of this image is light blue sky with vast clean negative space for future type.
Composition is essential: reserve the entire middle and top 68% of the canvas as very pale, luminous powder blue open sky, slightly bluer at top, fading to near white by horizon. Absolutely clear empty area across the whole center. Keep the mountains LOW and ONLY at the BOTTOM of the image. Successive layers of atmospheric blue periwinkle mountain ridges heading into a misty valley in the middle, a few snowy peaks, closer indigo blue pine forest and intricately detailed evergreens framing the very bottom left and right corners, distant glimmering blue winding lake through center. The terrain is a decorative strip along the lowest 25% of frame. One small charming vintage hot air balloon (size just 5% of image width, 13% of height) around x=85%, y=48% floating directly above the far RIGHT mountains. Wispy rounded cream-white stylized clouds coming in from left and right edges, a few tiny distant simple flying bird silhouettes at far left. Keep entire central 65% of the width clear down to 72% height. No objects near top.
Style: premium modern Japanese scenic travel poster, elegant minimal stylized flat digital illustration with delicate grain, painterly shapes, crisp clean graphic silhouettes, subtle atmospheric gradients. Limited palette of pastel sky blue, cornflower blue, indigo cobalt blue, snowy white and one tiny orange accent on balloon. Tranquil but vivid and uplifting.
Avoid: any text, letters, numbers, symbols, labels, typography, cards, UI, frames, rounded corners, borders, watermark, human figures or buildings. NO TEXT. NO mountains in middle.
```

</details>
</details>
