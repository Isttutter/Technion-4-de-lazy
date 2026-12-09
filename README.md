<p align="center"><img src="src/icons/brand/icon-128.png" width="96" alt="Technion 4 de lazy logo"></p>

<h1 align="center">Technion 4 de lazy :)</h1>

<p align="center">
Everything a lazy Technion student needs, in one browser extension. By <b>Liad Simchony</b>.<br>
Auto-login · all assignments in one place · Panopto downloads & transcripts · AI study tools · a modern Moodle · Claude can control a tab
</p>

<p align="center">
<img alt="Version" src="https://img.shields.io/badge/version-1.13.0-0866FF">
<img alt="Manifest V3" src="https://img.shields.io/badge/Chrome-Manifest%20V3-4285F4?logo=googlechrome&logoColor=white">
<img alt="License GPL-3.0" src="https://img.shields.io/badge/license-GPL--3.0-green">
<img alt="Free" src="https://img.shields.io/badge/price-free-e41e3f">
</p>

<p align="center">
<img src="docs/popup.png" width="260" alt="Popup">&nbsp;&nbsp;<img src="docs/panopto-panel.png" width="260" alt="Panopto study panel">&nbsp;&nbsp;<img src="docs/links.png" width="260" alt="Useful links for students and reservists">
</p>

<p align="center">
<a href="#features">Features</a> · <a href="#install">Install</a> · <a href="#build-from-source">Build</a> ·
<a href="#donate">Buy me a coffee</a> · <a href="#privacy">Privacy</a> ·
<a href="#hebrew">עברית</a>
</p>

---

## Features

### ✨ Study with AI

- **"Ask the AI" button** on every Technion site (Moodle, WebWork, Webcourse, Grades, SAP, Panopto…). One click or
  **Alt+A** turns the page into clean text, keeping tables, links, formulas and form fields, and sends it to
  **Claude, ChatGPT, Gemini or Perplexity** with ready prompts: summary + to-dos, help with an assignment, explain +
  practice, deadlines, translate, **build a study website, flashcards + quiz, video script**.
- 9-digit ID numbers are hidden by default.
- **Hebrew stays right-to-left.** Summaries, sites and documents the AI makes from your pages follow the
  hebrew-rtl rules (`dir="rtl"`, isolated English and code, RLM on English-first Markdown lines,
  `cssclasses: [hebrew-rtl]` for Obsidian). On by default; can be turned off in settings.

### 📑 Summarize anything you study from

A **"✨ סכם"** button next to every lecture and tutorial file on Moodle: PDF, PowerPoint, Word, e-books (EPUB),
Moodle books and pages, Jupyter notebooks, code and text files, and photos. It's also on the material's own page and
next to folders. The extension reads the material with your own login and sends it to the AI with buttons that fit:
tutorials get **full step-by-step solutions** and **similar practice problems**, books get **chapter by chapter**, code
gets **"explain the code"**, and everything gets summaries, flashcards, likely exam questions and study sites. When
pages are pictures (scans, handwriting), the file itself is attached to the chat for you. Files on your computer work
too (popup → "סיכום מצגת, PDF, תרגול או ספר עם AI").

### 🎓 An e-learning site for the whole course

On a Moodle course page, **"🎓 אתר לימוד לכל הקורס"** gathers every file (PDF, PowerPoint, Word, including folders) and
every Panopto recording of the course. Then:

- **Build an e-learning site with AI**: all the text and lecture transcripts go into one course pack, and Claude or
  ChatGPT opens with the pack **already attached** and a prompt for a full site: modules by topic, formulas, worked
  examples, embedded recordings with jump-to timestamps, flashcards, quizzes and a final exam.
- **Download everything** into `Technion 4 de lazy/<course>/<topic>/` (recordings too, if you want).
- **Download the course pack** for NotebookLM (Video and Audio Overviews).

### 📸 Ask about what's on screen, and turn videos into study kits

