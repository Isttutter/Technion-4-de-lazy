# Spotify control setup (optional)

The study page can control Spotify (play / pause / skip / volume, now-playing) **when a Spotify Client ID is
configured**. Until then, the "🎧 מוזיקה (Spotify)" card just shows the **open web player** buttons (Spotify / Apple
Music), which need no login and work for everyone.

Transport control requires a **Spotify Premium** account — the Spotify Web API refuses play/pause/skip on free
accounts (the extension detects this and falls back to opening the web player).

## To enable it (publisher, one-time)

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
