import {defineConfig} from "vite";
import {resolve, dirname, basename} from "node:path";
import {viteStaticCopy} from "vite-plugin-static-copy";
import fs from "node:fs";
import {globSync} from "glob";
import {minify as minifyHTMLSVG} from "html-minifier-next";
import {transform as minifyCSS} from "lightningcss";
import {ZipArchive} from "archiver";
import {outlookConfig} from "./scripts/outlook-config.mjs";
import {spotifyConfig} from "./scripts/spotify-config.mjs";
import {mathRules} from "./src/math/math-rules.mjs";

const brand = JSON.parse(fs.readFileSync(resolve(import.meta.dirname, "brand.json"), "utf8"));
// Outlook drafts: the publisher's one shared app registration (public client id, no secret) and the tenant students
// sign in from (Technion by default). See scripts/outlook-config.mjs and docs/OUTLOOK_SETUP.md.
const outlook = outlookConfig(resolve(import.meta.dirname));
const spotify = spotifyConfig(resolve(import.meta.dirname));
const escapeHTML = (v: string) =>
	v.replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;").replace(/"/g, "&quot;");
// Optional support link. Payments stay on the creator's external PayPal page; anything that is not an
// https://paypal.me/ URL is dropped so the build can never publish an unexpected payment destination.
const coffee: {url?: string; label?: string} = brand.coffee ?? {};
let coffeeUrl = "";
try {
	const paymentUrl = new URL(coffee.url ?? "");
	if (paymentUrl.protocol === "https:" && paymentUrl.hostname === "paypal.me") coffeeUrl = paymentUrl.href;
} catch {
	// malformed → no button
}
const social: {instagram?: string; linkedin?: string; jobs?: string} = brand.social ?? {};
const okSocial = (u: string | undefined, host: string) => {
	try {
		const x = new URL(u ?? "");
		return x.protocol === "https:" && (x.hostname === host || x.hostname === "www." + host) ? x.href : "";
	} catch {
		return "";
	}
};
// Contact invitation: for all students, kept separate from the donation prompt. Plain links, no tracking.
function socialCard(): string {
	const ig = okSocial(social.instagram, "instagram.com");
	const li = okSocial(social.linkedin, "linkedin.com");
	// "Looking for a startup job?" line. Uses social.jobs (LinkedIn) when set, so it can show without a LinkedIn button.
	const jobsUrl = okSocial(social.jobs, "linkedin.com") || li;
	if (!ig && !li && !jobsUrl) return "";
	const links = [
		ig
			? `<a href="${escapeHTML(ig)}" target="_blank" rel="noopener noreferrer" class="ig" aria-label="Instagram (נפתח בלשונית חדשה)">Instagram</a>`
			: "",
		li
			? `<a href="${escapeHTML(li)}" target="_blank" rel="noopener noreferrer" class="li" aria-label="LinkedIn (נפתח בלשונית חדשה)">LinkedIn</a>`
			: "",
	].join("");
	// Startup-jobs line: points to LinkedIn only, promises nothing.
	const jobs = jobsUrl
		? `<div class="tsk-social-jobs">💼 מחפשים משרה בסטארטאפ? <a href="${escapeHTML(jobsUrl)}" target="_blank" rel="noopener noreferrer">כתבו לי ב־LinkedIn</a>.</div>`
		: "";
	return `<div class="tsk-social"><div class="tsk-social-text">מצאת באג, חסר קורס או יש לך רעיון? אפשר לכתוב לי ב־DM 🙂</div><div class="tsk-social-btns">${links}</div>${jobs}</div>`;
}
function coffeeCard(): string {
	if (!coffeeUrl) return "";
	return `<div class="tsk-donate"><div class="tsk-donate-text"><b>☕ נהנית מהתוסף?</b><br />הוא חינמי, ותמיכה קטנה דרך PayPal עוזרת לי להמשיך לשפר אותו. לגמרי מרצונך: כל הפיצ'רים נשארים זמינים בחינם.</div><div class="tsk-donate-btns"><a href="${escapeHTML(
		coffeeUrl
	)}" target="_blank" rel="noopener noreferrer">${escapeHTML(coffee.label || "☕ תמיכה דרך PayPal")}</a></div><small class="tsk-donate-note">התשלום מתבצע באתר PayPal. פרטי תשלום לא עוברים דרך התוסף.</small></div>`;
}
function coffeeSection(): string {
	if (!coffeeUrl) return "";
	return `<div class="divider"></div><h3>☕ לתמוך בפיתוח</h3><p>אם התוסף עוזר לך, אפשר להשאיר תמיכה חד־פעמית דרך PayPal. זו בחירה חופשית, והתוסף יישאר חינמי.</p>${coffeeCard()}`;
}
// "Share with friends": WhatsApp / Telegram links with the repo (or the extension's name when no repo is set).
const shareText = `${brand.name} — תוסף חינמי לכרום שמסכם מצגות ותרגולים מהמודל, מוריד הקלטות מפנופטו ובונה אתר לימוד לכל קורס בטכניון 🎓`;
const shareUrl = brand.repo || "";
const shareWa = `https://wa.me/?text=${encodeURIComponent(`${shareText}${shareUrl ? `\n${shareUrl}` : ""}`)}`;
const shareTg = `https://t.me/share/url?url=${encodeURIComponent(shareUrl || "https://github.com")}&text=${encodeURIComponent(shareText)}`;
// Charity donation links (veteran causes). External official donation pages only, from a fixed allowlist of hosts;
// anything else is dropped so the build can never publish an unexpected payment destination. The extension never
// handles payment — it only opens the charity's own page.
const CHARITY_HOSTS = new Set([
	"secure.cardcom.solutions",
	"diamonds4life.co.il",
	"www.diamonds4life.co.il",
	"inz.org.il",
	"www.inz.org.il",
]);
const charities: {name?: string; desc?: string; url?: string}[] = Array.isArray(brand.charities) ? brand.charities : [];
const okCharities = charities.filter((c) => {
	try {
		const x = new URL(c.url ?? "");
		return x.protocol === "https:" && CHARITY_HOSTS.has(x.hostname) && !!c.name;
	} catch {
		return false;
	}
});
function charityCard(): string {
	if (!okCharities.length) return "";
	const btns = okCharities
		.map(
			(c) =>
				`<a href="${escapeHTML(c.url as string)}" target="_blank" rel="noopener noreferrer">${escapeHTML(
					c.name as string
				)}${c.desc ? ` — ${escapeHTML(c.desc)}` : ""}</a>`
		)
		.join("");
	return `<div class="tsk-charity"><div class="tsk-charity-text"><b>🎗️ לתרום לנפגעי צה״ל</b><br />קישורים לעמותות — לגמרי מרצונך, ואינו קשור לתוסף.</div><div class="tsk-charity-btns">${btns}</div><small class="tsk-charity-note">התרומה מתבצעת באתר העמותה. פרטי תשלום לא עוברים דרך התוסף.</small></div>`;
}
function applyBrand(text: string): string {
	if (text.includes("</head>") && !text.includes("tsk.css"))
		text = text.replace("</head>", '\t<link rel="stylesheet" href="../css/tsk.css" type="text/css" />\n\t</head>');
	return text
		.replace(/%BRAND_NAME%/g, escapeHTML(brand.name))
		.replace(/%BRAND_SHORT%/g, escapeHTML(brand.shortName))
		.replace(/%BRAND_AUTHOR_HE%/g, escapeHTML(brand.authorHe))
		.replace(/%BRAND_AUTHOR%/g, escapeHTML(brand.author))
		.replace(/%COFFEE_SECTION%/g, coffeeSection())
		.replace(/%COFFEE_CARD%/g, coffeeCard())
		.replace(/%CHARITY_CARD%/g, charityCard())
		.replace(/%SOCIAL_CARD%/g, socialCard())
		.replace(/%SHARE_WA%/g, escapeHTML(shareWa))
		.replace(/%SHARE_TG%/g, escapeHTML(shareTg))
		.replace(/%REPO_URL%/g, escapeHTML(shareUrl));
}
function brandManifest(text: string): string {
	const m = JSON.parse(text);
	m.name = brand.name;
	m.short_name = brand.shortName;
	m.author = brand.author;
	m.description = brand.description;
	if (brand.repo) m.homepage_url = brand.repo;
	else delete m.homepage_url;
	m.action.default_title = brand.name;
	m.browser_specific_settings.gecko.id = brand.geckoId;
	// Drop optional permissions that an un-configured integration alone would use, so the store build never asks for
	// access it can't use. identity is shared by Outlook drafts and Spotify sign-in, so it stays if EITHER is set.
	// The "📥 insert into Outlook draft" button and the "open web player" buttons need none of these.
	if (!outlook.clientId)
		m.optional_host_permissions = (m.optional_host_permissions ?? []).filter(
			(h: string) => !h.startsWith("https://graph.microsoft.com/")
		);
	if (!spotify.clientId)
		m.optional_host_permissions = (m.optional_host_permissions ?? []).filter(
			(h: string) => !h.startsWith("https://api.spotify.com/") && !h.startsWith("https://accounts.spotify.com/")
		);
	if (!outlook.clientId && !spotify.clientId)
		m.optional_permissions = (m.optional_permissions ?? []).filter((p: string) => p !== "identity");
	if (!m.optional_permissions?.length) delete m.optional_permissions;
	if (!m.optional_host_permissions?.length) delete m.optional_host_permissions;
	return JSON.stringify(m, null, "\t");
}

