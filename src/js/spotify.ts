// Spotify control at runtime (used by the study page). OAuth PKCE — no client secret — with the user's own account;
// tokens live only in chrome.storage.local and are refreshed as needed. Transport control needs Spotify Premium; the
// caller falls back to opening the web player when isPremiumError fires. The "identity" permission and the Spotify
// hosts are optional and requested only when the user presses Connect. Nothing is sent anywhere but Spotify.
import {randomString, pkceChallenge} from "./outlook_graph.js";
import {
	type NowPlaying,
	type SpotifyTokens,
	SPOTIFY_HOSTS,
	authorizeUrl,
	clampVolume,
	expiryFrom,
	isExpired,
	isNoActiveDevice,
	isPremiumError,
	parseCallback,
	summarizeTrack,
} from "./spotify_core.js";

const TOKEN_URL = "https://accounts.spotify.com/api/token";
const API = "https://api.spotify.com/v1";
const STORE = "spotify_tokens";

export const clientId = (): string => __SPOTIFY__.clientId;
export const isConfigured = (): boolean => !!clientId();
const redirectUri = () => chrome.identity.getRedirectURL();

export type SpotifyResult = {ok: boolean; reason?: "premium" | "no_device" | "auth" | "error"; msg?: string};

async function loadTokens(): Promise<SpotifyTokens | null> {
	const t = (await chrome.storage.local.get({[STORE]: null}))[STORE] as SpotifyTokens | null;
	return t && typeof t.access === "string" ? t : null;
}
const saveTokens = (t: SpotifyTokens | null) =>
	t ? chrome.storage.local.set({[STORE]: t}) : chrome.storage.local.remove(STORE);

export const isConnected = async (): Promise<boolean> => (await loadTokens()) !== null;

/** Request the optional identity permission + Spotify hosts (only needed for control). */
async function ensurePermissions(): Promise<boolean> {
	try {
		return await chrome.permissions.request({permissions: ["identity"], origins: SPOTIFY_HOSTS});
	} catch {
		return false;
	}
}

async function exchange(params: Record<string, string>): Promise<SpotifyTokens | null> {
	const body = new URLSearchParams({client_id: clientId(), ...params});
	const r = await fetch(TOKEN_URL, {
		method: "POST",
		headers: {"Content-Type": "application/x-www-form-urlencoded"},
		body,
	}).catch(() => null);
	const j = (await r?.json().catch(() => ({}))) as Record<string, unknown>;
	if (!r?.ok || typeof j.access_token !== "string") return null;
	const prev = await loadTokens();
	return {
		access: j.access_token,
		// A refresh response may omit refresh_token; keep the previous one then.
		refresh: typeof j.refresh_token === "string" ? j.refresh_token : (prev?.refresh ?? ""),
		expiresAt: expiryFrom(Number(j.expires_in ?? 3600), Date.now()),
	};
}

/** Interactive connect: permissions → PKCE auth → token. Returns true on success. */
export async function connect(): Promise<SpotifyResult> {
	if (!isConfigured()) return {ok: false, reason: "error", msg: "not_configured"};
	if (!(await ensurePermissions())) return {ok: false, reason: "auth", msg: "permissions_declined"};
	const verifier = randomString(48);
	const state = randomString(16);
	const url = authorizeUrl(clientId(), redirectUri(), await pkceChallenge(verifier), state);
	let redirected: string | undefined;
	try {
		redirected = await chrome.identity.launchWebAuthFlow({url, interactive: true});
	} catch {
		return {ok: false, reason: "auth", msg: "cancelled"};
	}
	if (!redirected) return {ok: false, reason: "auth", msg: "cancelled"};
	const cb = parseCallback(redirected);
	if (cb.error || !cb.code || cb.state !== state) return {ok: false, reason: "auth", msg: cb.error ?? "bad_callback"};
	const tokens = await exchange({
		grant_type: "authorization_code",
		code: cb.code,
		redirect_uri: redirectUri(),
		code_verifier: verifier,
	});
	if (!tokens) return {ok: false, reason: "auth", msg: "token_exchange_failed"};
	await saveTokens(tokens);
	return {ok: true};
}

export async function disconnect(): Promise<void> {
	await saveTokens(null);
}

/** A valid access token, refreshing if needed; null when not connected or refresh failed. */
async function accessToken(): Promise<string | null> {
	const t = await loadTokens();
	if (!t) return null;
	if (!isExpired(t.expiresAt, Date.now())) return t.access;
	if (!t.refresh) return null;
	const refreshed = await exchange({grant_type: "refresh_token", refresh_token: t.refresh});
	if (!refreshed) {
		await saveTokens(null);
		return null;
	}
	await saveTokens(refreshed);
	return refreshed.access;
}

async function api(path: string, init?: RequestInit): Promise<{status: number; body: string; json: unknown}> {
	const token = await accessToken();
	if (!token) return {status: 401, body: "", json: null};
	const r = await fetch(`${API}${path}`, {
		...init,
		headers: {...(init?.headers ?? {}), Authorization: `Bearer ${token}`},
	}).catch(() => null);
	if (!r) return {status: 0, body: "", json: null};
	const body = await r.text().catch(() => "");
	let json: unknown = null;
	try {
		json = body ? JSON.parse(body) : null;
	} catch {
		/* non-JSON (e.g. 204) */
	}
	return {status: r.status, body, json};
}

const classify = (status: number, body: string): SpotifyResult =>
	isPremiumError(status, body)
		? {ok: false, reason: "premium"}
		: isNoActiveDevice(status, body)
			? {ok: false, reason: "no_device"}
			: status === 401
				? {ok: false, reason: "auth"}
				: {ok: false, reason: "error", msg: String(status)};

export async function nowPlaying(): Promise<{connected: boolean; track: NowPlaying | null; result: SpotifyResult}> {
	if (!(await isConnected())) return {connected: false, track: null, result: {ok: false, reason: "auth"}};
	const r = await api("/me/player");
	if (r.status === 204 || r.status === 200)
		return {connected: true, track: summarizeTrack(r.json), result: {ok: true}};
	return {connected: true, track: null, result: classify(r.status, r.body)};
}

const cmd = async (path: string, method: "PUT" | "POST"): Promise<SpotifyResult> => {
	const r = await api(path, {method});
	return r.status >= 200 && r.status < 300 ? {ok: true} : classify(r.status, r.body);
};

export const play = () => cmd("/me/player/play", "PUT");
export const pause = () => cmd("/me/player/pause", "PUT");
export const next = () => cmd("/me/player/next", "POST");
export const previous = () => cmd("/me/player/previous", "POST");
export const setVolume = (v: number) => cmd(`/me/player/volume?volume_percent=${clampVolume(v)}`, "PUT");
