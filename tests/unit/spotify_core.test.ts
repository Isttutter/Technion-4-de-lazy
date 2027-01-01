// Spotify pure helpers: token expiry, now-playing summary, error classification, PKCE URL, callback parsing.
import {test} from "node:test";
import assert from "node:assert/strict";
import {
	authorizeUrl,
	clampVolume,
	expiryFrom,
	isExpired,
	isNoActiveDevice,
	isPremiumError,
	parseCallback,
	summarizeTrack,
	SPOTIFY_SCOPES,
} from "../../src/js/spotify_core.ts";

test("isExpired: true at/after expiry minus skew", () => {
	const now = 1_000_000;
	assert.equal(isExpired(now + 60_000, now), false);
	assert.equal(isExpired(now + 10_000, now), true); // within 30s skew
	assert.equal(isExpired(now - 1, now), true);
});

test("expiryFrom: now + seconds*1000, never before now", () => {
	assert.equal(expiryFrom(3600, 1000), 1000 + 3_600_000);
	assert.equal(expiryFrom(-5, 1000), 1000);
});

test("summarizeTrack: null when nothing active; fields when playing", () => {
	assert.equal(summarizeTrack(null), null);
	assert.equal(summarizeTrack({is_playing: true, item: null}), null);
	const t = summarizeTrack({
		is_playing: true,
		item: {name: "Clair de Lune", artists: [{name: "Debussy"}, {name: "Pianist"}]},
		device: {name: "Laptop", volume_percent: 40},
	});
	assert.deepEqual(t, {
		title: "Clair de Lune",
		artist: "Debussy, Pianist",
		isPlaying: true,
		device: "Laptop",
		volume: 40,
	});
});

test("isPremiumError: 403, or a body mentioning premium required/restricted", () => {
	assert.equal(isPremiumError(403, ""), true);
	assert.equal(isPremiumError(200, "Player command failed: Premium required"), true);
	assert.equal(isPremiumError(404, "no active device"), false);
});

test("isNoActiveDevice: 404 with that message", () => {
	assert.equal(isNoActiveDevice(404, "Player command failed: No active device found"), true);
	assert.equal(isNoActiveDevice(403, "No active device"), false);
});

test("clampVolume: 0..100 integer, junk -> 50", () => {
	assert.equal(clampVolume(40), 40);
	assert.equal(clampVolume(-5), 0);
	assert.equal(clampVolume(150), 100);
	assert.equal(clampVolume("x"), 50);
});

test("authorizeUrl: PKCE S256 params and scopes", () => {
	const u = new URL(authorizeUrl("cid123", "https://abc.chromiumapp.org/", "CHAL", "STATE"));
	assert.equal(u.origin + u.pathname, "https://accounts.spotify.com/authorize");
	assert.equal(u.searchParams.get("client_id"), "cid123");
	assert.equal(u.searchParams.get("response_type"), "code");
	assert.equal(u.searchParams.get("code_challenge_method"), "S256");
	assert.equal(u.searchParams.get("code_challenge"), "CHAL");
	assert.equal(u.searchParams.get("state"), "STATE");
	assert.equal(u.searchParams.get("scope"), SPOTIFY_SCOPES.join(" "));
});

test("parseCallback: extracts code+state, or error", () => {
	assert.deepEqual(parseCallback("https://x.chromiumapp.org/?code=AC&state=ST"), {code: "AC", state: "ST"});
	assert.equal(parseCallback("https://x.chromiumapp.org/?error=access_denied").error, "access_denied");
	assert.equal(parseCallback("not a url").error, "bad_redirect");
});
