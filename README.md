# Flashcards

A personal study app built with React, TypeScript and Vite. Start with **New deck**, pick an icon, and write both sides of each card. The three included decks can be edited or deleted.

- **Flashcards** lets you flip cards, shuffle a deck, star difficult cards and study either side first. Use **All cards** to search or edit the deck.
- **Quiz** shows feedback immediately. **Test** lets you revise your answers before grading. Choose multiple choice, written answers or a mix. Both modes let you retry missed questions.
- **Progress** shows distinct cards flipped and completed quiz and test scores. Each retry counts as its own attempt. Editing a card clears its review mark. Deleting a deck keeps past scores.

Written answers ignore capitalization, repeated spaces and differences between straight and curly apostrophes. Accents and punctuation still matter. The app uses written questions when no distinct multiple-choice alternatives exist.

## Run locally

Use Node.js 24 and npm. From the project folder run

```sh
npm ci
npm run dev
```

Open [the local app](http://127.0.0.1:5173/). No account, database, API key or environment variables are required. Keep using this same URL and browser profile to see your saved data.

## Cards and backups

Cards, stars, positions and results stay in local storage for the current site and browser profile. The local app and a Vercel deployment have separate libraries. The site does not sync your cards or upload them to a server. Read aloud uses a local speech voice when available.

Use **Settings → Download backup** before clearing browser data or switching sites or devices. On the other site use **Settings → Restore backup**. Restoring replaces that library after confirmation. Save a copy of it first if you need both.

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

Browser tests run in isolated Playwright contexts with Google Chrome installed. Playwright starts the local server if needed. The production build is a static site in `dist/`. On Vercel use the Vite preset with `npm run build` and the `dist` output directory.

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
