# Changelog

## 1.14.13

- **📦 All the files of a SAP request in one ZIP.** On "הבקשות שלי" in the SAP portal, "📦 כל הקבצים של הבקשה" saves
  every document of the open request, and "🗂️ הקבצים מכל הבקשות" saves the documents of all requests, one folder per
  request. Both the documents the Technion issued and the files you attached are included. It uses the login you
  already have, only reads, and builds the ZIP inside the browser. Files that fail are reported, not skipped silently.
- **Fixed: a batch download could disappear.** When two batches were sent close together, they overwrote each other's
  queue and one of them never downloaded. Queue steps now run one at a time.
- The SAP navigation button now uses the same font as the rest of the extension.

## 1.14.12

- **🔎 Bilingual, typo-tolerant quick search.** The popup search box now matches every tool, link and app by its
  Hebrew _and_ English name (plus common synonyms), so "moodle", "מודל", "grades", "ציונים", "calendar" or "לוח"
  all find the right button. Searches are forgiving of typos ("mooodle", "טיימרr") via edit-distance matching, and
  when only an approximate match is found the list is headed "לא נמצאה התאמה מדויקת — אלה הכי קרובים:". Nothing
  matching shows a clear "no results". A tool that's hidden until you log in (e.g. the Moodle-assignments button)
  now still surfaces when you search for it by name.
- **🔔 Emergency & safety links.** New "🔔 חירום ובטיחות" section with **פיקוד העורף** (oref.org.il — alerts and
  shelter guidance) and **canishower.com** (how long you have to shower by your area's shelter time).
- **📄 Spotify doc.** `docs/SPOTIFY_SETUP.md` now explains why the published build ships Spotify control OFF: since
  Feb 2026 a new Client ID needs the developer to have Premium, caps Dev-Mode apps at 5 hand-added users, and needs
  ~250k MAU for public quota — so a shared ID isn't viable for distribution. The login-free web-player buttons work
  for everyone; setting a Client ID is documented for self-use / small groups only.

## 1.14.11

- **⏲️ טיימר** — a one-shot countdown on the study page (presets 5/10/15/25/45 min or a custom length, start/pause/
  reset), separate from the Pomodoro cycle. It keeps counting with the tab closed and raises a system notification
  when it's up. A "⏲️ טיימר" button in the popup opens it. Only the setting and remaining time are stored, on-device.
- **🧭 "איזה AI לאיזו משימה?"** — an advice list on the popup's AI bar (code→Claude, מקורות→Perplexity,
  סיכום ארוך/תמונות→Gemini, ניסוח→ChatGPT…); tapping a task switches the AI the tools hand off to.
- **📝 פרופיל הלמידה שלי** — a short one-time questionnaire (תחום, שנה, איך אוהב שמסבירים, חוזקות, מטרה, שפה),
  stored on-device. When enabled, it's prepended as an "about me" note to the study/summary AI hand-offs (summaries,
  lectures, video, course packs, the floating "שאל AI"), so each chat fits how you learn — never to emails. By
  design it holds only style/background; no grades, IDs, or credentials. Linked from the popup and the welcome page.
- **🎧 Spotify control + web-player fallback** — play/pause/skip/volume and now-playing from the study page, via
  Spotify OAuth (PKCE, no secret). Transport control needs Spotify Premium and a one-time connect; when not
  connected, not Premium, or no client ID is configured, the buttons just open the Spotify / Apple Music web player.
  Tokens stay on-device; the identity + Spotify permissions are optional and requested only on connect. Apple Music
  can't be bundled (it would require a private signing key that can't ship in an open-source repo).

## 1.14.10

- **Fixed: Hebrew lecture transcripts came out littered with `<` and other markup.** Panopto's caption text carries
  inline WebVTT tags (`<c>`, `<i>`, `<v …>`, inline timestamps `<00:00:02.480>`, `<br>`) and HTML entities
  (`&amp;`, `&#39;`, numeric `&#1488;`). The caption path didn't strip or decode them, so they landed raw in the
  transcript. A new cleaner strips the tags and decodes the entities (named, decimal and hex, including Hebrew code
  points), applied everywhere a transcript is produced: the Panopto study tools, the course recordings page, the
  dragged `.srt`/`.vtt` in the video tool, and the Claude-Desktop lecture-transcript bridge. Nothing else changed.

## 1.14.9

- **Fixed: "+" between every word in a new Outlook draft.** The "מייל חדש" feature built Outlook's compose
  deeplink with URLSearchParams, which encodes spaces as "+" — and Outlook's deeplink shows that "+" literally, in
  both the subject and the body. It now encodes spaces as %20, so the draft reads with normal spaces.
- **Fixed: Gemini/Perplexity also did nothing from the email panel.** Same popup-blocker-after-await issue as the
  other tools — the Outlook "✨ עוזר מיילים" panel now opens the AI chat through the background opener, so every
  provider opens reliably.

## 1.14.8

- **AI provider bar in the popup.** A row at the top of the tools list lets you pick which AI the extension's
  features (summaries, email drafts, video → quiz, course packs…) hand off to: Claude, ChatGPT, Gemini, Perplexity
  or Copy. It sets the one shared provider setting the whole extension already uses, so the choice applies
  everywhere and updates live — the per-page pickers stay in sync.