function cleanPlugin(outDir: string) {
	return {
		name: "clean",
		buildStart() {
			const projectRoot = resolve(import.meta.dirname);
			const fullOut = resolve(projectRoot, outDir),
				zipOut = `${fullOut}.zip`,
				sourceZipOut = resolve(projectRoot, "source.zip");
			if (fs.existsSync(fullOut)) {
				console.log(`Removing existing output directory: ${fullOut}`);
				fs.rmSync(fullOut, {recursive: true, force: true});
			}
			if (fs.existsSync(zipOut)) {
				console.log(`Removing existing zip archive: ${zipOut}`);
				fs.rmSync(zipOut, {force: true});
			}
			if (fs.existsSync(sourceZipOut)) {
				console.log(`Removing existing source zip archive: ${sourceZipOut}`);
				fs.rmSync(sourceZipOut, {force: true});
			}
		},
	};
}

function copyPlugin(isProd: boolean) {
	return viteStaticCopy({
		targets: [
			{
				src: "src/html/**/*.html",
				dest: "html",
				rename: {stripBase: 2},
				async transform(contents) {
					const branded = applyBrand(contents.toString());
					if (!isProd) return branded;
					return minifyHTMLSVG(branded, {
						collapseWhitespace: true,
						conservativeCollapse: true,
						removeComments: true,
						minifyCSS: true,
						minifyJS: true,
					});
				},
			},
			{
				src: "src/css/**/*.css",
				dest: "css",
				rename: {stripBase: 2},
				async transform(contents, fullPath) {
					if (!isProd) return contents;
					const {code} = minifyCSS({
						filename: fullPath,
						code: Buffer.from(contents.toString()),
						minify: true,
					});
					return code.toString();
				},
			},
			{
				src: "src/icons/**/*.svg",
				dest: "icons",
				rename: {stripBase: 2},
				async transform(contents) {
					if (!isProd) return contents;
					return minifyHTMLSVG(contents.toString(), {
						collapseWhitespace: true,
						conservativeCollapse: true,
						removeComments: true,
						minifyCSS: true,
						minifyJS: true,
					});
				},
			},
			{
				src: "src/icons/**/*.png",
				dest: "icons",
				rename: {stripBase: 2},
			},
			{
				src: "src/resources/**/*",
				dest: "resources",
				rename: {stripBase: 2},
			},
			{
				// Claude Desktop connector, built by `npm run build:bridge`
				src: "bridge/technion-4-de-lazy.mcpb",
				dest: "resources",
				rename: {stripBase: true},
			},
			{
				src: "src/manifest.json",
				dest: ".",
				rename: {stripBase: 1},
				transform: (contents) => brandManifest(contents.toString()),
			},
			{
				src: "node_modules/pdfjs-dist/build/pdf.min.mjs",
				dest: "lib/pdfjs",
				rename: {stripBase: true},
			},
			{
				src: "node_modules/pdfjs-dist/build/pdf.worker.min.mjs",
				dest: "lib/pdfjs",
				rename: {stripBase: true},
			},
		],
	});
}
function downloadPlugin(url: string, destRelative: string, vendored: string) {
	return {
		name: "download",
		async writeBundle(options: {dir: string}) {
			const outDir = options.dir;
			const fullDestPath = resolve(outDir, destRelative);
			fs.mkdirSync(dirname(fullDestPath), {recursive: true});

			// Reproducible builds: use the copy kept in the source tree (also shipped in source.zip). Download only when
			// it is missing, e.g. to refresh it deliberately (delete the file, build, review the diff).
			const local = resolve(import.meta.dirname, vendored);
			if (fs.existsSync(local)) {
				fs.copyFileSync(local, fullDestPath);
				console.log(`Using vendored ${vendored}`);
				return;
			}
			console.log(`Downloading ${basename(destRelative)}...`);

			try {
				const response = await fetch(url);
				if (!response.ok) {
					throw new Error(`Download failed: ${response.status} ${response.statusText}`);
				}

				console.log(`Minifying ${basename(destRelative)}...`);
				fs.writeFileSync(fullDestPath, await response.text(), "utf8");
				console.log(`${basename(destRelative)} processed successfully.`);
			} catch (err) {
				console.error(`Failed to download or process ${basename(destRelative)}: ${err}`);
			}
		},
	};
}