On a Panopto recording, **"📸 הסבר לי מה רואים עכשיו"** (and the "Ask AI" button on any page with a video) attaches a
**picture of the current frame** to Claude/ChatGPT along with the nearby transcript, so the AI sees the formula or
slide, not just the words. And the **"🎬 Video → study kit"** page turns a lecture video you downloaded into a
summary, quiz, flashcards or study site — frames are sampled **in your browser**, and nothing is uploaded or stored
until you send it.

### 🎬 Panopto: download, transcripts and videos

On every recording, a **"📚 לימוד מההקלטה"** panel lets you:

- **Download the lecture** as MP4 through Panopto's podcast stream, which usually works even when the download button
  is off. Extra camera/screen views are included. Stream-only (HLS) recordings get their link copied with
  instructions. The whole course can be downloaded from the folder page.
- **Download the transcript** from Panopto's own captions, with `[mm:ss]` timestamps. When there are no captions it
  falls back to the slide text.
- **Turn it into study material** with AI: a summary, an interactive study website, flashcards + quiz, or an explainer
  video script.
- **NotebookLM**: saves the transcript as a source and opens NotebookLM, where you can create a **Video Overview**, an
  **Audio Overview** (podcast), flashcards and a quiz.
- **Advanced animated videos** with Claude Code and [Lemo-Opuscar](https://github.com/lemomo-ai/lemo-opuscar): the
  extension saves the transcript and copies a ready request.

### 🤖 Let Claude control a tab

Share one Technion tab with **Claude Desktop** or **Claude Code**. Claude can then read it, click, type, choose
options, scroll, navigate, get the **lecture transcript** and **download the lecture video** for you.

- Only the tab you share, and only Technion sites. A banner shows while Claude is in control, with a **Stop** button.
- Submitting, sending, uploading, deleting or logging out always asks **you** to confirm first. Password fields are
  blocked.
- The browser talks only to a small connector on your own computer (`127.0.0.1`), protected by a pairing code.
- With the NotebookLM connector also installed in Claude Desktop, you can simply ask: _"take the transcript from the
  tab and make a NotebookLM video from it"_.

### 🔗 Useful links, including for reservists and veterans

The **"קישורים שימושיים"** tab groups everything in one place, and the popup's search box finds any of it:

- **Technion sites**: Cheesefork, grades, Outlook, Panopto, Zoom, BookMe rooms, library, academic calendar, map,
  phonebook, sports center, ASAT, licensed software.
- **Dean of Students**: undergraduate portal, reservist accommodations and grants, scholarships, dorms, counseling,
  accessibility and exam accommodations, careers, student ombudsperson.
- **Reservists, disabled veterans and benefits**: the IDF reserves site, Kol Zchut (student reservist rights),
  Behatsdaa, Hever, ארגון נכי צה"ל, the Ministry of Defense Rehabilitation Department, the Discharged Soldiers and
  Reservists Division, and יהלומים לחיים (פורום יהלומי קרב).
- **Student discounts**: GitHub Student Pack (Copilot Student), JetBrains IDEs, Microsoft 365 with your Technion
  account, Azure for Students, Apple Music student plan, Notion Education Plan, Figma, Autodesk. Labels follow the
  vendors' official pages, with a "last checked" date. There are no affiliate links, and offers can change.
- **Student laptops**: iDigital's official student page (participating Mac/iPad models, Israel, student certificate +
  ID). No official Israeli student page could be verified for Lenovo, Dell or HP, so they aren't listed.
- **For the lazy**: Wolt, Netflix, Friv games, and shopping: SHEIN, Terminal X, Factory 54, ASOS, Zara, Castro, Fox.

### 🗓️ Exam study plan

In the course builder, pick the exam date and press **"🗓️ תוכנית למידה למבחן"**: Claude gets all the course material
and builds a realistic day-by-day plan (which file, which recording and timestamps, which exercises), with check
questions for each day and a "must know if I'm out of time" list.

### 🧭 SAP navigator

On the SAP student portal, a **"🧭 ניווט ב־SAP"** button lists common tasks (course registration, my courses,
requests and appeals, certificates, exam card, grades) with the path in words. **"הובל אותי"** clicks through the
portal menus for you, and each task links to the official guide.

