# Screenshots

Real captures of the running patient app, not mock-ups: Playwright signs the
test patient in against the live database and walks all fourteen screens at
390x844 (an iPhone 14's logical size) at three times the pixel density.

    node screenshots/shoot.mjs    # the fourteen PNGs
    node screenshots/sheet.mjs    # ALL-SCREENS.png, the contact sheet

`shoot.mjs` needs the dev server on :3000 and reads the test patient's
password from `.env.local`, which is gitignored and stays that way. It never
prints it.

`sheet.mjs` must be run from this folder: it reads its siblings by name.
