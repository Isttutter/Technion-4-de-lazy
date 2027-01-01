// Pure Spotify helpers (no chrome.*, no fetch) so they unit-test on their own. The OAuth flow, crypto and network
// calls live in spotify.ts. Spotify uses OAuth PKCE (no client secret), and playback transport control requires a
// Spotify Premium account — the Web API returns 403 for free accounts, which isPremiumError() detects so the UI can
// fall back to just opening the web player.

export const SPOTIFY_SCOPES = ["user-read-playback-state", "user-modify-playback-state", "user-read-currently-playing"];
export const SPOTIFY_HOSTS = ["https://api.spotify.com/*", "https://accounts.spotify.com/*"];

export interface SpotifyTokens {
	access: string;
	refresh: string;
	expiresAt: number; // epoch ms
}

/** A token counts as expired a little early, so a call never fires with a token about to lapse. */
export const isExpired = (expiresAt: number, now: number, skewMs = 30_000): boolean => now >= expiresAt - skewMs;

/** expiresAt from a token response's expires_in (seconds). */
export const expiryFrom = (expiresInSec: number, now: number): number => now + Math.max(0, expiresInSec) * 1000;

export interface NowPlaying {
	title: string;
	artist: string;
	isPlaying: boolean;
	device: string;
	volume: number | null; // 0..100, null when unknown
}

/** Summarize GET /me/player. Returns null when nothing is active (204 / empty / no item). */
export function summarizeTrack(player: unknown): NowPlaying | null {
	if (!player || typeof player !== "object") return null;
	const p = player as {
		is_playing?: boolean;
		item?: {name?: string; artists?: {name?: string}[]} | null;
		device?: {name?: string; volume_percent?: number} | null;
	};
	if (!p.item || !p.item.name) return null;
	return {
		title: p.item.name,
		artist: (p.item.artists ?? [])
			.map((a) => a?.name)
			.filter(Boolean)
			.join(", "),
		isPlaying: p.is_playing === true,
		device: p.device?.name ?? "",
		volume: typeof p.device?.volume_percent === "number" ? p.device.volume_percent : null,
	};
}

/** A 403 (or a body mentioning Premium) means transport control needs a Premium account. */
export function isPremiumError(status: number, body: string): boolean {
	if (status === 403) return true;
	return /premium/i.test(body) && /required|restricted/i.test(body);
}

/** No active device to control (the user must open Spotify somewhere first). */
export const isNoActiveDevice = (status: number, body: string): boolean =>
	status === 404 && /no active device/i.test(body);

/** Volume clamped to the 0..100 integer Spotify expects. */
export const clampVolume = (v: unknown): number => {
	const n = Math.round(Number(v));
	return Number.isFinite(n) ? Math.min(100, Math.max(0, n)) : 50;
};

/** The authorize URL for the PKCE flow. */
export function authorizeUrl(clientId: string, redirectUri: string, challenge: string, state: string): string {
	const q = new URLSearchParams({
		client_id: clientId,
		response_type: "code",
		redirect_uri: redirectUri,
		code_challenge_method: "S256",
		code_challenge: challenge,
		scope: SPOTIFY_SCOPES.join(" "),
		state,
	});
	return `https://accounts.spotify.com/authorize?${q.toString()}`;
}

/** Pull {code, state} out of the redirect URL the auth flow returns, or an {error}. */
export function parseCallback(redirectUrl: string): {code?: string; state?: string; error?: string} {
	try {
		const u = new URL(redirectUrl);
		const q = u.searchParams;
		const err = q.get("error");
		if (err) return {error: err};
		return {code: q.get("code") ?? undefined, state: q.get("state") ?? undefined};
	} catch {
		return {error: "bad_redirect"};
	}
}
