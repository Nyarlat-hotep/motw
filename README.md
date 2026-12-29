# Hunter's Journal

A companion app for a Monster of the Week campaign: a plain-English guide, a dice roller that knows the moves, a guided hunter builder for all 12 playbooks, a mid-session Play screen and notes for each hunter. Players can log in with Discord to keep their journal and open it on any device.

## How it is built

**The page.** One file, `index.html`: HTML, CSS and plain JavaScript written in ES5 style (`var`, `function`, no modules). No framework and no build step; you edit the file and reload. The only library is three.js, kept in `vendor/` and loaded when Play first opens, for the 3D dice. Where 3D cannot run, rolls show as plain numbers. Art and sounds are optional: the page works without them, including opened straight from disk.

**Where things are kept.** The whole journal lives in the browser (localStorage). A player who logs in also has a copy in their own private row of a Supabase database (`supabase/journals.sql`), which the database lets nobody else's login reach. Settings can download a backup file and restore one.

**Hosting.** Static files. GitHub Pages serves the `main` branch, so **pushing `main` puts the site live** in a minute or two. Pushing another branch changes nothing on the site.

## Run it

    npm start            # serves on http://localhost:5173
    # or just open index.html in a browser (3D dice and accounts need the server)

## Layout

    index.html           the whole app (HTML, CSS, JS)
    manifest.webmanifest lets a phone or desktop install the page as an app
    sw.js                keeps an offline copy once the page has been opened over http(s)
    img/                 art, the dice pictures, die and tray textures, 3D lighting
    snd/                 dice recordings (see snd/README.md for where they came from)
    vendor/              three.js for the 3D dice, and licenses
    data/                the 12 playbooks as JSON (see data/SCHEMA.md)
    supabase/            the database for player accounts
    tools/               scripts that make the generated files
    tests/               Playwright checks (npm install, then npm test)
    docs/                earlier plans and specs; much of what they describe was taken out in December 2026
    CLAUDE.md            how the code is laid out

## Working on it

1. Make a branch for your change.
2. Run the tests for what you touched, such as `node tests/t34.js`. CLAUDE.md lists what each one covers.
3. Merge to `main` when it is ready to go live.

- Playbook content is in `data/*.json`. After changing it, run `python3 tools/embed_data.py`.
- The page is dark unless a player picks Light or My device in Settings, so look at new work in dark first, and at phone width (390px).
- The shared table, badges, the showcase page, the dice maker, Case files and the Bestiary were removed in December 2026 to keep the journal simple. They are in the git history, up to commit 965e05c.

## Playbook text

The playbook summaries are plain-English paraphrase. Ratings, harm, armor, tags and pick counts are exact. Treat a printed playbook sheet as the final word on any detail.

## Credits

- The gas mask on the War Rig dice is an icon by Lorc from [game-icons.net](https://game-icons.net), CC BY 3.0.
- The fire sign on the Core Sample dice is an outline from the Noto fonts, SIL Open Font License 1.1 (`vendor/OFL-Noto.txt`).
- 3D lighting, trays and die materials: [Poly Haven](https://polyhaven.com) and [ambientCG](https://ambientcg.com), CC0.
- Glass dice sounds and the candle flames: [Kenney](https://kenney.nl), CC0.
- 3D dice are drawn with [three.js](https://threejs.org), MIT (`vendor/three.LICENSE`).
- Interface icons are [Phosphor](https://phosphoricons.com), MIT (`vendor/phosphor.LICENSE`), inlined in `index.html`.
