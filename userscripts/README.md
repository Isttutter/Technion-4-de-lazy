# Userscripts

Standalone [Tampermonkey](https://www.tampermonkey.net/) scripts — they work on their own, without installing the full extension.

## outlook-ai-reply.user.js — ניסוח תשובה למייל ב-Outlook

Adds a floating **"✨ נסח תשובה"** button to Outlook on the web (`outlook.office.com`, `outlook.office365.com`, `outlook.live.com`). Click it to:

1. Read the open email — your **selection first**, otherwise a best-effort read of the reading pane. It never reads the reply editor or your signature.
2. Review the captured text in an editable box (use **↻ לכוד מהבחירה** to re-grab a selection).
3. Pick a tone (רשמי / מנומס / קצר) and an AI (Claude / ChatGPT / Gemini / Perplexity / copy).
4. Open that AI with a ready prompt to draft a Hebrew (RTL) reply. The draft is written in the AI chat for you to copy back into Outlook.

**Nothing is read or sent in the background.** The email text goes to the AI provider only when you press the send button, and only the text shown in the box. No uploads, no analytics, no network calls of its own.

### Install

1. Install the Tampermonkey (or Violentmonkey) browser extension.
2. Open `outlook-ai-reply.user.js` — Tampermonkey shows an install page; click **Install**.
   (Or: Tampermonkey dashboard → **+** → paste the file's contents → save.)
3. Open Outlook on the web; the button appears at the bottom-left.

### Notes & limits

- A userscript can't attach files across tabs the way the extension does, so it hands the email to the AI by prefilling the chat (or copying it when the text is very long). For emails this is plenty — they're short.
- Same job as the extension's built-in Outlook writer; this is the no-extension version.
- GPL-3.0-or-later, same license as the extension.
