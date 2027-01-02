# Privacy Policy — Technion 4 de lazy

### Outlook email assistant (optional)

On Outlook on the web (outlook.cloud.microsoft, outlook.office.com, outlook.office365.com, outlook.live.com), the
"✨ עוזר מיילים" button opens a small panel. In **reply** mode it captures the open email's text and shows it to you in
an editable box; in **new email** mode you type what the email should say. Only when you press "נסח" is that text
(plus the subject) sent to the AI provider you selected (Claude, ChatGPT, Gemini or Perplexity) to draft the email,
under that service's own privacy policy. When you press "📥 הכנס לטיוטה ב-Outlook", the draft you pasted is put into
Outlook's reply box, or a new Outlook draft is opened with it. If the paste box is empty, the clipboard is read **once,
on that click only**, to get the draft. The extension **never sends an email**. Nothing is read from your mailbox or
sent in the background, and the feature can be switched off in Settings.

### Outlook drafts (optional, off until you connect)

The "טיוטות ב-Outlook" page can save drafts in your own Microsoft mailbox through Microsoft Graph. Each student signs
in with their own Technion account; the extension only ever accesses the mailbox of the person who signed in, and
only Technion accounts are accepted. Nothing happens until you press "התחברות ל-Outlook" and approve Microsoft's
consent screen. It asks for `User.Read` (your name and address)
and `Mail.ReadWrite` (needed to read an email you choose and to create a draft), **never `Mail.Send`**, and the code can
only call the read and create-draft endpoints, so **it never sends, forwards or deletes email**.

- It reads your mailbox only when you click: the list shows subject, sender and date of your latest 15 inbox emails
  (no bodies), and an email's text is read only when you pick that email. Nothing is read in the background.
- What you write is saved as a draft in your own Drafts folder at Microsoft. It goes nowhere else.
- The email's text goes to an AI service only if you open "עזרה מ-AI" and press its button, after seeing exactly what
  will be shared; it then goes to the AI provider you chose, under that service's policy.
- Microsoft access tokens are kept only in the browser's session memory (gone when the browser closes); your account
  name and address are kept locally to show who is connected. "ניתוק" deletes both and removes the permission; you can
  also revoke the app at myapps.microsoft.com or account.live.com/consent/Manage.
- Microsoft handles the sign-in and your mailbox under its own privacy policy. The extension's author receives nothing.

_Last updated: 9 December 2026 (v1.14.0)_

**Short version: your data stays in your browser.**

- **Login details** (username, password, ID number) are stored only in your browser's local extension storage, in
  obfuscated form. They are used only to log you in to Technion systems and are sent only to those Technion
  systems, exactly as if you had typed them yourself.
- **No servers, no tracking.** The extension has no servers of its own and no analytics, ads or trackers. Nothing is
  collected, sold or shared.
- **AI helper.** When — and only when — you click the "Ask AI" button (or press Alt+A), the text of the current page
  is copied to your clipboard and/or opened in the AI service you chose (Claude, ChatGPT, Gemini or Perplexity).
  That service handles it under its own privacy policy. 9-digit ID numbers are hidden by default before anything
  leaves the page. You can turn the button off in the settings. "Build a study site" prompts ask the AI to make a
  page that loads the KaTeX math library from cdn.jsdelivr.net (one pinned version, integrity-checked); jsDelivr is
  contacted only by that generated page, when you open it, never by the extension.
- **"היום" (study planner, optional).** Questionnaire answers (courses, exams you add, study time, reminder
  settings) and your missions are stored only in this browser's local extension storage. Nothing is sent anywhere.
  Reminders are local browser notifications. The phone calendar file (.ics) is created on your computer and goes
  only where you send it. "מחיקת כל התשובות והמשימות" erases it all and stops reminders.
- **"Let Claude control this tab".** Off until you share a tab. While a tab is shared, the extension connects only
  to the companion connector running on your own computer (127.0.0.1), protected by a pairing code you copy
  yourself. Claude (through Claude Desktop / Claude Code) can then read and act on that one tab, under Anthropic's
  privacy policy. Password fields are never filled by Claude, risky actions (submit / send / upload / delete) need
  your confirmation, and "Stop" ends it immediately.
- **Third-party data fetched by features you use:** real-time bus arrivals (curlbus.app) and course histograms
  (CheeseFork). These requests contain no personal data. Icons in the popup's links tab are bundled with the
  extension or drawn locally as a letter badge, so no icon service is contacted.
- **Recordings list.** The "הקלטות" page uses a public list of Panopto recordings per course, kept in an IBM Cloudant
  database run by the original Technion++ project. The extension downloads that list in the background about once
  every 30 days, and when you search the recordings page while your copy is more than a week old. The request only
  reads the list (your search stays in the browser) and sends no personal data, but like any web request it reveals
  your IP address to that server.
- **Sending files to Claude / ChatGPT.** When you choose to summarize a file, the extension opens claude.ai or
  chatgpt.com and attaches that file to the chat box there. Attaching uploads the file to that service right away
  (that is how those sites work), under its own privacy policy; your message is sent only when you press send.
- **Summarize a whole topic.** "✨ סכם את כל הקבצים בנושא" downloads that Moodle topic's files from Moodle into your
  browser, extracts their text locally, and — only when you pick an action — sends the merged text to your chosen AI as
  one text file, like any other summary.
- **SAP request files.** "📦 כל הקבצים של הבקשה" and "🗂️ הקבצים מכל הבקשות" read your request documents from the
  Technion's SAP service, with the login you already have, only when you press them. The ZIP is built in your browser
  and saved to your Downloads folder. Nothing is sent anywhere or kept by the extension.
- **NotebookLM through Claude Code.** That button only downloads the material to your Downloads folder and copies a
  ready prompt. Nothing is sent anywhere until you paste the prompt into Claude Code yourself.
- **Calm study music** is generated live on your computer (Web Audio). No audio files are downloaded and no network
  request is made. Your volume / rain choice is saved locally.
- **Removing your data:** uninstalling the extension deletes everything it stored.

Questions: open an issue on the project's GitHub repository.

---

# מדיניות פרטיות (בקצרה)

הנתונים שלך נשארים בדפדפן שלך. פרטי ההתחברות נשמרים מקומית ונשלחים רק לאתרי הטכניון לצורך התחברות. אין שרתים, אין
מעקב ואין אנליטיקה. רשימת ההקלטות הציבורית מתעדכנת ברקע בערך פעם ב־30 יום משרת של פרויקט Technion++ המקורי, בלי מידע אישי. כפתור ה־AI שולח את תוכן הדף רק כשלוחצים עליו, ורק לשירות שבחרת, ומספרי זהות מוסתרים כברירת
מחדל. החיבור ל-Outlook (לשמירת טיוטות) הוא לא חובה ופועל רק אחרי הסכמה: הוא קורא רק מייל שבחרת, שומר טיוטות בלבד ולעולם לא שולח מייל. הסרת התוסף מוחקת את כל המידע שלו.
