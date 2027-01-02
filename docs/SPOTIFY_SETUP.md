# Spotify control setup (optional)

The study page can control Spotify (play / pause / skip / volume, now-playing) **when a Spotify Client ID is
configured**. Until then, the "🎧 מוזיקה (Spotify)" card just shows the **open web player** buttons (Spotify / Apple
Music), which need no login and work for everyone.

Transport control requires a **Spotify Premium** account — the Spotify Web API refuses play/pause/skip on free
accounts (the extension detects this and falls back to opening the web player).

## ⚠️ Why the published extension ships with this OFF (read first)

As of the Spotify developer-platform rules in effect since **Feb 2026**, a Client ID created today is **not viable
for a publicly distributed extension**, for three reasons:

- **The developer who creates the app must have Spotify Premium.** New apps can no longer be created on a free
  account.
- **Development Mode caps the app at 5 authorized users**, each added **by hand** (name + email) in the dashboard.
  Anyone not on that list gets `403` on every call. This is fine for yourself or a handful of testers, useless for
  the whole student body.
- **Lifting that cap needs Extended Quota Mode**, which Spotify grants only to apps with roughly **250k monthly
  active users** — unreachable for this project, and it also requires a formal review and a registered business.

So a single shared Client ID baked into the published build would work for at most 5 people and then fail silently
for everyone else. That is worse than no button. `config/spotify.json` is therefore shipped **empty**, and the card
shows the login-free **open-web-player** buttons, which work for every user, Premium or not.

**When it does make sense to set a Client ID:** a personal/unpacked build for yourself (and up to 4 other people you
add by hand), where you have Premium. The steps below are for exactly that case.

## To enable it (self-use / small group, one-time)

1. Create an app at <https://developer.spotify.com/dashboard> (free).
2. Under the app's **Redirect URIs**, add the extension's redirect URI:
   `https://<EXTENSION_ID>.chromiumapp.org/`
   (the extension ID is `jakdnmmolloedaohcaojkdlejemoldkj` for the published item; for an unpacked dev build it is
   shown on `chrome://extensions`).
3. Copy the app's **Client ID** (32 hex chars). It is **public** — PKCE uses no client secret, so **never** put a
   secret in this repo.
4. Put it in `config/spotify.json` → `"clientId"`, or set `TFDL_SPOTIFY_CLIENT_ID` for a dev/CI build.
5. Rebuild. The Connect button appears, and the build then requests the optional `identity` permission and the
   `api.spotify.com` / `accounts.spotify.com` host permissions (dropped automatically when no Client ID is set).

Each user connects their own Spotify account; tokens are stored only in their browser (`chrome.storage.local`) and
are never sent anywhere but Spotify. Scopes are read/modify playback state only — no library, playlist, or profile
access.
