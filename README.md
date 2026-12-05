<p align="center"><img src="src/icons/brand/icon-128.png" width="96" alt="Technion 4 de lazy logo"></p>

<h1 align="center">Technion 4 de lazy</h1>

<p align="center">
Everything a lazy Technion student needs, in one browser extension. By <b>Liad Simchony</b>.<br>
Auto-login · all assignments in one place · Panopto downloads & transcripts · AI study tools · Claude can control a tab
</p>

<p align="center">
<img alt="Version" src="https://img.shields.io/badge/version-1.2.0-0866FF">
<img alt="Manifest V3" src="https://img.shields.io/badge/Chrome-Manifest%20V3-4285F4?logo=googlechrome&logoColor=white">
<img alt="License GPL-3.0" src="https://img.shields.io/badge/license-GPL--3.0-green">
<img alt="Free" src="https://img.shields.io/badge/price-free-e41e3f">
</p>

<p align="center">
<img src="docs/popup.png" width="260" alt="Popup">&nbsp;&nbsp;<img src="docs/panopto-panel.png" width="260" alt="Panopto study panel">&nbsp;&nbsp;<img src="docs/links.png" width="260" alt="Useful links for students and reservists">
</p>

<p align="center">
<a href="#features">Features</a> · <a href="#install">Install</a> · <a href="#build-from-source">Build</a> ·
<a href="#donate">Donate</a> · <a href="#privacy">Privacy</a> ·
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

### 🧰 Everything from Technion++

Auto-login to Moodle, Panopto, SAP, CS sites and Grades · upcoming assignments from Moodle, CS and WebWork with
notifications · the **Organizer** that combines them all · Panopto upgrades (speed, volume boost, dark mode, course
downloads) · GPA calculator · real-time buses · open restaurants · printing · course material downloads.

### 🎨 Design

A Meta-inspired design system for the popup, settings, Organizer and calculator, in light and dark. Also **dark mode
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
npm run build:bridge               # Claude connector → bridge/technion-4-de-lazy.mcpb
npx vite build                     # production build → dist/ and dist.zip (+ source.zip)
npx vite build --mode development  # unminified build with source maps
```

Load `dist/` with **Load unpacked**.

Checks: `npx tsc --noEmit -p .` · `npx eslint .` · `npx prettier --check .` (or `npm run check`).

Pushing a tag like `v1.2.0` makes GitHub Actions build everything and publish a Release with the extension zip and the
connector attached (`.github/workflows/release.yml`).

### Project layout

| Path                                          | What                                                                             |
| --------------------------------------------- | -------------------------------------------------------------------------------- |
| `brand.json`                                  | Name, author, description and donation causes; the build injects them everywhere |
| `src/manifest.json`                           | Extension manifest (MV3)                                                         |
| `src/html/popup.html`                         | Popup: tools, useful links, donate card                                          |
| `src/js/`                                     | TypeScript: popup, options, Organizer, content scripts, service worker           |
| `src/js/ai_helper.ts`                         | "Ask the AI" button                                                              |
| `src/js/panopto_study.ts`                     | Panopto download / transcript / NotebookLM panel                                 |
| `src/js/ai_control.ts`, `src/js/ai_bridge.ts` | "Let Claude control this tab" (page side + background side)                      |
| `src/js/site_dark.ts`                         | Dark mode for Technion sites                                                     |
| `src/css/tsk.css`                             | Design system (tokens + components, light and dark)                              |
| `bridge/`                                     | Claude Desktop / Claude Code connector (MCP server, packed as `.mcpb`)           |

### Contributing

Bug reports and pull requests are welcome. Please run `npm run check` before opening a PR, and keep new UI in
`src/css/tsk.css` so it works in both light and dark mode. Changes are listed in [CHANGELOG.md](CHANGELOG.md).

---

<a id="donate"></a>

## ❤️ Donate / תרומה

The extension is free and will stay free. If it saved you time, donate directly to one of these. The money goes
straight to them and never passes through this project.

- **ארגון נכי צה"ל** (IDF Disabled Veterans Organization): [in Israel (₪)](https://yedidim-inz.org.il/donate/) ·
  [from abroad](https://zdvo.org/?p=4197)
- **פורום יהלומי קרב** (עמותת יהלומים לחיים, for veterans with combat PTSD):
  [donate (₪)](https://diamonds4life.co.il/donations/)

Forks can change the list in `brand.json` → `donate`.

## Privacy

Your username, password and settings stay in your browser. Nothing is collected, there are no analytics and there are
no servers of our own. Page content goes to an AI service only when you click, and only to the one you chose. See
[PRIVACY.md](PRIVACY.md).

## Disclaimer

An independent student project. **Not affiliated with, endorsed by or supported by the Technion – Israel Institute of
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
- **פנופטו:** הורדת ההרצאה כ־MP4, הורדת התמליל, הפיכתו לחומר לימוד עם AI, ו־**NotebookLM** לסרטון או פודקאסט
  מההרצאה.
- **Claude שולט בלשונית:** משתפים לשונית אחת, ו־Claude Desktop קורא, לוחץ, מקליד, מוריד הקלטות ומחלץ תמלילים. יש פס
  עם כפתור "עצור", וכל הגשה או מחיקה מחכה לאישור שלך.
- **קישורים שימושיים:** אתרי הטכניון, דיקנט הסטודנטים (מילואים, מלגות, מעונות, ייעוץ, נגישות), וקישורים למשרתי
  מילואים ולנכי צה"ל: אתר המילואים, כל זכות, בהצדעה, חבר, ארגון נכי צה"ל, אגף השיקום, האגף לחיילים משוחררים
  ויהלומים לחיים.
- **כל מה שהיה ב־Technion++:** התחברות אוטומטית, מטלות קרובות והארגונית, שדרוגי פנופטו, מחשבון ממוצע, אוטובוסים ועוד.
- **עיצוב חדש** בהיר וכהה, ומצב כהה לכל אתרי הטכניון.

**התקנה:** מורידים את הקובץ מ־Releases ופותחים אותו לתיקייה. נכנסים ל־`chrome://extensions`, מפעילים Developer mode,
לוחצים Load unpacked ובוחרים את התיקייה.

**תרומה:** התוסף חינמי. מי שרוצה להגיד תודה מוזמן לתרום ישירות ל[ארגון נכי צה"ל](https://yedidim-inz.org.il/donate/) או
ל[פורום יהלומי קרב](https://diamonds4life.co.il/donations/).

התוסף אינו קשור לטכניון. קוד פתוח ברישיון GPL-3.0, מבוסס על Technion++.

</div>
