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
python3 tests/e2e_panels.py        # keyboard/screen-reader basics of the in-page panels
python3 tests/e2e_math.py          # formulas in AI-built study sites (needs node_modules/katex: npm ci)
python3 tests/e2e_today.py         # "היום": questionnaire, missions, reminder alarms/notifications, attendance reminders, .ics export
python3 tests/e2e_tablet.py        # Android tablets: popup fills the width and scrolls, finger-sized controls, desktop unchanged
```

Branded Google Chrome (137+) ignores `--load-extension`, so point `CHROME` at Chrome for Testing or Chromium, e.g. the
one Playwright downloads (`python3 -m playwright install chromium`). Each run uses a fresh temporary profile.

`G_narrow_no_new_overflow` used to fail on macOS (bold theme headers made a fixture table wider at 420px); since
1.13.0 wide tables scroll inside themselves on phones and it passes.

## Math in AI-built study sites

`tests/e2e_math.py` renders a Hebrew page like the bug report's (a green callout with `\vec … \qquad … \,′`) using
the exact `<head>` tags from `src/math/math-rules.mjs`. The KaTeX CDN address is served from `node_modules/katex`
(same pinned version), so the integrity hashes are checked too. No browser extension, no network.

    CHROME=<Chrome for Testing> python3 tests/e2e_math.py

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
