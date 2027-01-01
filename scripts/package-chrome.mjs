#!/usr/bin/env node
// Packs dist/ into the Chrome Web Store upload: release/technion-4-de-lazy-chrome-<version>.zip (+ .sha256).
// Run after a production build (`npm run release:chrome` does both). It never uploads anything.
//
// Checks, failing the build on any problem:
//  - manifest.json is at the top level, MV3, and its version matches package.json and the newest CHANGELOG entry;
//  - every file the manifest references exists (icons, pages, content scripts, web-accessible resources);
//  - no source maps, dot-files, test builds or secret-looking strings are included;
//  - Firefox-only manifest keys are removed from the Chrome copy (Chrome warns about them).
// The zip is reproducible: files are sorted and every entry gets the same timestamp (SOURCE_DATE_EPOCH or a fixed one).
import fs from "node:fs";
import path from "node:path";
import crypto from "node:crypto";
import {ZipArchive} from "archiver";
import {outlookConfig} from "./outlook-config.mjs";
import {spotifyConfig} from "./spotify-config.mjs";

const root = path.resolve(import.meta.dirname, "..");
const dist = path.join(root, process.env.TFDL_OUT_DIR || "dist");
const outDir = path.join(root, "release");
const problems = [];
const fail = (m) => problems.push(m);

if (!fs.existsSync(path.join(dist, "manifest.json"))) {
	console.error(
		`✗ ${path.relative(root, dist)}/manifest.json not found. Run a production build first (npx vite build).`
	);
	process.exit(1);
}
const manifest = JSON.parse(fs.readFileSync(path.join(dist, "manifest.json"), "utf8"));
const pkg = JSON.parse(fs.readFileSync(path.join(root, "package.json"), "utf8"));
const changelogTop = /^## (\d+\.\d+\.\d+)/m.exec(fs.readFileSync(path.join(root, "CHANGELOG.md"), "utf8"))?.[1];

// Optional integrations gate optional permissions: Outlook drafts need a Microsoft app (config/outlook.json clientId)
// and Spotify control needs a Spotify app (config/spotify.json clientId). Whichever is unconfigured has its optional
// access dropped from the build, so the store never asks for permissions it can't use. `identity` is shared by both.
const outlook = outlookConfig(root);
const spotify = spotifyConfig(root);
const optHosts = manifest.optional_host_permissions ?? [];
const leftovers = [];
if (!outlook.clientId) leftovers.push(...optHosts.filter((h) => h.startsWith("https://graph.microsoft.com/")));
if (!spotify.clientId)
	leftovers.push(
		...optHosts.filter(
			(h) => h.startsWith("https://api.spotify.com/") || h.startsWith("https://accounts.spotify.com/")
		)
	);
if (!outlook.clientId && !spotify.clientId)
	leftovers.push(...(manifest.optional_permissions ?? []).filter((p) => p === "identity"));
if (leftovers.length)
	fail(`an unconfigured integration left these optional permissions in the manifest: ${leftovers.join(", ")}`);
if (!outlook.clientId)
	console.log("ℹ Outlook drafts through the account: off (no clientId); the 📥 insert button works without it.");
if (!spotify.clientId)
	console.log(
		"ℹ Spotify control: off (no clientId in config/spotify.json); the open-web-player buttons work without it."
	);
const builtPage = path.join(dist, "js", "outlook_draft.js");
if (outlook.clientId && fs.existsSync(builtPage) && !fs.readFileSync(builtPage, "utf8").includes(outlook.clientId))
	fail("dist/ was built with a different Outlook client id than config/outlook.json; rebuild");
if (manifest.manifest_version !== 3) fail("manifest_version is not 3");
if (manifest.version !== pkg.version) fail(`manifest version ${manifest.version} ≠ package.json ${pkg.version}`);
if (changelogTop !== pkg.version) fail(`newest CHANGELOG entry ${changelogTop} ≠ package.json ${pkg.version}`);
if ((manifest.permissions ?? []).some((p) => /mail/i.test(p))) fail("unexpected mail permission in manifest");