- **Fixed: Gemini / Perplexity did nothing on click.** When sending to a provider the extension can't auto-attach
  to, the new chat tab was opened with `window.open` _after_ the clipboard write, so the browser's popup blocker
  swallowed it. The summary/video/course/Outlook pages now open the tab via `chrome.tabs`, and the in-page "Ask AI"
  button and Panopto tool open it through the background — so every provider opens reliably.

## 1.14.7

- **Added a gr<sup>++</sup> quick button** to the top shortcut row of the popup (next to מודל and SAP), opening the
  CS faculty grades site (grades.cs.technion.ac.il). With "חיבור אוטומטי" on, the existing auto-login signs you in
  on the CS login page, so the button drops you straight at your grades. The button links to the plain site, never
  a personal session link.

## 1.14.6

- **Removed the ארגון נכי צה״ל (ידידי הארגון) donation button.** The donate card now links to one cause,
  פורום יהלומי קרב (יהלומים לחיים). The ארגון נכי צה״ל link under "מילואים, נכי צה״ל והטבות" is a rights/benefits
  bookmark, not a donation, and stays. The yedidim-inz.org.il host was dropped from the charity allowlist in
  `vite.config.ts`.

## 1.14.5

- **🎓 תזכורת לפני שיעור (attendance reminders).** A new card on the **היום** page: enter your weekly classes
  (course, day, start time, and how many minutes before to remind), and the browser on this computer pings you to
  head over in time. Each class can opt into the quiet hours you already set, and a "test reminder" button shows what
  it looks like. It is only a nudge to show up — the extension does **not** read, mark, or change any attendance
  record in any system, there is no server and no tracking, and everything is stored on this device only. The
  reminder fires at most once per class and is skipped if it is more than ~20 minutes late (the computer was asleep).
- "Erase everything" on the **היום** page now also clears the class reminders.

## 1.14.4

- **Outlook drafts work through the 📥 insert button only.** Saving a draft straight into the mailbox needs a
  Microsoft app registration, and the Technion directory does not let students create one. Until a Microsoft app ID
  is set in `config/outlook.json`, the build now leaves that feature out completely: no "📝 save as draft through
  the account" button in the Outlook panel, no "Outlook drafts" link in the popup, and the optional `identity` and
  Microsoft Graph permissions are dropped from the manifest. Writing a reply or a new email and pasting it into an
  Outlook draft with "📥 הכנס לטיוטה ב-Outlook" works as before, and still never sends.
- `npm run package:chrome` no longer refuses a build without a Microsoft app ID; it checks instead that the
  feature is really off.
- Setting an app ID later (`scripts/register-outlook-app.sh`, or by hand) turns the feature back on with no code
  changes.

## 1.14.3

- The **"💼 מחפשים משרה בסטארטאפ? כתבו לי ב־LinkedIn"** line is back in the popup, welcome and About pages. It now
  has its own setting (`social.jobs` in `brand.json`), so it shows without bringing back the separate LinkedIn button.

## 1.14.2

- **Android tablets and phones.** Browsers there (Quetta, Lemur and others that install Chrome Web Store extensions)
  open the toolbar popup as a full tab. It used to stay a narrow 360px strip on one side and could not scroll, so the
  tools lower down were unreachable. On touch screens it now fills the width (up to 720px), centred, and scrolls.
- **Finger-sized controls** on every extension page on touch screens (at least 44px tall; bigger checkboxes).
- Desktop is unchanged: these rules apply only to touch screens wider than the popup.
- The charity buttons' text is now vertically centred.

## 1.14.1

- The Instagram link is back in the popup, welcome and About pages ("found a bug or have an idea? DM me"). LinkedIn
  and the LinkedIn jobs line stay removed.

## 1.14.0

- **Outlook email assistant ("✨ עוזר מיילים")**: the panel now has **reply** and **new email** modes, an AI picker,
  and **"📥 הכנס לטיוטה ב-Outlook"**, which puts the AI's draft into Outlook's reply box (opening the reply if
  needed) or opens a new prefilled Outlook draft. It works without any Microsoft app registration and **never
  presses Send**. The account-based "📝 לשמור תשובה כטיוטה" (Microsoft Graph) button from 1.13.0 is still there. Drafts
  are asked for as plain text in RTL Hebrew so they paste cleanly. The panel never reads your own draft or signature
  as "the email", and says what will be sent, and to which AI, before you click.
- **🎵 Calm study music** on repeat in the study page (popup shortcut): pads, chimes and optional rain, generated on
  the device with Web Audio. No files, no network, no new permissions.
- **📚 "✨ סכם את כל הקבצים בנושא"** on every Moodle topic with 2+ files: extracts and merges all their text and sends
  it to the AI as one `.txt`.
- **🤖 NotebookLM through Claude Code** on Panopto and the summary page: downloads the transcript/material and copies
  a ready prompt that has Claude Code's NotebookLM connector build a notebook and a Video Overview.
- **🔀 One-tap AI picker** on the Panopto study panel and the summary page.
- **Removed** the Instagram / LinkedIn contact card and the LinkedIn jobs line.
- **CI was red on `main`**: the root copy of `outlook-ai-reply.user.js` failed the format check, and lint flagged its
  Tampermonkey globals. Formatted it and gave `*.user.js` at the root the same globals as `userscripts/`.
- Tests: `tests/e2e_v114.py` (popup, music, Outlook insert/new draft that never clicks Send, topic summary, the Claude
  Code handoff, AI pickers, no unexpected network).