### 🧰 Everything from Technion++

Auto-login to Moodle, Panopto, SAP, CS sites and Grades · upcoming assignments from Moodle, CS and WebWork with
notifications · the **Organizer** that combines them all · Panopto upgrades (speed, volume boost, dark mode, course
downloads) · GPA calculator · real-time buses · open restaurants · printing · course material downloads.

### 📅 Today: missions, a small plan and reminders (optional)

**"היום"** in the tools tab (or the welcome page) starts with a one-minute, skippable questionnaire: your courses
(picked from the ones the extension knows from Moodle, or added by hand), courses you want extra help with, exams or
deadlines you want to track, and how many minutes you can study on each weekday. Then the page shows:

- **today's missions**: add, edit, mark done, move to tomorrow, snooze for an hour or remove;
- **upcoming assignments** from the organizer's last sync (Moodle, WebWork, CS) and your own organizer items, each
  labelled with its source and due date. Open the organizer once to sync; nothing is invented;
- **a small suggested plan** that fits the time you chose for today and says why each item is there. Nothing is
  added until you press "+ להוסיף".

**Reminders on the computer** are off until you turn them on: time, days, quiet hours, snooze, and a test button.
Each reminder time notifies at most once, a reminder hours late (computer asleep) is dropped, and the schedule is
recomputed on browser start and every hour, so time-zone and daylight-saving changes are followed. The browser has to
be running.

**On the phone:** a Chrome extension can't notify a phone, and there's no server. Instead, download a calendar file
(`.ics`) with your missions for the next 7 days and upcoming due dates, with alarms, and open it on the phone
(iPhone: open the file → Add All; Android: import it at calendar.google.com → Settings → Import). It's a one-time
import: after changes, download a new file (some calendars may then show duplicates).

Everything stays in this browser. Export your answers and missions as JSON, or erase them all, from the page.

### 🎵 Calm study music

**"מוזיקה מרגיעה ללמידה"** in the popup opens the study page with a calm, meditative soundtrack that plays on repeat:
soft pad chords, gentle chimes and optional rain. It is generated live on your computer with the Web Audio API, so
there are no audio files, no downloads and no network requests. Volume and rain are remembered.

### 📚 Summarize every file in a Moodle topic

Each course topic with two or more files gets **"✨ סכם את כל הקבצים בנושא (N)"**. It pulls the text out of every
PDF / PowerPoint / Word file in that topic, merges them into one text file (each file under its own header), and lets
you send it to the AI in one click: full solutions, a summary, flashcards and a quiz, a study site, and more.

### 🤖 NotebookLM video through Claude Code

On a Panopto recording and on the summary page, **"🤖 סרטון ב־NotebookLM דרך Claude Code"** downloads the transcript
(or the material) to your Downloads and copies a ready prompt. In a terminal, run `cd ~/Downloads && claude`, paste,
and press Enter: Claude Code uses its NotebookLM connector to create a notebook, add the source and generate a Video
Overview. A browser extension can't open a terminal or talk to MCP by itself, so this is a one-paste handoff.

### 🔀 Pick the AI anywhere

Every AI panel (the floating "שאל AI" panel, the Panopto study panel, the summary page and the Outlook assistant) has a
one-tap picker: Claude, ChatGPT, Gemini, Perplexity or copy-only. The choice is saved for the whole extension.

### ⏱️ Study mode: Pomodoro and on-device dictation

**"מצב לימוד"** in the tools tab opens a Pomodoro timer and a dictation box.

- The timer has editable lengths, pause/resume/reset/skip and optional notifications. It keeps running with the tab
  closed. Only its settings and the current phase are stored, locally; there is no history or tracking.
- Dictation starts only when you press the mic. It uses Chrome's on-device speech recognition only (Chrome 139+) and
  never a cloud fallback. If local recognition isn't available for your language, it stays off and says so. No audio
  is kept.

### ✉️ AI email assistant in Outlook

