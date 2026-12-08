# Moodle theme regression test

`e2e_moodle.py` loads the built extension (`dist/`) in headless Chrome and serves the representative Moodle 4.x
pages from `moodle_fx.py` on `https://moodle26.technion.ac.il` (intercepted locally — nothing reaches the network,
and the pages contain only invented content). It checks:

- the theme is off by default and turns on and off live;
- the styling of key Moodle structures;
- that no element's display, position, visibility, order or text changes;
- that editors, file pickers, quiz questions and the extension's panels are excluded;
- that login, quiz attempts and the submission editor stay untouched;
- light and dark contrast, the focus ring, reduced motion, RTL/LTR and narrow widths;
- the course index at the top or the side;
- the in-Moodle switch and the Settings controls.

Run (needs Python Playwright and Google Chrome, which are not project dependencies):

```sh
npm run build   # or: npx vite build
python3 tests/e2e_moodle.py        # env: DIST, CHROME, SHOTS (screenshots dir)
python3 tests/e2e_outlook.py
npm run test:e2e:build             # test build with a fake Outlook client id → .test-dist/
python3 tests/e2e_outlook_draft.py # Outlook drafts page vs. a fake Microsoft Graph (+ the unconfigured dist/)
python3 tests/e2e_downloads.py     # batch downloads keep going after a failed file
python3 tests/e2e_control.py       # "let Claude control a tab" (needs node and bridge/node_modules: cd bridge && npm ci)
```

Branded Google Chrome (137+) ignores `--load-extension`, so point `CHROME` at Chrome for Testing or Chromium, e.g. the
one Playwright downloads (`python3 -m playwright install chromium`). Each run uses a fresh temporary profile.

Known: on macOS, `G_narrow_no_new_overflow` reports a few extra pixels of horizontal overflow at 420px with the theme
on, because the theme's `system-ui` font renders the fixture's long, unbreakable e-mail address slightly wider. The
fixture table already overflows without the theme (Moodle's own layout).

## Page audit

`tests/audit_pages.py` opens every extension page in light and dark mode, at full width and at 320px, and
reports text below WCAG AA contrast, controls with no accessible name, missing focus rings, sideways scrolling,
page errors and missing RTL/lang. Screenshots go to `$SHOTS`. All network access is blocked.

    CHROME=<Chrome for Testing> SHOTS=/tmp/audit python3 tests/audit_pages.py

## Unit tests

`npm test` runs `tests/unit/*.test.ts` with Node's built-in test runner (Node 22.18+ runs TypeScript directly; no
extra dependencies). `outlook_graph.test.ts` covers the Outlook drafts client with a fake Microsoft: configuration
errors, consent with PKCE/state/nonce, cancelled consent, two separate fake students on one browser (`/me` only,
no token reuse), a non-Technion tenant refused, a silent re-sign-in as someone else refused, reading only on request, edit-before-create payloads,
token refresh and expiry, revoked consent (401), disconnect, and that no send endpoint or `Mail.Send` scope can be
used.
