# Flag Football Play Designer

A browser-based editor for drawing flag football plays: place players on a
field, draw routes (presets or hand-drawn waypoints), organize plays into a
playbook, and print them.

Try it live at **[playbook.mroberts.dev](https://playbook.mroberts.dev/)** — playbooks are saved locally in your browser unless you create a share link.

![Flag Football Play Designer editor showing routes, pre-snap motion, and zone defense](docs/media/editor.png)

## Install and run

```bash
npm install
npm run dev
```

Open the printed local URL (default `http://localhost:5173`). The playbook is
saved to the browser's `localStorage`, so plays persist across reloads on the
same browser/device — nothing is sent to a server.

## Using the editor

- **New 5v5** / **New 7v7** (sidebar) create separate 5-on-5 or 7-on-7 playbooks;
  **New Play** adds a play from the default formation.
- Click a player to select it, then use the route preset buttons (Go, Slant,
  Out, In, Post, Corner, Hitch, Flat, Wheel, Drag) to give it a route, or
  click open field to add hand-drawn waypoints. Drag players or waypoints to
  reposition them.
- Double-click a play's name in the sidebar to rename it.
- The formation dropdown in the toolbar swaps the starting alignment; Undo/Redo
  step through the edit history.
- The defense dropdown draws a zone defense (4-1, 3-2, 1-3-1, 2-3) against the play.
- **Add motion** (route panel) then tap the field marks pre-snap motion: a zigzag
  to the player's snap spot. The route starts there, and playback runs the motion
  before the snap.
- **Play / Pause / Replay** and the speed toggle (`0.5x` / `1x` / `2x`) animate
  pre-snap motion, player routes, and the ball path.

![Play animation showing pre-snap motion, routes, and pass throw](docs/media/playback.gif)

## Printing

Click **Print** to open the print view, choose which plays to include and pick a
layout — **1 / 4 / 6 per page**, **Wristband cards** (8 plays per card), or
**Wristband large** (4 plays per card) — then use your browser's own print
dialog (Ctrl/Cmd+P) and choose "Save as PDF" to export a PDF of the selected
plays.

![Print view with wristband card layout](docs/media/print-wristband.png)

## Export / import

**Export** downloads the full playbook as a JSON file. **Import** loads a
previously exported JSON file back in, replacing the current playbook after
confirmation.

## Testing

```bash
npm test      # unit/component tests (vitest)
npm run e2e   # end-to-end browser test (playwright); starts the dev server automatically
```

## Share links

The Share button copies a link to your whole playbook. With the share service
running you get a short link (`…#pb=<id>`); without it the app falls back to a
long self-contained link (`…#share=<data>`), so sharing always works.

The whole app ships as one self-contained container: the UI and the share
API (a tiny write-once store, Node + SQLite, zero dependencies) run in the
same process.

```bash
docker compose up -d --build
```

Then open http://localhost:8787 — the UI lives at `/`, share links resolve at
`/pb/<id>`. The SQLite file lives on the named `playbook-data` volume, so it
survives container rebuilds; back it up by copying `/data/playbooks.db`.

Point your reverse proxy's whole site at the container (`reverse_proxy
playbook:8787` in Caddy). Share entries are immutable and capped at 64KB; ids
are unguessable. Add rate limiting for `POST /pb` at the reverse proxy if the
site is exposed to the open internet.