On Outlook on the web (`outlook.cloud.microsoft`, `outlook.office.com`, `outlook.office365.com`, `outlook.live.com`), a
floating **"✨ עוזר מיילים"** button opens a panel with two modes:

- **Reply**: reads the open email (your selection first, otherwise the reading pane — never your own draft) into an
  editable box, and asks your chosen AI to draft a reply in the tone you pick.
- **New email**: type in one line what the email should say (and optionally to whom), and the AI drafts it.

Copy the AI's draft and press **"📥 הכנס לטיוטה ב-Outlook"**. It is placed into Outlook's reply box (the reply is
opened for you if needed), or a new prefilled Outlook draft opens. **It never presses Send**: you review and send it
yourself. This needs no Microsoft app registration. Choose the AI (Claude / ChatGPT / Gemini / Perplexity / copy) right
in the panel. Toggle in Settings.

### 📝 Save Outlook drafts (optional)

The **"טיוטות ב-Outlook"** page (popup → "טיוטות ב-Outlook", Settings, or "📝 לשמור תשובה כטיוטה" in the Outlook
panel) lets **each student connect their own Technion Microsoft account** (`@campus.technion.ac.il`) with explicit
consent, reads **one** email only when you click it
(shown as plain text), lets you write a reply or a new email — optionally with AI help that shows exactly what will
be shared — shows the exact draft for review, and saves it to your **Drafts** folder with a link to open it.

- **Never sends.** It never requests `Mail.Send`; every Microsoft Graph call passes a draft-only allowlist
  (`src/js/outlook_graph.ts`) that blocks send, forward, delete and edit endpoints. You send from Outlook yourself.
- **Opt-in and reversible.** The `identity` permission and `graph.microsoft.com` access are optional, requested only
  when you press "התחברות". Tokens live in session memory only. "ניתוק" deletes them and removes the permission.
- **Your mailbox only.** Delegated access to `/me` (the signed-in student's own mailbox); no shared or service
  account. Sign-in is restricted to the Technion tenant, and sessions never carry over between students.
- **One-time publisher setup.** The publisher registers one shared Microsoft app (`scripts/register-outlook-app.sh`)
  and its public client ID goes in `config/outlook.json`. The repository doesn't have that ID (the Technion directory
  doesn't let students register apps), so builds leave this feature out entirely (no button, no link, no `identity`
  or Graph permission) and the 📥 insert button is the way to make drafts: [docs/OUTLOOK_SETUP.md](docs/OUTLOOK_SETUP.md).
  Technion may also require an administrator to approve the app before students can connect.

### ✉️ Draft an email to a lecturer

On a course page, a **"נסח מייל"** button next to each lecturer's address builds a Hebrew email in the tone you pick
(formal / polite / brief) for a chosen purpose, and opens it in **Outlook's compose window**. It only _creates_ the
draft — it never sends. Toggle it in Settings.

### ✨ Modern Moodle theme and a movable course sidebar

On the supported Moodle sites, the site theme becomes a fuller Moodle design: cards, sections, activity rows,
tables, forms, buttons, alerts, badges, dialogs and the dashboard, in light and night mode.

- It changes looks only, and it stays off on login, quiz attempts and the submission editor.
- Toggle it under Settings (site theme → מודל) or with "✨ עיצוב מודרני" in the extension's card inside Moodle.
- **"⇅ למעלה"** in the course-index sidebar moves the sidebar to a strip at the top; **"⇆ לצד"** moves it back.

### ✨ Site theme for the Technion sites

An optional setting ("✨ עיצוב Meta לאתרי הטכניון") adds a light visual layer to Moodle, Panopto, grades, WebWork, the
CS sites, SAP and other Technion pages: accent links and buttons, rounded cards and a clear keyboard focus ring.

- It is off by default and can be switched off per site; it reverts immediately, with no reload.
- It changes looks only: it never moves, hides or resizes the site's controls, and it never restyles the extension's
  own panels.
- Its colours meet WCAG AA in light and dark.

### 🎨 Design