## 1.13.0

- **New (optional): save Outlook drafts.** A new page, "טיוטות ב-Outlook" (from the popup, Settings, or the
  "📝 לשמור תשובה כטיוטה" button in the Outlook panel), connects to your Microsoft account with explicit consent,
  reads **one** email only when you click it (shown as plain text), lets you write a reply or a new email (with an
  optional AI step that shows exactly what will be shared), shows the exact draft for review, and saves it to your
  Drafts folder with a link to open it in Outlook. **It never sends email:** `Mail.Send` is never requested, and every
  Microsoft Graph call passes a draft-only allowlist that rejects send, forward, delete and edit endpoints. Tokens
  stay in browser session memory; "ניתוק" deletes them and removes the permission. The `identity` permission and
  `graph.microsoft.com` access are optional and requested only when you press "התחברות". Needs a Microsoft app
  registration in the build (`config/outlook.json`, see `docs/OUTLOOK_SETUP.md`); without one the page says it isn't
  configured and the rest of the extension is unaffected.
- **Outlook drafts are per student and Technion-only.** Each student signs in with their own Technion account
  through one shared app registration owned by the publisher; every request addresses `/me`. Sign-in uses the
  Technion tenant and the returned token's tenant is checked, so other accounts are refused. A new sign-in drops the
  previous student's session, and a silent re-sign-in as someone else ends the session. New owner-only tool
  `scripts/register-outlook-app.sh` (Azure CLI) creates or updates the registration without secrets or `Mail.Send`.
  `npm run release:chrome` now refuses to package while the client ID is missing.
- **New (optional): "היום" study planner.** A skippable questionnaire (courses from Moodle or added by hand,
  courses you want help with, exams/deadlines, daily study time), a Today view with missions (complete, edit,
  postpone, snooze, remove), imported assignments labelled with their real source and due date (from the
  organizer's last sync), a small suggested plan that cites its reasons, opt-in desktop reminders (quiet hours,
  snooze, one notification per slot, rescheduled on startup and every hour so time-zone and DST changes are
  followed), and a calendar (.ics) export with alarms for the phone. All on-device; export and erase included.
  Tests: `tests/unit/planner_core.test.ts`, `tests/e2e_today.py`.
- **Fixed: formulas in AI-built study sites showed as red raw LaTeX** (e.g. a callout reading
  `\vec r(t)=\vec V t+\vec r\,′(t),\qquad …` in red while the equation below rendered fine). Every "build a study
  site" prompt (course, slides, Panopto, lecture video, page AI helper) now gives the AI fixed formula rules and the
  exact `<head>` tags: KaTeX 0.19.1 from jsDelivr pinned with Subresource Integrity, plus a small renderer
  (`src/math/render-math.js`) that renders `\( \)`, `\[ \]`, `$$ $$` and boxes holding bare TeX, normalises
  Unicode primes and thin spaces before primes, keeps math left-to-right inside Hebrew, renders quiz answers added
  later, and on a real error shows the formula's source as readable, non-red text with the reason. The extension
  itself loads nothing remote.
- **New: a "next step" after finished actions.** After connecting Outlook, reading an email (reply vs. reply-all,
  judged only from the recipients), saving a draft, downloading course files or a course pack, sending a study
  preset to the AI (slides, lecture video, Panopto) or downloading a transcript, one short suggestion with a button
  appears. The button only focuses or opens the next control; nothing is sent, saved or shared until you press that
  control. Errors get a recovery step (reconnect, choose another email, ask Technion to approve the app). Dismiss
  with ✕ or Escape; announced to screen readers.
- **Fixed (Moodle theme):** on phones, wide Moodle tables pushed the whole page sideways (the theme's bold headers
  made them wider). They now scroll inside themselves.
- **Build:** the CheeseFork histogram script is taken from the copy in `src/lib/` instead of being downloaded from
  GitHub on every build, so a build from the same source gives the same files.
- **Release tooling:** `npm run release:chrome` builds and checks a Chrome Web Store zip
  (`release/technion-4-de-lazy-chrome-<version>.zip` + `.sha256`). New `npm test` (unit tests),
  `npm run typecheck`, `.gitignore` / `.prettierignore`, GitHub Actions CI and a tag-triggered **draft** release
  workflow. The README referred to a release workflow that wasn't in the repository; it is now.