// Files referenced by the manifest must exist.
const refs = new Set();
const addIcons = (o) => Object.values(o ?? {}).forEach((v) => refs.add(v));
addIcons(manifest.icons);
addIcons(manifest.action?.default_icon);
if (manifest.action?.default_popup) refs.add(manifest.action.default_popup);
if (manifest.options_ui?.page) refs.add(manifest.options_ui.page);
if (manifest.background?.service_worker) refs.add(manifest.background.service_worker);
for (const cs of manifest.content_scripts ?? []) [...(cs.js ?? []), ...(cs.css ?? [])].forEach((f) => refs.add(f));
for (const f of refs) if (!fs.existsSync(path.join(dist, f))) fail(`manifest references a missing file: ${f}`);
for (const war of manifest.web_accessible_resources ?? [])
	for (const r of war.resources ?? []) {
		const base = r.replace(/\/?\*$/, "");
		if (!fs.existsSync(path.join(dist, base))) fail(`web_accessible_resources entry has no files: ${r}`);
	}

// Collect files.
const files = [];
(function walk(dir) {
	for (const e of fs.readdirSync(dir, {withFileTypes: true})) {
		const p = path.join(dir, e.name);
		if (e.isDirectory()) walk(p);
		else files.push(path.relative(dist, p).split(path.sep).join("/"));
	}
})(dist);
files.sort();

const SECRET = [
	/client_secret["']?\s*[:=]\s*["'][^"']{8,}/i,
	/-----BEGIN [A-Z ]*PRIVATE KEY-----/,
	/\bghp_[A-Za-z0-9]{36}\b/,
	/\bAKIA[0-9A-Z]{16}\b/,
	/\bsk-ant-[A-Za-z0-9_-]{20,}/,
	/\bxox[abps]-[A-Za-z0-9-]{10,}/,
	/\beyJ[A-Za-z0-9_-]{20,}\.eyJ[A-Za-z0-9_-]{20,}\.[A-Za-z0-9_-]{10,}/, // a JWT (access / id token)
];
for (const f of files) {
	if (f.endsWith(".map")) fail(`source map in the package: ${f}`);
	if (f.split("/").some((part) => part.startsWith("."))) fail(`dot-file in the package: ${f}`);
	if (/\.(ts|tsx|py|mjs\.map)$/.test(f) && !f.startsWith("lib/")) fail(`source/test file in the package: ${f}`);
	if (/\.(js|mjs|html|css|json|md|txt)$/.test(f)) {
		const text = fs.readFileSync(path.join(dist, f), "utf8");
		for (const re of SECRET) if (re.test(text)) fail(`secret-looking string (${re.source.slice(0, 24)}…) in ${f}`);
	}
}

if (problems.length) {
	console.error(`✗ Chrome package not created:\n - ${problems.join("\n - ")}`);
	process.exit(1);
}

// Chrome copy of the manifest: drop the Firefox-only keys.
const chromeManifest = structuredClone(manifest);
delete chromeManifest.browser_specific_settings;
if (chromeManifest.background) delete chromeManifest.background.scripts;

fs.mkdirSync(outDir, {recursive: true});
const name = `technion-4-de-lazy-chrome-${pkg.version}.zip`;
const zipPath = path.join(outDir, name);
fs.rmSync(zipPath, {force: true});
const date = new Date(Number(process.env.SOURCE_DATE_EPOCH ?? 1767225600) * 1000); // default 2026-01-01T00:00:00Z

await new Promise((resolve, reject) => {
	const out = fs.createWriteStream(zipPath);
	const zip = new ZipArchive({zlib: {level: 9}});
	out.on("close", resolve);
	zip.on("error", reject);
	zip.pipe(out);
	for (const f of files) {
		const data =
			f === "manifest.json"
				? Buffer.from(`${JSON.stringify(chromeManifest, null, "\t")}\n`)
				: fs.readFileSync(path.join(dist, f));
		zip.append(data, {name: f, date, mode: 0o644});
	}
	zip.finalize();
});

const sha = crypto.createHash("sha256").update(fs.readFileSync(zipPath)).digest("hex");
fs.writeFileSync(`${zipPath}.sha256`, `${sha}  ${name}\n`);
const kb = Math.round(fs.statSync(zipPath).size / 1024);
console.log(`✓ ${path.relative(root, zipPath)} (${files.length} files, ${kb} KB)\n  sha256 ${sha}`);
console.log("  Upload this file in the Chrome Web Store developer dashboard (see docs/CHROME_WEB_STORE_RELEASE.md).");