function zipPlugin(outDir: string, isProd: boolean) {
	if (!isProd) return;

	return {
		name: "zip-bundle",
		async closeBundle() {
			const projectRoot = resolve(import.meta.dirname);
			const distOutput = fs.createWriteStream(resolve(projectRoot, `${outDir}.zip`)),
				sourceOutput = fs.createWriteStream(resolve(projectRoot, "source.zip"));
			const distArchiver = new ZipArchive({zlib: {level: 9}}),
				sourceArchiver = new ZipArchive({zlib: {level: 9}});

			new Promise<void>((res, rej) => {
				distOutput.on("close", () => {
					console.log(`\n📦 Zip complete. Total bytes: ${distArchiver.pointer()}.`);
					console.log(`Output archive written to: ${resolve(projectRoot, `${outDir}.zip`)}`);
					res();
				});
				distArchiver.on("error", rej);
				distArchiver.pipe(distOutput);
				distArchiver.directory(resolve(projectRoot, outDir), false);
				distArchiver.finalize();
			});

			new Promise<void>((res, rej) => {
				sourceOutput.on("close", () => {
					console.log(`\n📦 Source Zip complete. Total bytes: ${sourceArchiver.pointer()}.`);
					console.log(`Output archive written to: ${resolve(projectRoot, "source.zip")}`);
					res();
				});
				sourceArchiver.on("error", rej);
				sourceArchiver.pipe(sourceOutput);
				sourceArchiver.glob("**/*", {
					cwd: projectRoot,
					ignore: [
						"node_modules/**",
						"bridge/node_modules/**",
						"bridge/server/**",
						"bridge/*.mcpb",
						`${outDir}/**`,
						`${outDir}.zip`,
						"source.zip",
					],
				});
				// Dot-files are skipped by the glob above; this one is needed to rebuild the connector at its real size.
				sourceArchiver.file(resolve(projectRoot, "bridge/.mcpbignore"), {name: "bridge/.mcpbignore"});
				// create lib folder structure in source zip
				sourceArchiver.file(resolve(projectRoot, "node_modules/pdfjs-dist/build/pdf.min.mjs"), {
					name: "src/lib/pdfjs/pdf.min.mjs",
				});
				sourceArchiver.file(resolve(projectRoot, "node_modules/pdfjs-dist/build/pdf.worker.min.mjs"), {
					name: "src/lib/pdfjs/pdf.worker.min.mjs",
				});
				sourceArchiver.file(resolve(projectRoot, `${outDir}/lib/cheesefork/share-histograms.js`), {
					name: "src/lib/cheesefork/share-histograms.js",
				});
				sourceArchiver.finalize();
			});
		},
	};
}

