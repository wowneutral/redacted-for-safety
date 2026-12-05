# Redacted for Safety

The site for RFS: one plaster wall, drawn by a shader, with bas-reliefs of birds, a pair of squirrels and flowers carved into it. Moving the pointer brings the reliefs out of the plaster. The menu opens a dark, cracked version of the same wall that turns as you scroll, and picking a line throws ink across the screen. Ink floods the wall at the end of the page, where the contact sits.

Vite, React, three.js (react-three-fiber), GSAP, Lenis.

Site by [Armaan Seth](https://armaanseth.pages.dev/).

## Run it

    npm install
    npm run dev

## Change the words

Every word is in `src/content.ts`: the bios are in `TEAM`, the subjects in `FOCUS`. Contact details are empty for now, so the site says they're coming soon. Fill in `CONTACT` before it goes live.

Team photos are in `public/media/team/` as 4:5 JPEGs named after the `photo` field. A coach without a photo gets a plaster medallion instead.

Each relief's position, and how much of it shows before the pointer finds it, is set by the `data-cast` / `data-show` boxes in `src/App.tsx`.

## Put it online

    npm run build

makes `dist/`, a static site. Every push to `main` publishes it in two places:

- https://redactedforsafety.pages.dev (Cloudflare Pages, connected to this repo; build `npm run build`, output `dist`)
- https://wowneutral.github.io/redacted-for-safety/ (GitHub Pages, through `.github/workflows/pages.yml`)

## Check it

`?all` shows every relief at once. `?capture` lets a recorder step the page frame by frame (`test/shots.mjs`, `test/menu.mjs`).

## The showreel

`tools/reel2.html` is the reel as a 3D scene: one long plaster wall holding the reliefs and the RFS crest, ray-marched as a height field so a camera can fly low across it. The hummingbirds rise out of the plaster as a raking light passes, the camera glides past the parrots, a drop of ink falls and floods the carving around the squirrels, the wall cracks with light, and the crest rises out of the dark. `REEL=reel2 node test/reelrec.mjs <dir>` renders it frame by frame, and ffmpeg joins the frames and the score into `public/media/reel.mp4`. (`tools/reel.html` is the earlier, flat version.)

## Credits

Reliefs carved from public domain plates on Wikimedia Commons: John James Audubon, *The Birds of America* (Havell edition) and *The Viviparous Quadrupeds of North America*; Pierre-Joseph Redouté, *Les Roses* and *Les Liliacées*. The plates were turned into height maps by `tools/relief.py`, which inflates each subject's silhouette and adds the engraving's own strokes. Settings for each plate are in `tools/plates.json`.

Fonts: Noto Serif Display and Inter Tight (SIL Open Font License), served from the site itself.
