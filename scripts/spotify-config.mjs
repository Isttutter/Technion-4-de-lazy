// Resolves the Spotify control build configuration, shared by vite.config.ts and scripts/package-chrome.mjs.
// Source: config/spotify.json, overridden by TFDL_SPOTIFY_CLIENT_ID (forks, development, CI).
// The Spotify Client ID is public (PKCE uses no secret); there is never a secret here.
import fs from "node:fs";
import path from "node:path";

// Spotify client IDs are 32 lowercase hex characters.
const SPOTIFY_ID = /^[0-9a-f]{32}$/i;

/** @returns {{clientId: string}} */
export function spotifyConfig(root) {
	const file = path.join(root, "config", "spotify.json");
	const json = fs.existsSync(file) ? JSON.parse(fs.readFileSync(file, "utf8")) : {};
	const clientId = String(process.env.TFDL_SPOTIFY_CLIENT_ID ?? json.clientId ?? "").trim();
	if (clientId && !SPOTIFY_ID.test(clientId))
		throw new Error("Spotify config: clientId must be the 32-hex-char Spotify Client ID, or empty");
	return {clientId};
}
