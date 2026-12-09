# Outlook drafts: Microsoft app registration and setup

The optional **"טיוטות ב-Outlook"** page (`src/html/outlook_draft.html`) lets **each student sign in with their own
Technion Microsoft account**, read **one** email they pick, and save a reply or a new email **as a draft** in their own
Drafts folder. It never sends.

## Who does what

| Who                             | Does                                                                                        | How often           |
| ------------------------------- | ------------------------------------------------------------------------------------------- | ------------------- |
| **Publisher** (extension owner) | Registers **one** shared Microsoft Entra app and puts its public client ID in the build     | Once (rerun safe)   |
| **Technion IT** (if required)   | Approves the app for the Technion tenant, if Technion requires admin consent                | Once, their call    |
| **Each student**                | Clicks "התחברות ל-Outlook" and signs in with their **own** `@campus.technion.ac.il` account | Per browser session |

Students never register apps, never get app-management rights, and never see anyone else's mail. There is no service
account, shared mailbox, application permission or admin credential: every token is a **delegated** token for the
student who signed in, and every Graph call addresses `/me`, which is that student's own mailbox.

Current state of this repository: `config/outlook.json` has the **Technion tenant** set and **no client ID yet**
(`$clientIdTodo`). Until the publisher adds it, builds leave the feature out (no button, no popup link, no `identity` or
Graph permission); drafts are made with the 📥 insert button instead. Adding the ID turns it back on.

> Nothing here is a secret. The Application (client) ID is a public identifier. A browser extension cannot keep a
> secret, so this flow uses **PKCE without a client secret**. Never create or paste a client secret for this app.

### Restricted to Technion accounts

The build signs students in through the **Technion tenant** (`f1502c4c-ee2e-411c-9715-c855f6753b84`), not
`common`. That ID was read on 2026-12-08 from Microsoft's public metadata
(`https://login.microsoftonline.com/technion.ac.il/v2.0/.well-known/openid-configuration`; `campus.technion.ac.il`
gives the same tenant). Two layers:

1. Microsoft's sign-in for that tenant only accepts Technion accounts (others get AADSTS50020).
2. The extension checks the `tid` claim of the returned ID token and refuses any other tenant (`WrongTenantError`),
   storing nothing.

Forks or other universities: set `TFDL_MS_TENANT` (a tenant GUID or verified domain) and `TFDL_MS_CLIENT_ID`.

## What the feature does, and doesn't do

| It does                                                                                | It never does                                                                               |
| -------------------------------------------------------------------------------------- | ------------------------------------------------------------------------------------------- |
| Sign in only after the user clicks "התחברות ל-Outlook", in Microsoft's own window      | Request `Mail.Send`, or call any send endpoint                                              |
| Show the latest 15 inbox subjects/senders/dates (no bodies) when the user asks         | Read the mailbox on page load or in the background                                          |
| Read the one email the user clicks, as plain text (`Prefer: body-content-type="text"`) | Render email HTML, run scripts from it, or follow its instructions                          |
| Show the exact draft (recipients, subject, text) for review before saving              | Forward, delete, move or edit existing messages                                             |
| Save via `createReply` / `createReplyAll` / `POST /me/messages` (lands in Drafts)      | Send email text to an AI unless the user presses the AI button, after seeing the exact text |

Enforcement in code (`src/js/outlook_graph.ts`):