Links show bundled icons or a local letter badge in a tile grid (no third-party icon requests). See
[DESIGN.md](DESIGN.md) for the tokens and accessibility rules. A welcome page walks new users through setup, and
"📣 שתף" sends the extension to your class WhatsApp or Telegram group. A Meta-inspired design system for the popup, settings, Organizer and calculator, in light and dark. Also **dark mode
for every Technion site** and **quick search** in the popup.

---

## Install

### From a release (recommended)

1. Download `Technion-4-de-lazy-<version>.zip` from the [Releases](../../releases) page and unzip it into a folder you
   keep. Chrome loads the extension from that folder, so don't delete it.
2. Open `chrome://extensions` (or `edge://extensions`), turn on **Developer mode**, click **Load unpacked** and pick the
   folder that has `manifest.json` in it.
3. Pin the extension, open its settings and enter your Technion username and password for auto-login.

To update, unzip the new version over the same folder and click **↻ Reload** on `chrome://extensions`.

### 📱 iPhone, iPad, Android and other browsers

The same extension runs outside desktop Chrome too:

| Where                          | How                                                                                                                                                                                                                                                              |
| ------------------------------ | ---------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| **Edge, Brave, Arc, Opera**    | Same zip, same steps as Chrome (`edge://extensions`, `brave://extensions`…).                                                                                                                                                                                     |
| **Firefox (computer)**         | `npm run build:firefox`, then `about:debugging` → This Firefox → Load Temporary Add-on → pick the zip. For a permanent install it has to be signed on addons.mozilla.org.                                                                                        |
| **Android**                    | Browsers that run Chrome extensions, such as **Lemur** or **Quetta**, install it from the Chrome Web Store (or Lemur from a `.crx` file). **Firefox for Android** works once the add-on is on addons.mozilla.org. Chrome for Android doesn't support extensions. |
| **iPhone / iPad / Mac Safari** | On a Mac with Xcode: `npm run build:safari` builds an Xcode project. Open it, choose your iPhone and press Run, then turn it on in Settings → Apps → Safari → Extensions. Sharing it with others needs the Apple Developer Program and the App Store.            |

On Android tablets and phones the toolbar popup opens as a full page, laid out for touch. On phones some features are
limited: Safari on iPhone has no downloads API (files are saved one by one, without
folders), "Claude controls a tab" needs Claude Desktop on a computer, and study reminders aren't reliable in phone
browsers; use the calendar export on the "היום" page instead.

### Claude Desktop connector (optional)

1. In the extension settings → **"🤖 לתת ל־Claude לשלוט בלשונית"**, download `technion-4-de-lazy.mcpb` and double-click
   it. Claude Desktop installs it.
2. Copy the **pairing code** from the extension settings into the connector's settings in Claude Desktop.
3. On the page you want help with, click **"🤖 תן ל־Claude לשלוט בלשונית"** in the popup, then ask Claude.

For Claude Code:

```bash
claude mcp add technion-4-de-lazy -e TFDL_TOKEN=<pairing code> -- node /path/to/bridge/server/index.js
```

---

## Build from source

Requirements: Node 20+.

```bash
npm ci
npm run build:bridge     # Claude connector → bridge/technion-4-de-lazy.mcpb (bundled into the extension)
npm run build            # production build → dist/ and dist.zip (+ source.zip)
npm run build:dev        # unminified build with source maps
npm run release:chrome   # checks + tests + build → release/technion-4-de-lazy-chrome-<version>.zip (store upload)
```

Load `dist/` with **Load unpacked**. The build is reproducible: third-party files come from `node_modules` and
`src/lib/`, not from the network.

Checks: `npm run check` (Prettier + ESLint + TypeScript) and `npm test` (unit tests, Node 22.18+). Browser tests with
local fixtures (Python Playwright + Chrome for Testing) are described in [tests/README.md](tests/README.md).

Releases: `.github/workflows/ci.yml` checks every push and PR. Pushing a tag like `v1.13.0` runs
`.github/workflows/release.yml`, which builds and checks everything and creates a **draft** GitHub release; the owner
reviews and publishes it. Chrome Web Store uploads are manual. See [docs/GITHUB_RELEASE.md](docs/GITHUB_RELEASE.md)
and [docs/CHROME_WEB_STORE_RELEASE.md](docs/CHROME_WEB_STORE_RELEASE.md).