const entryPoints = Object.fromEntries(
	globSync("src/js/**/*.ts", {ignore: "src/js/**/*.d.ts"}).map((file) => [
		basename(file, ".ts"),
		resolve(import.meta.dirname, file),
	])
);

export default defineConfig(({mode}) => {
	const isProd = mode === "production";
	// TFDL_OUT_DIR lets tests build a separate copy (e.g. with a test Outlook client id) without touching dist/.
	const outDir = process.env.TFDL_OUT_DIR || "dist";

	return {
		build: {
			outDir: outDir,
			sourcemap: !isProd,
			minify: isProd,
			rolldownOptions: {
				input: entryPoints,
				output: {
					entryFileNames: "js/[name].js",
					chunkFileNames: "js/[name]-[hash].js",
				},
			},
		},
		plugins: [
			cleanPlugin(outDir),
			copyPlugin(isProd),
			downloadPlugin(
				"https://raw.githubusercontent.com/michael-maltsev/cheese-fork/gh-pages/share-histograms.js",
				"lib/cheesefork/share-histograms.js",
				"src/lib/cheesefork/share-histograms.js"
			),
			zipPlugin(outDir, isProd),
		],
		resolve: {
			tsconfigPaths: true,
		},
		define: {
			"window.IS_PRODUCTION": JSON.stringify(isProd),
			"__BRAND__": JSON.stringify(brand),
			"__OUTLOOK__": JSON.stringify(outlook),
			"__SPOTIFY__": JSON.stringify(spotify),
			// Formula rules + KaTeX/renderer tags for "build a study site" prompts (src/math/math-rules.mjs).
			"__MATH_RULES__": JSON.stringify(mathRules()),
		},
		server: {
			forwardConsole: !isProd,
		},
	};
});