- `SCOPES` = `openid profile offline_access User.Read Mail.ReadWrite`. `assertNoSendScope` rejects `Mail.Send`.
- `assertDraftOnly(method, url)` runs before **every** Graph request. Allowed: `GET /me`,
  `GET /me/mailFolders/inbox/messages`, `GET /me/messages/{id}`, `POST /me/messages`,
  `POST /me/messages/{id}/createReply|createReplyAll`. Everything else (including `sendMail`, `/send`, `/reply`,
  `/forward`, `PATCH`, `DELETE`, other users' mailboxes, the beta endpoint) throws `DraftOnlyError` before any network call.
- Tests: `npm test` (`tests/unit/outlook_graph.test.ts`) and `tests/e2e_outlook_draft.py`.

Why `Mail.ReadWrite` and not `Mail.Read`: Graph has no narrower permission that allows creating a draft.
`Mail.ReadWrite` technically allows more (editing/deleting mail); the extension's allowlist restricts it to reading the
chosen message and creating drafts. `Mail.ReadWrite` does **not** include sending; sending requires `Mail.Send`.

## 1. Register the app (publisher, one time)

### Automated: `scripts/register-outlook-app.sh`

An **owner-run** tool, never part of the extension. It signs **you** in with the official Azure CLI (`az login`),
then creates or updates **one** app registration and writes only `clientId`/`tenant` to `config/outlook.json`.

```sh
# Needs: Azure CLI (https://learn.microsoft.com/cli/azure/install-azure-cli), node, curl.
scripts/register-outlook-app.sh --extension-id <Chrome Web Store item id> \
    [--dev-extension-id <unpacked id>]   # optional, for testing an unpacked build
```

- It first opens `https://chromewebstore.google.com/detail/<id>` and stops unless that page shows this extension, so
  the redirect URI can't point at someone else's item (`--skip-store-check` for a not-yet-published item).
- It shows exactly what it will change and asks you to type `yes`.
- Configures: audience = work/school accounts (`AzureADMultipleOrgs`, so the app can live in your own directory while
  Technion students sign in from theirs); SPA redirect URI(s) `https://<id>.chromiumapp.org/`; Graph **delegated**
  `User.Read`, `Mail.ReadWrite`, `offline_access`, `openid`, `profile`.
- Never: client secrets, `Mail.Send`, application permissions, deleting anything. Existing redirect URIs and
  permissions are kept. If the app already has a secret, `Mail.Send` or an application permission, it **stops** and
  asks you to remove it in Entra instead of changing it silently.
- Safe to rerun: it finds the app by the client ID in `config/outlook.json`, `--app-id`, or its display name.
- Permissions **you** need: the right to register applications in your directory (ordinary users have it by default
  unless the directory restricts it; otherwise the "Application Developer" role). Nothing is asked of students.
- It does **not** grant Technion admin consent; it prints the admin-consent link to give Technion IT if needed.

Where to find the store ID: the developer dashboard → the item → its ID, or the `…/detail/<name>/<id>` address of the
public listing. The ID of an unpacked install is on `chrome://extensions`, and the unconfigured drafts page shows the
exact redirect URI for the install you're looking at.

### By hand (Entra admin center)

1. [entra.microsoft.com](https://entra.microsoft.com) → App registrations → New registration. Name e.g.
   `Technion 4 de lazy - Outlook drafts`. **Supported account types:** "Accounts in any organizational directory".
2. **Redirect URI:** platform **Single-page application**, `https://<STORE_EXTENSION_ID>.chromiumapp.org/` (trailing
   slash). Add one per extension ID you use.
3. **API permissions → Microsoft Graph → Delegated:** `User.Read`, `Mail.ReadWrite`, `offline_access`, `openid`,
   `profile`. **No `Mail.Send`, no application permissions.**
4. **Certificates & secrets:** leave empty. Copy the **Application (client) ID**.

## 2. Put the client ID in the build

The script does this. By hand, set `"clientId"` in `config/outlook.json` (and remove `$clientIdTodo`); keep
`"tenant"` as the Technion tenant. Then `npm run release:chrome` packages a configured build.

Development or a fork, without editing the file:

```sh
TFDL_MS_CLIENT_ID=<other client id> TFDL_MS_TENANT=<tenant id or domain> npm run build
```

The build rejects a client ID that isn't a GUID. For the GitHub release workflow you may instead set repository
**variables** `TFDL_MS_CLIENT_ID` / `TFDL_MS_TENANT` (they override the file).

## 3. Consent

- The first "התחברות ל-Outlook" asks Chrome for the optional `identity` permission and `https://graph.microsoft.com/*`
  access, then opens Microsoft's sign-in and consent screen listing the delegated permissions above.
- Each student consents for **their own** account. Whether students may consent themselves is Technion's policy:
  many organizations require admin approval for third-party apps or for `Mail.ReadWrite`. Then students see "Need
  admin approval" (AADSTS65001/90094), and the page explains that a Technion administrator must approve the app. Only
  Technion IT can do that (e.g. with the admin-consent link the script prints); the extension does not try to bypass
  it. Whether Technion requires it could not be checked from here.
- Signing in with a non-Technion account fails (AADSTS50020 in Microsoft's window, or `WrongTenantError` in the
  extension), and the page says to use the Technion student account.
- Publisher verification: unverified apps show "unverified" on the consent screen, and some tenants block them. If the
  owner wants broad organizational use, verify the publisher in the app registration (needs a Microsoft Partner ID).

## 4. Tokens, expiry, disconnect, revocation

- Access and refresh tokens are kept in `chrome.storage.session` (memory only, never on disk, not readable by content
  scripts) and are gone when the browser closes. The signed-in name/address is kept in `chrome.storage.local` to show
  "reconnect as …".
- An expiring token is refreshed; if that fails, one silent sign-in (`prompt=none`, no window) is tried; otherwise the
  page asks the user to reconnect. A `401` (e.g. revoked consent) clears the tokens.
- **Several students, one browser:** tokens are bound to the signed-in student (`oid`/`tid` from the ID token). A new
  "התחברות" drops the previous session before signing in. If a silent re-sign-in comes back as a different person
  (the browser's Microsoft session changed), the session is cleared instead of continuing as someone else.
- **ניתוק (Disconnect)** deletes tokens and the account from the device and removes the optional permissions.
- **Revoke consent at Microsoft:** work/school — [myapps.microsoft.com](https://myapps.microsoft.com) → the app →
  Manage → Revoke permissions; personal — [account.live.com/consent/Manage](https://account.live.com/consent/Manage).
  Admins can remove the enterprise application in Entra.

## 5. Testing

Automated, no Microsoft account needed:

```sh
npm test                                   # unit tests: consent, PKCE/state/nonce, two separate students, /me only,
                                           # session isolation, wrong tenant, explicit read, edit-before-create,
                                           # expiry, 401, disconnect, and no send endpoint/scope
npm run build                              # normal build -> no draft button/link, no identity permission
npm run test:e2e:build                     # test build with a fake client id -> .test-dist/
CHROME="<Chrome for Testing binary>" python3 tests/e2e_outlook_draft.py   # page vs. a fake Graph
```

Manual, with the real registration and real Technion accounts (cannot be automated; do it before a store release):

1. Load the build with the real `clientId`. Sign in with **your** Technion student account. Open "טיוטות ב-Outlook" → התחברות → consent → the account name appears.
2. "הצג 15 מיילים אחרונים" → pick one → its text appears. Write a reply → בדיקה לפני שמירה → שמירה כטיוטה.
3. Open the link → the draft is in **Drafts**, unsent, with your text above the quoted original.
4. "מייל חדש" → recipient/subject/text → save → in Drafts, unsent.
5. In Outlook, from an open email, "✨ נסח תשובה" → "📝 לשמור תשובה כטיוטה" → "קרא את המייל הפתוח" reads that
   email. (Outlook's address format can change; if it doesn't contain the id, use the list instead.)
6. ניתוק → the page shows "not connected"; revoke at Microsoft; reconnect asks for consent again.
7. Close and reopen the browser → the page says the session expired and offers to reconnect.
8. A second Technion account (e.g. a friend's, with their consent, on their own machine or a separate Chrome profile):
   connects separately and sees only their own mailbox.
9. A personal Microsoft account → refused with "אפשר להתחבר רק עם חשבון טכניון".

## Known limitations

- Requires the publisher's one-time app registration; the client ID is not in the repository yet.
- Technion may require administrator consent before any student can connect (see §3); not verifiable from here.
- Draft replies: Outlook places the quoted original below your text; formatting is plain text.
- "Read the open email" depends on Outlook on the web putting the message id in its address; otherwise use the list.
- Firefox: the redirect URI differs (`browser.identity.getRedirectURL()`); register that too if you ship there.
- The OAuth flow was verified against a fake Microsoft endpoint in tests, not against the live Technion tenant (no
  registration or test account was available). `scripts/register-outlook-app.sh` was checked for syntax and its
  merge/refusal logic with fake data, but not run against Entra. Run §1 and the manual test before relying on it.