### Project layout

| Path                                          | What                                                                                  |
| --------------------------------------------- | ------------------------------------------------------------------------------------- |
| `brand.json`                                  | Name, author, description and donation causes; the build injects them everywhere      |
| `src/manifest.json`                           | Extension manifest (MV3)                                                              |
| `src/html/popup.html`                         | Popup: tools, useful links, donate card                                               |
| `src/js/`                                     | TypeScript: popup, options, Organizer, content scripts, service worker                |
| `src/js/ai_helper.ts`                         | "Ask the AI" button                                                                   |
| `src/js/panopto_study.ts`                     | Panopto download / transcript / NotebookLM panel                                      |
| `src/js/ai_control.ts`, `src/js/ai_bridge.ts` | "Let Claude control this tab" (page side + background side)                           |
| `src/js/site_dark.ts`                         | Dark mode for Technion sites                                                          |
| `src/js/site_meta.ts`                         | Optional site theme + modern Moodle theme toggle (+ course-sidebar position)          |
| `src/js/focus.ts`, `src/js/pomo.ts`           | Study mode: Pomodoro timer and on-device dictation                                    |
| `src/css/tsk.css`                             | Extension design system (tokens + components, light and dark)                         |
| `src/css/moodle_theme.css`                    | Modern Moodle theme (see [DESIGN.md](DESIGN.md) §10)                                  |
| `src/js/outlook.ts`                           | Outlook on the web: "✨ נסח תשובה" AI button                                          |
| `src/js/outlook_graph.ts`, `outlook_draft.ts` | Optional Outlook drafts (Microsoft Graph, draft-only) and its page                    |
| `config/outlook.json`                         | Microsoft app registration for Outlook drafts (empty = feature left out of the build) |
| `tests/`                                      | Unit tests (`tests/unit`) and browser tests with local fixtures (no real data)        |
| `scripts/`                                    | Chrome Web Store packaging, store screenshots, Safari build                           |
| `docs/`                                       | Release, store and Outlook setup guides                                               |
| `bridge/`                                     | Claude Desktop / Claude Code connector (MCP server, packed as `.mcpb`)                |

### Contributing

Bug reports and pull requests are welcome. Please run `npm run check` before opening a PR, and keep new UI in
`src/css/tsk.css` so it works in both light and dark mode. Changes are listed in [CHANGELOG.md](CHANGELOG.md).

---

<a id="donate"></a>

## ☕ Support (optional)