- Docs: `docs/OUTLOOK_SETUP.md`, `docs/CHROME_WEB_STORE_RELEASE.md`, `docs/GITHUB_RELEASE.md`.
- Tests: `tests/unit/outlook_graph.test.ts` (consent, PKCE/state/nonce, explicit read, edit-before-create, expiry,
  revocation, disconnect, and that no send endpoint or scope can be used) and `tests/e2e_outlook_draft.py` (the page
  against a fake Graph, plus the unconfigured build). `tests/unit/math_rules.test.ts` and `tests/e2e_math.py` (the
  bug report's callout, mixed Hebrew/LaTeX, broken TeX, math added later, offline fallback).

## 1.12.15

- The selected AI in the floating AI button's options (e.g. "Claude") was 4.4:1 in light mode; now 6:1, using the
  same link blue as the rest of the extension. Same colour in the Claude control bar.
- Checked the AI button and Panopto study panels for contrast in light and dark mode; `tests/e2e_panels.py` now
  includes the selected-AI check.

## 1.12.14

- **Fix: unreadable buttons in Moodle's night mode.** With night mode on and custom colours off, grey buttons
  such as "ביטול" and "הוספת קובץ" had near-white text on light grey (1.3:1). This always showed on quiz attempts
  and in the assignment-submission editor, where the colour theme stays off on purpose. Now 10.8:1.
- Night mode without the colour theme: grey helper text (dates, semester names) and red "late" labels were too
  dark on the black page. Both now pass 4.5:1.
- `tests/e2e_moodle.py` checks the night-mode button on the submission editor.

## 1.12.13

- **Fix: rebuilding from the GitHub source made the extension 15× bigger.** `npm run build:bridge` packed the
  Claude connector with all of its development packages (3,377 files, including two 10 MB macOS-only build
  tools), because the ignore list for `mcpb pack` was missing from the source. The new `bridge/.mcpbignore`
  keeps it to the 4 files it needs, and the source zip now includes that file. Store zip: 15 MB → 1 MB; the
  connector itself: 15 MB → 272 KB, the same as the published build. The connector's code is unchanged.

## 1.12.12

Keyboard and screen-reader pass on the panels the extension adds to Technion pages.

- **"Claude wants to do something" dialog:** the keyboard now starts on "לא" (the safe choice), Escape refuses,
  Tab stays inside the dialog, and screen readers announce it as an alert. Before, focus stayed on the page
  behind it, so pressing Enter could act on the page instead.
- **Floating AI button (Moodle):** the ▾ and ✕ buttons now have names ("אפשרויות", "הסתר עד רענון"),
  Escape closes the options, the chosen AI is announced, and the focus ring is visible on the blue bar.
  The green "done" and red "error" states were too faint for white text (3.1:1 and 4.4:1); now 5:1+.
- **Panopto study panel:** opens and closes with the keyboard and Escape, and its status line ("downloaded",
  "copied"…) is read aloud by screen readers. Its green/red status text is now readable in light and dark.
- The control bar's pulsing dot, and all panel animations, stop when the system asks for reduced motion.
- New fixture test `tests/e2e_panels.py`; `tests/e2e_control.py` checks the dialog's keyboard behaviour.

## 1.12.11

Design pass on the extension's own pages (popup, settings, welcome, about, study tools), checked with a new
automated audit (`tests/audit_pages.py`) in light and dark mode, at full width and at 320px.

- **Readable text everywhere (WCAG AA 4.5:1).** Link blue, error red, the WhatsApp/Telegram share buttons, the
  grey "open Moodle" button, section headings on the downloads and recordings pages, and the calendar link were
  all below 4.5:1, some as low as 1.2:1 in dark mode. All now pass, in both themes.
- **Visible keyboard focus.** Every button, link and field now shows a clear 3px ring when you move to it with
  Tab. A few fields (the popup search, the volume slider, the recordings search) used to hide it.
- **Works in a narrow window.** The organizer and grade calculator no longer force a 1180px-wide page: in a
  split-screen window the header and footer fit, the columns stack, and only the wide tables scroll. Settings and
  release notes no longer scroll sideways on small screens.
- Nothing changed in what the extension does, sends or stores.

## 1.12.10

- **Fix: auto-login on the CS faculty sites (grades.cs / webcourse) could stop with an error** when the login page
  had no "submit" button in the expected place. It now submits the form directly instead.
- Auto-login on Panopto no longer errors if the login-provider list is missing from the page.

## 1.12.9

- **Fix: downloads failed for files or Moodle sections with certain names.** Chrome refuses a folder or file name
  that ends with a dot, starts with a dot or a space, or is a reserved Windows name (like `CON`). So a section called
  "פרק 3." made every file in it fail in "download everything", in batch downloads and in single downloads. Names
  are now adjusted to something Chrome accepts (the trailing dot is dropped, `CON` becomes `_CON`), and a ".." in a
  path can no longer step outside the download folder.
- **Fix: a "%" in a file name broke the summary page and emptied folders.** A Moodle file named like "50% off.pdf"
  failed to load with "URI malformed", and in the course builder one such file made the whole folder look empty.
- Tests: `tests/e2e_downloads.py` now also checks awkward folder and file names.

## 1.12.8

- **Fix ("let Claude control a tab"): Claude could still see where you went after leaving Technion.** If you
  followed a link out of Technion in the shared tab, Claude couldn't read or click there, but it was still told the
  page's address and title (in tab info, after a click, after going back, and in the error message), and a
  screenshot wasn't blocked. Now Claude gets only "a non-Technion page" and no screenshot until the tab is back on a
  Technion or Panopto page. Lecture-video downloads also require a real Technion Panopto page.
- **Fix ("let Claude control a tab"): pressing Enter could submit a risky form without asking you.** A form with no
  submit button (for example one whose address deletes or sends something) was submitted without the usual
  "are you sure?" prompt. It now asks first, like every other risky action.
- The print-by-email links in the popup now encode the username and ID number correctly in the link.
- Tests: new `tests/e2e_control.py` with a local stand-in for the Claude connector (`tests/fake_connector.mjs`).

## 1.12.7

- **Fix: one bad file stopped a whole batch download.** When Chrome refused to start a file in a batch (for example
  a name it doesn't accept), the remaining files never downloaded. Now that file is skipped with a notification and
  the batch continues. A file that failed or finished instantly could also leave the queue stuck; that's handled too.
- **Fix: opening two AI actions quickly lost the first one's file.** On the summary page, clicking a second button
  before the first chat had attached its file took the file away from the first chat. Each chat tab now keeps its
  own files.
- **Fix: the recordings list refreshed every 3 days instead of every 30.** A wrong constant (3 days in milliseconds,
  named "thirty days") made the background update of the public recordings list run ten times as often as intended.
- **Privacy policy:** now describes the recordings-list download (a public list read from the original Technion++
  project's database, no personal data sent), which it didn't mention before.
- Tests: new `tests/e2e_downloads.py` for batch downloads.

## 1.12.6

- **Fix: files sent to Claude/ChatGPT from the Panopto panel, the "✨ שלח ל-AI" panel or Outlook could get lost.**
  The background worker kept them only in memory, and Chrome can stop it while the chat tab loads or you log in, so
  the chat opened empty with no file and no message. They are now also kept in the browser's session memory until
  the chat tab picks them up (cleared when the tab closes or the browser quits).
- **Fix: Outlook email writer.** Long emails (over ~6,000 characters) now go to Claude/ChatGPT as an attached `.txt`
  instead of only being copied to the clipboard. The prompt now includes the Hebrew right-to-left rules like every
  other AI prompt. Up to 20,000 characters of the email are captured, and the box still shows exactly what is sent.
- **Fix: Gemini.** Gemini's chat link can't be prefilled, but the extension said "opened in the chat" as if the
  prompt were there. It now says the prompt was copied and that you should paste it (Outlook, the AI panel, Panopto
  and the summary page).
- The Panopto panel no longer says the files "were attached" before the chat tab has actually attached them.
- Settings, README and the privacy policy now list all the Outlook addresses the email writer runs on (since 1.12.5).
- Developer fixes: `npm run lint` no longer lints the bundled pdf.js / CheeseFork files; the Playwright tests use a
  fresh browser profile each run and can no longer reach the real claude.ai / ChatGPT / Gemini / Perplexity (a chat tab
  opened by the extension bypassed the test's network stubs); invented contact details replace personal-looking ones
  in the Outlook test.

## 1.12.5

- **Fix: the Outlook email writer button now appears on the current Outlook web address.** It was only loading on
  `outlook.office.com`, but Microsoft moved Outlook to `outlook.cloud.microsoft` — so on your mailbox the button,
  and the right-click/selection flow, never showed. It now loads on `outlook.cloud.microsoft`, `office365.com` and
  `outlook.live.com` too. (The Tampermonkey userscript was updated the same way.)
- **Added donation buttons for two veteran causes** — פורום יהלומי קרב (יהלומים לחיים) and ארגון נכי צה״ל (ידידי
  הארגון) — in the popup, welcome and about screens. They open each organization's own official donation page; the
  extension never handles the payment, and donating is entirely optional and unlocks nothing.

## 1.12.4

- **Fix: the AI study buttons on the summary page (slides / PDF / תרגול / book / code) now actually send the
  material to Claude on one click.** Before, a long document (more than ~6,000 characters) was only copied to the
  clipboard and you had to paste it by hand — so the buttons looked like they did nothing. Now the extracted text
  rides along as an attached `.txt` file (any length), with a short instruction that opens the chat, Hebrew RTL
  rules included. Claude/ChatGPT get it attached automatically; other AIs get the `.txt` downloaded to drag in.
  Image-only files still send the file itself as before.
- **Same fix for the floating "✨ שלח ל-AI" panel** on Moodle/Technion pages: long page content is now attached as
  a `.txt` for Claude/ChatGPT instead of landing only on the clipboard.

## 1.12.3

- Added a `:)` to the app's display name — it now reads **"Technion 4 de lazy :)"** everywhere the name is shown
  (toolbar tooltip, popup, welcome/about and all extension page titles, and the Chrome Web Store name).

## 1.12.2

- **Fix: the Panopto AI study tools now actually send the lecture to Claude.** Previously the full transcript was
  pushed onto the clipboard and had to be pasted by hand — on a long lecture it was too big to prefill, so the chat
  opened essentially empty and the options looked broken. Now a short instruction opens the chat and **the transcript
  travels as an attached `.txt` file** (any length, no manual paste), together with the video frame where relevant.
  The instruction keeps the Hebrew RTL formatting rules.
- **📄 "Summary up to where I am".** If you open the summary while paused partway through a lecture, it attaches the
  transcript **only up to that moment** plus a **screenshot of the screen at that moment** (the closest the browser
  can get to "the video from the beginning to here" — the actual video stream can't be attached to a chat). The file
  is named e.g. `… - תמליל עד 12-30.txt` so you can see the cut-off.
- **Fix:** guarded a Panopto video-player observer against a missing `viewerContent` element (latent null-deref) and
  the earlier `setupMenu` null-dereference fixes are included.

## 1.12.1

- **Fix: the Outlook writer now targets the email you mean.** It reads your **selection first** — highlight the email
  (or the part you want to answer) and it uses exactly that — and it never captures the reply editor or the signature
  you're typing, so the draft actually responds to the received email. Added a "↻ לכוד מהבחירה" button to re-grab the
  selection, a clear hint when nothing was captured, and a guard so it won't send empty text to the AI.

## 1.12.0

- **✉️ New: AI email writer in Outlook.** On outlook.office.com a floating "נסח תשובה" button drafts a reply to the
  open email in the tone you pick (formal / polite / brief), using the AI you chose in the extension. It first shows
  you the email text it captured, in an editable box, so you see exactly what will be sent; the text goes to the AI
  **only when you click**, and nothing is read or sent in the background. The draft is written in the AI chat for you
  to copy back — the extension never sends the email. This adds one new site the extension runs on
  (`outlook.office.com`); turn the feature off in Settings ("כותב המיילים ב-Outlook").
- **📸 Panopto "explain what's on screen" now includes the picture for every AI.** For Claude/ChatGPT the current
  frame is attached automatically (as before); for Gemini/Perplexity the picture is now saved to your Downloads so
  you can drag it into the chat. Protected all-black frames are skipped (it falls back to a tab screenshot), and if no
  picture can be captured the extension says so instead of silently sending text only.

## 1.11.3

- **✉️ New: compose an email to a lecturer (drafts only).** Next to each lecturer address on a Moodle course page,
  a "נסח מייל" button opens a small chooser: pick a purpose (question, extension request, grade question, meeting,
  thank-you) and a tone (formal / polite / brief). It builds a Hebrew draft using the lecturer's name and the course
  name, then opens it in Outlook's compose window. **It never sends** — Outlook keeps it as a draft for you to
  review, fill in the bracketed parts, and send yourself. No new permissions; nothing is uploaded. Turn the button
  off in Settings ("כפתור ניסוח מייל למרצה").

## 1.11.2

- **Fix: "sidebar to the top" could create a big empty white strip.** On Moodle pages whose course index is a
  custom element (the standard course-index drawer is absent or empty), the top-position layout turned that empty
  drawer into a blank full-width panel. The top layout and its toggle button now activate only when the standard
  course-index drawer actually contains a course index; otherwise the sidebar stays in its normal place.

## 1.11.1

- **Fix: the modern Moodle theme clashed with the custom-colour feature.** If you had custom Moodle colours on
  (`tplus-colours`), section headers still showed the old solid colour bar and the "download all files" buttons
  sat on them as stranded white chips. The modern theme now acts as a single skin: it neutralises those bars,
  restyles the download buttons as soft accent pills, and themes the top bar and links to match. Turn the modern
  theme off to get the custom-colour look back.

## 1.11.0

- **✨ Modern Moodle theme (optional).** It applies on the Moodle sites the extension already supports (moodle24,
  25, 26, 2222, 2223, 2324): a calm lavender-washed page, white cards with a hairline border, one indigo accent,
  pill buttons and tabs, clearer headings, and tidier tables, forms, alerts, badges, dialogs, menus, course
  sections, activity rows, the dashboard timeline and course cards.
    - It works with the extension's Moodle night mode, and with your own Moodle colours (it keeps your navbar
      colour).
    - It changes looks only: it never hides, moves or re-orders Moodle content or controls.
    - It is turned off automatically on the login page, during quiz attempts and on the assignment-submission
      editor. Text editors, file pickers, quiz questions, media and the extension's own panels are never restyled.
    - It is off by default, and your existing choices are kept. Turn it on or off from Settings (site theme → מודל)
      or with the new "✨ עיצוב מודרני" switch in the extension's card inside Moodle. The change applies
      immediately, with no reload.
- **⇅ Course sidebar at the side or the top.** A "⇅ למעלה" button in the header of Moodle's course-index sidebar
  (also in Settings) moves it to a horizontal strip under the top bar, with sections laid out in columns.
  "⇆ לצד" puts it back. Moodle's own open/close button still works, nothing in the index is hidden, and it works
  with or without the theme.

## 1.10.0

- **⏱️ Study mode (new page).** A Pomodoro timer with editable work, break and long-break lengths,
  start/pause/resume/reset/skip, and an optional system notification at the end of each phase. It keeps running when
  the tab is closed (chrome.alarms). Only the settings and the current phase are stored, locally. There is no history
  and no study tracking.
- **🎙️ On-device dictation (same page).** It starts only after you press the mic button and stops when you press stop
  or leave the tab. It uses only Chrome's on-device speech recognition (`processLocally`, Chrome 139+) and never
  falls back to a cloud recogniser; if local recognition isn't available, dictation stays off and the page says why.
  A one-time language-pack download runs only after an explicit click. No audio is kept.
- **Privacy: no more third-party icon requests.** The links tab no longer loads site icons from DuckDuckGo. External
  links show a local letter badge, and Technion links keep their bundled icons.
- **Site theme, per site.** The optional theme for Technion sites can now be switched off for each site (Moodle,
  Panopto, grades, SAP, WebWork, CS sites, other). It is visual only: it never restyles the extension's own panels,
  adds a clear keyboard focus ring and uses AA-contrast link colours in light and dark. The blue navbar recolour was
  removed.
- **Student offers, with honest labels.** Discount labels now match the vendors' official pages (e.g. GitHub Copilot
  Student, Azure $100 / 12 months, the Notion Education Plan with a school email, Autodesk's 1-year educational
  access). A note gives the last-checked date and says there are no affiliate links. A new laptop section lists
  iDigital's official student page (6% on participating Mac/iPad models, student certificate + ID, Israel). No
  official Israeli student page for Lenovo, Dell or HP could be verified, so they are not listed.
- **About and support.** A calmer creator card. PayPal remains the only, optional, support link: the build accepts
  only `https://paypal.me/…`, the copy says donations unlock nothing and payment happens on PayPal's site, and all
  external links use `noopener noreferrer`.
- **Design.** New `DESIGN.md` describes the tokens, states, RTL, dark mode and accessibility rules. The dark-mode
  accent was darkened so white button text meets WCAG AA (3.5:1 → 4.6:1).
- **Privacy policy:** corrected. Attaching a file on claude.ai/chatgpt.com uploads it to that service right away,
  not only when you press send.

## 1.9.0

- **📨 Follow / feedback invitation** in the popup, About and welcome pages — an optional, low-pressure invite to
  follow on Instagram or message about a bug, a missing course or a feature idea. Kept visually separate from the
  donation prompt. Links only, no tracking.
- **Fixed (robustness):** the legacy Moodle script threw "Cannot read properties of undefined" and stopped running
  its features on any course page whose `<body>` lacked a `course-<id>` class; added null-guards there and on two
  other unchecked `getAttribute` splits.
- **Fixed:** the "video → study kit" frame sampler could hang forever if a video never fired a `seeked` event; it now
  times out per frame and skips unreadable frames.
- The Meta site theme keeps navbar text readable (white on the blue bar).

## 1.8.0

- **✨ Meta look for the Technion sites themselves.** A new setting restyles Moodle, Panopto, the grades site, WebWork,
  the CS sites and SAP with the extension's Meta design — Meta-blue links and buttons, rounded cards, soft shadows and
  the Meta font — layered over the real site. It only changes looks, never moving or hiding the site's own controls, so
  it can't break anything. Off by default (Settings → "✨ עיצוב Meta לאתרי הטכניון").

## 1.7.0

- **Ask about what's on the video.** On a Panopto lecture, a new "📸 הסבר לי מה רואים עכשיו" button, and the "Ask AI"
  button on any page with a video, now attach a **picture of the current moment** of the recording to Claude/ChatGPT
  (with the nearby transcript), so the AI sees the formula or slide on screen, not just the words.
- **🎬 Video → study kit.** A new page (popup → "סרטון הרצאה ← סיכום ובוחן") takes a lecture video you downloaded,
  samples frames from it **entirely in your browser**, and sends them — with an optional .srt/.vtt/.txt transcript —
  to the AI for a summary, quiz, flashcards, reconstructed notes or a study site. Nothing is uploaded or stored; the
  frames leave your machine only when you pick an action.
- **Legal protection:** a full [DISCLAIMER.md](DISCLAIMER.md) (no warranty, not affiliated, personal-study-only
  downloads, respect copyright and academic integrity, AI output may be wrong), linked from the About page, and
  shipped inside the extension.
- **Design:** the release-notes page was redesigned as Meta-style cards, matching the rest of the pages.

## 1.6.0

- **Fixed: updates no longer reset your settings.** Old Technion++ upgrade steps compared version text
  (`"1.5.0" < "4.5.0"`), so every update of this extension reset the theme to light, renumbered the GPA calculator's
  courses and cleared the Moodle calendar link. They now run only when upgrading from Technion++ 2.x–4.x.
- **Links with logos.** The links tab is now a grid of tiles with each site's own icon (or a coloured initial when
  offline) and a short description.
- **🗓️ Exam study plan** in the course builder: set the exam date and Claude builds a day-by-day plan from all the
  course's files and recordings.
- **Welcome page** for new installs (auto-login setup, pinning, first steps) and **📣 share** buttons for WhatsApp
  and Telegram in the popup.
- **More platforms:** `npm run build:safari` (iPhone, iPad, Mac via Xcode) and `npm run build:firefox`; instructions
  for Android browsers that run Chrome extensions. Downloads fall back gracefully where the downloads API is missing.
- Fixed: status lines on the summary and course pages were always green, even for errors.

## 1.5.0

- **Summarize anything you study from, not only slides.** "✨ סכם" now appears next to tutorial sheets, Moodle books
  (all chapters, from the print view) and pages, e-books (EPUB), Jupyter notebooks, code and text files, and photos
  (e.g. of the board), as well as PDFs, PowerPoint and Word. It also appears on the material's own page in Moodle
  ("✨ סכם את החומר הזה"), and next to folders ("✨ סכם את התיקייה" summarizes or downloads everything inside).
- **The right buttons for the material.** Tutorials and exercise sheets get "✍️ פתרון מלא לכל התרגילים" and
  "🔁 תרגילים דומים לאימון" first; books get chapter-by-chapter summaries; code and notebooks get "💻 הסבר הקוד".
- **"📝 סיכום של כל החומר"** in the course / folder builder: one summary of every file and recording, with full
  solutions for the tutorials and a formula sheet.
- ☕ The coffee button opens paypal.me/LiadSimchony.

## 1.4.0

- **🎓 E-learning site for a whole course.** On a Moodle course page, "🎓 אתר לימוד לכל הקורס" collects every PDF,
  PowerPoint and Word file (including files inside folders) and every Panopto recording of the course. From there you can:
    - **build an e-learning site with AI**: the extension reads all the files, gets the transcripts of the recordings,
      packs everything into one course pack (by topic, with video links) and opens Claude/ChatGPT with the pack attached
      and a detailed prompt (modules, formulas, worked examples, embedded Panopto videos with jump-to timestamps,
      flashcards and quizzes, final exam, search and progress tracking);
    - **download everything** into "Technion 4 de lazy/<course>/<topic>/" in your Downloads folder (recordings as MP4 if
      you tick the box);
    - **download the course pack** for NotebookLM.
- **Files are attached for you.** When a presentation has to be sent as a file (slides saved as pictures) or with the
  course pack, the extension opens Claude/ChatGPT and attaches the files to the chat box itself; you just press send.
  If attaching fails, the files are downloaded instead.
- **☕ Buy me a coffee** replaces the charity donation buttons. It shows once a payment link is set in `brand.json` →
  `coffee.url` (PayPal: paypal.me/LiadSimchony).
- Fixed: image-only PDFs weren't sent because pdf.js detached the file buffer.

## 1.3.0

- **Summarize Moodle presentations with AI.** A "✨ סכם" button now appears next to every PDF, PowerPoint (PPTX) and
  Word (DOCX) file on Moodle. It opens a page that reads the file with your Moodle login, extracts the text in the
  browser (slide by slide, including the lecturer's notes in PPTX) and sends it to Claude/ChatGPT with ready prompts:
  summary, slide-by-slide summary, flashcards + quiz, likely exam questions, study website, video script, NotebookLM.
  Also in the popup ("סיכום מצגת או PDF עם AI") for files on your computer. When the slides are saved as pictures
  (no text layer), the page downloads the original file and opens the AI with the instruction, so you just drag the file
  in and Claude reads the images, formulas and diagrams. "📎 שלח את הקובץ עצמו" does the same for any file.
- **Hebrew right-to-left documents.** AI summaries, study sites and documents created from Panopto, Moodle files and
  the AI button now include the hebrew-rtl rules (`dir="rtl"`, isolated English/code/numbers, RLM at the start of
  English-first Markdown lines, `cssclasses: [hebrew-rtl]`). Downloaded transcripts start each line with an RLM so
  they stay right-aligned. Can be turned off in settings.
- **🧭 SAP navigator** on the student portal: common tasks (course registration, my courses, requests, certificates,
  exam card, grades, official guides) with the path in words and a "הובל אותי" button that clicks through the portal
  menus for you.
- **New links:** student discounts (GitHub Student Pack, JetBrains, Microsoft 365, Azure for Students, Apple Music
  student, iDigital student prices, Notion, Figma, Autodesk) and "for the lazy" (Wolt, Netflix, Friv, SHEIN,
  Terminal X, Factory 54, ASOS, Zara, Castro, Fox). All searchable from the popup.
- **Fixed:** several popup tools (WebWork assignments, recordings, printing) did nothing after the Claude-control item
  was added, because tool clicks were wired by position. They're now wired by id.

## 1.2.0 — 2026-12-05

- **Panopto study panel** on every recording ("📚 לימוד מההקלטה"): download the lecture as MP4 through Panopto's
  podcast stream (works even when the download button is off; method from Panopto-Video-DL), extra camera/screen
  views, stream-only recordings get their link copied with instructions; download the transcript (from Panopto's
  caption tracks, with timestamps), and turn it into a summary, a study website, flashcards + quiz
  or a video script with the AI of your choice.
- **NotebookLM handoff**: downloads the transcript as a source and opens NotebookLM, for Video Overviews, Audio
  Overviews (podcasts), flashcards and quizzes.
- **Advanced videos**: prepares a ready-to-paste Claude Code request for the Lemo-Opuscar film plugin.
- **Claude connector 1.2.0**: new tools `get_lecture_transcript` and `download_lecture_video`.
- **Fixed: the "קישורים שימושיים" tab did nothing** (the new search box broke the tab lookup).
- Useful links: new sections for the Dean of Students (reservists, scholarships, dorms, counseling,
  accessibility, careers, ombudsperson) and for reservists / veterans (IDF reserves site, Kol Zchut student
  reservist rights, Behatsdaa, Hever, ארגון נכי צה"ל, אגף השיקום, the discharged soldiers division, יהלומים לחיים).
- Fixed: the back button on inner popup pages showed as a black circle.
- The extension now links to its official source, github.com/Isttutter/Technion-4-de-lazy.
- **Donate card** in the popup and About page: if you want to say thanks, donate directly to ארגון נכי צה"ל
  (Israel or abroad) or to פורום יהלומי קרב (עמותת יהלומים לחיים). Money goes straight to them, never through the
  extension. Causes are set in `brand.json`.
- AI button: new presets — study website, flashcards + quiz, video script.

## 1.1.1

- Claude connector: several Claude apps can now use the browser at the same time (a second copy relays through the
  first instead of failing with "port already in use").

## 1.1.0

- **Let Claude control a tab** (Claude Desktop / Claude Code connector) with pairing code, Stop button, confirmation
  before risky actions, password fields blocked, Technion sites only.
- Meta-style redesign (light and dark), new logo.
- Fixed: background listeners were registered twice when settings / calendar / buses / recordings pages were open.

## 1.0.0

- Fork of Technion++ (GPL-3.0), renamed Technion 4 de lazy.
- New: "Ask the AI" button on every Technion site, dark mode for all Technion sites, quick search in the popup,
  redesigned interface, dark mode in the popup.
- Fixed: food page requested a missing stylesheet; settings URL field styling.