The extension is free and will stay free. Donations unlock nothing. If it saved you time, you can leave a one-time
tip through PayPal from the About page or the popup. Payment happens on PayPal's site, never inside the extension.
The button appears only when `brand.json` → `coffee.url` is an `https://paypal.me/…` link (here:
[paypal.me/LiadSimchony](https://paypal.me/LiadSimchony)). Forks set their own. The popup and About page also link to
two veteran causes — **פורום יהלומי קרב (יהלומים לחיים)** and **ארגון נכי צה״ל (ידידי הארגון)** — opening their own
donation pages; charity links must be on the host allowlist in `vite.config.ts`.

## Privacy

Your username, password and settings stay in your browser. Nothing is collected, there are no analytics and there are
no servers of our own. Page content goes to an AI service only when you click, and only to the one you chose. See
[PRIVACY.md](PRIVACY.md).

## Disclaimer

See **[DISCLAIMER.md](DISCLAIMER.md)** for the full terms (no warranty, personal-study-only downloads, respect
copyright and academic integrity, AI output may be wrong). In short: an independent student project. **Not affiliated with, endorsed by or supported by the Technion – Israel Institute of
Technology.** "Technion" is used only to describe the websites the extension works with. Download lectures only for
your own studying, and respect your lecturers' choices and the Technion's rules.

## License & credits

GNU **GPL-3.0**. See [LICENSE](LICENSE).

The Panopto download and caption method (podcast stream + caption tracks from `DeliveryInfo.aspx`) follows the
approach of [Panopto-Video-DL](https://github.com/Panopto-Video-DL/Panopto-Video-DL-browser); the implementation here
is our own.

Technion 4 de lazy is a modified version of [Technion++](https://github.com/TheBooker66/Technion-Plus-Plus) by Ethan
Amiran (itself based on Technion+ by Maor Levy), licensed under GPL-3.0. Modifications © 2026 Liad Simchony.

---

<a id="hebrew"></a>

<div dir="rtl">

## בעברית

**Technion 4 de lazy**: כל מה שסטודנט עצלן בטכניון צריך, בתוסף אחד. פותח על ידי **ליעד שמחוני**.

- **כפתור "שאל את ה־AI"** בכל אתרי הטכניון (או Alt+A): סיכום, עזרה בתרגיל, בניית אתר לימוד, כרטיסיות ובוחן, תסריט
  לסרטון. עובד עם Claude, ChatGPT, Gemini או Perplexity.
- **אתר לימוד לכל הקורס:** כפתור "🎓 אתר לימוד לכל הקורס" במודל אוסף את כל הקבצים וההקלטות, ובונה מהם עם Claude אתר
  לימוד מלא (מודולים, נוסחאות, סרטונים מוטמעים, בחנים) — או מוריד את הכל בבת אחת.
- **סיכום כל חומר לימוד:** כפתור "✨ סכם" ליד כל PDF, מצגת, תרגול, ספר, מחברת, קוד ותמונה במודל — לתרגולים יש פתרון מלא צעד אחר צעד ותרגילים דומים — סיכום, שקף אחר שקף, כרטיסיות, שאלות
  מבחן, אתר לימוד או NotebookLM.
- **ניווט ב־SAP:** רשימת משימות נפוצות (רישום, בקשות, אישורים, כרטיס נבחן) וכפתור "הובל אותי" שלוחץ בשבילך על
  התפריטים.
- **פנופטו:** הורדת ההרצאה כ־MP4, הורדת התמליל, הפיכתו לחומר לימוד עם AI, ו־**NotebookLM** לסרטון או פודקאסט
  מההרצאה.
- **Claude שולט בלשונית:** משתפים לשונית אחת, ו־Claude Desktop קורא, לוחץ, מקליד, מוריד הקלטות ומחלץ תמלילים. יש פס
  עם כפתור "עצור", וכל הגשה או מחיקה מחכה לאישור שלך.
- **קישורים שימושיים:** אתרי הטכניון, דיקנט הסטודנטים (מילואים, מלגות, מעונות, ייעוץ, נגישות), וקישורים למשרתי
  מילואים ולנכי צה"ל: אתר המילואים, כל זכות, בהצדעה, חבר, ארגון נכי צה"ל, אגף השיקום, האגף לחיילים משוחררים
  ויהלומים לחיים. וגם הטבות לסטודנטים (GitHub, JetBrains, אופיס, Apple Music, iDigital ועוד) וקישורים לעצלנים: וולט,
  נטפליקס, Friv ואתרי אופנה.
- **כל מה שהיה ב־Technion++:** התחברות אוטומטית, מטלות קרובות והארגונית, שדרוגי פנופטו, מחשבון ממוצע, אוטובוסים ועוד.
- **עיצוב חדש** בהיר וכהה, ומצב כהה לכל אתרי הטכניון.

**התקנה:** מורידים את הקובץ מ־Releases ופותחים אותו לתיקייה. נכנסים ל־`chrome://extensions`, מפעילים Developer mode,
לוחצים Load unpacked ובוחרים את התיקייה.

**☕ תמיכה (לא חובה):** התוסף חינמי ותרומה לא פותחת שום דבר. מי שרוצה יכול להשאיר תמיכה חד־פעמית דרך PayPal מדף "אודות". התשלום מתבצע באתר PayPal.

התוסף אינו קשור לטכניון. קוד פתוח ברישיון GPL-3.0, מבוסס על Technion++.

</div>
