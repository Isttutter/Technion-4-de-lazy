// "📦 הורדת קבצים": on the SAP "הבקשות שלי" page, one click collects every document of the open request (or of all
// the requests) and saves them as a single ZIP. It reads the same SAP service the page itself uses, with the login the
// student already has. Read-only (GET), everything stays in the browser. Self-contained content script (no imports).
(async function () {
	if (document.getElementById("tsk-sapfiles-root")) return;
	const {sap_nav} = (await chrome.storage.local.get({sap_nav: true})) as {sap_nav: boolean};
	if (!sap_nav) return;

	const SERVICE = "/sap/opu/odata/sap/PIQ_REQUEST_SRV/";
	type Entity = {[key: string]: unknown; __metadata?: {uri?: string}};
	type Found = {path: string; folder: string; name: string; mime: string};
	type ZipItem = {name: string; data: Uint8Array<ArrayBuffer>};

	/* ---------- SAP service ---------- */
	class LoginError extends Error {}
	const str = (v: unknown) => (typeof v === "string" ? v.trim() : "");

	async function get(path: string): Promise<Response> {
		for (let attempt = 0; ; attempt++) {
			try {
				const r = await fetch(path, {
					headers: {Accept: "application/json"},
					credentials: "same-origin",
					signal: AbortSignal.timeout(60000),
				});
				if (r.status === 401 || r.status === 403) throw new LoginError();
				if (!r.ok) throw new Error(`HTTP ${r.status}`);
				return r;
			} catch (err) {
				if (err instanceof LoginError || attempt >= 1) throw err;
			}
		}
	}
	async function list(path: string): Promise<Entity[]> {
		const out: Entity[] = [];
		let next: string | null = path;
		while (next) {
			const r = await get(next);
			// An expired session answers with the HTML login page instead of data.
			if (!(r.headers.get("content-type") ?? "").includes("json")) throw new LoginError();
			const d = ((await r.json()) as {d?: {results?: Entity[]; __next?: string}}).d;
			out.push(...(d?.results ?? []));
			next = d?.__next ? servicePath(d.__next) : null;
		}
		return out;
	}
	/** Path of an entity; only addresses inside this SAP service are ever fetched. */
	function servicePath(uri: string | undefined): string | null {
		if (!uri) return null;
		const u = new URL(uri, location.origin);
		return u.pathname.startsWith(SERVICE) ? u.pathname + u.search : null;
	}

	/** The request open now, from the address: #/RequestSet/<app>/<context>/<decision>/<form>/… */
	function openRequest(): {path: string; id: string} | null {
		const p = location.hash.split("/").map((s) => decodeURIComponent(s));
		if (p[1] !== "RequestSet" || p.length < 6) return null;
		const [app, context, decision, form] = p.slice(2, 6);
		if (![app, context, decision, form].every((s) => /^[\w-]+$/.test(s))) return null;
		return {
			path: `${SERVICE}RequestSet(AppId='${app}',ContextId='${context}',DecisionId='${decision}',FormSubmId='${form}')`,
			id: decision,
		};
	}

	async function filesOf(request: string, folder: string): Promise<Found[]> {
		const out: Found[] = [];
		// Documents the Technion issued, then files the student attached to the request.
		for (const [set, sub] of [
			["GenDocSet", ""],
			["RequiredDocSet", "קבצים שצירפתי/"],
		]) {
			for (const e of await list(`${request}/${set}?$format=json`)) {
				const path = servicePath(e.__metadata?.uri);
				const name = str(e.DocumentName) || str(e.FileName);
				// A required document that was never uploaded has no file name.
				if (!path || !name) continue;
				out.push({path: `${path}/$value`, folder: folder + sub, name, mime: str(e.MimeType)});
			}
		}
		return out;
	}

	/** Runs `work` over the items, a few at a time. */
	async function pool<T>(items: T[], size: number, work: (item: T, i: number) => Promise<void>) {
		let i = 0;
		await Promise.all(
			Array.from({length: Math.min(size, items.length)}, async () => {
				while (i < items.length) {
					const at = i++;
					await work(items[at], at);
				}
			})
		);
	}

	/* ---------- names ---------- */
	const safe = (s: string) =>
		s
			// eslint-disable-next-line no-control-regex
			.replace(/[\\/:*?"<>|\u0000-\u001f\u200e\u200f\u202a-\u202e]+/g, " ")
			.replace(/\s+/g, " ")
			.replace(/^[. ]+|[. ]+$/g, "")
			.slice(0, 120) || "קובץ";
	const isoDate = (d: Date) =>
		`${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, "0")}-${String(d.getDate()).padStart(2, "0")}`;
	function folderName(r: Entity): string {
		const date = new Date(str(r.Field03));
		const day = isNaN(date.getTime()) ? "" : `${isoDate(date)} `;
		return safe(`${day}${str(r.ContextDesc) || "בקשה"} ${str(r.DecisionId)}`);
	}
	function unique(name: string, used: Set<string>): string {
		const dot = name.lastIndexOf(".");
		const [base, ext] = dot > name.lastIndexOf("/") + 1 ? [name.slice(0, dot), name.slice(dot)] : [name, ""];
		let out = name;
		for (let n = 2; used.has(out.toLowerCase()); n++) out = `${base} (${n})${ext}`;
		used.add(out.toLowerCase());
		return out;
	}

	/* ---------- ZIP (stored, not compressed: PDFs are already compressed) ---------- */
	const CRC = Uint32Array.from({length: 256}, (_, n) => {
		for (let k = 0; k < 8; k++) n = n & 1 ? 0xedb88320 ^ (n >>> 1) : n >>> 1;
		return n >>> 0;
	});
	function crc32(data: Uint8Array): number {
		let c = 0xffffffff;
		for (const b of data) c = CRC[(c ^ b) & 0xff] ^ (c >>> 8);
		return (c ^ 0xffffffff) >>> 0;
	}
	function makeZip(items: ZipItem[]): Blob {
		const now = new Date();
		const time = (now.getHours() << 11) | (now.getMinutes() << 5) | (now.getSeconds() >> 1);
		const day = ((now.getFullYear() - 1980) << 9) | ((now.getMonth() + 1) << 5) | now.getDate();
		const body: BlobPart[] = [];
		const directory: BlobPart[] = [];
		let offset = 0;
		let dirSize = 0;
		for (const {name, data} of items) {
			const n = new TextEncoder().encode(name);
			// The 26 bytes both headers share: version, UTF-8 name flag, method 0, time, date, crc, sizes, name length.
			const common = new DataView(new ArrayBuffer(26));
			common.setUint16(0, 20, true);
			common.setUint16(2, 0x0800, true);
			common.setUint16(6, time, true);
			common.setUint16(8, day, true);
			common.setUint32(10, crc32(data), true);
			common.setUint32(14, data.length, true);
			common.setUint32(18, data.length, true);
			common.setUint16(22, n.length, true);
			body.push(new Uint8Array([0x50, 0x4b, 3, 4]), common.buffer, n, data);
			const tail = new DataView(new ArrayBuffer(14));
			tail.setUint32(10, offset, true);
			directory.push(new Uint8Array([0x50, 0x4b, 1, 2, 20, 0]), common.buffer, tail.buffer, n);
			offset += 30 + n.length + data.length;
			dirSize += 46 + n.length;
		}
		const end = new DataView(new ArrayBuffer(22));
		end.setUint32(0, 0x06054b50, true);
		end.setUint16(8, items.length, true);
		end.setUint16(10, items.length, true);
		end.setUint32(12, dirSize, true);
		end.setUint32(16, offset, true);
		return new Blob([...body, ...directory, end.buffer], {type: "application/zip"});
	}
	function save(blob: Blob, name: string) {
		const a = document.createElement("a");
		a.href = URL.createObjectURL(blob);
		a.download = name;
		a.click();
		setTimeout(() => URL.revokeObjectURL(a.href), 60000);
	}

	/* ---------- UI ---------- */
	const host = document.createElement("div");
	host.id = "tsk-sapfiles-root";
	// Sits just above the "🧭 ניווט ב־SAP" button, and below its panel when that is open.
	host.style.cssText = "all:initial;position:fixed;bottom:66px;right:16px;z-index:2147483645";
	const root = host.attachShadow({mode: "open"});
	root.innerHTML = `
<style>
:host{--bg:#fff;--t:#050505;--b:#ced0d4}
@media (prefers-color-scheme:dark){:host{--bg:#242526;--t:#e4e6eb;--b:#3e4042}}
.box{font-family:system-ui,-apple-system,"Segoe UI",Arial,sans-serif;direction:rtl;text-align:right;display:flex;flex-direction:column;gap:6px;align-items:flex-start;max-width:290px}
button{all:unset;cursor:pointer;font-weight:700;font-size:14px;padding:10px 16px;border-radius:999px;box-shadow:0 4px 14px rgb(0 0 0/20%)}
#one{background:#0866ff;color:#fff}
#all{background:var(--bg);color:var(--t);border:1px solid var(--b)}
button:focus-visible{outline:3px solid #0866ff;outline-offset:2px}
button[disabled]{opacity:.6;cursor:default}
#msg{background:var(--bg);color:var(--t);border:1px solid var(--b);border-radius:10px;padding:8px 12px;font-size:13px;line-height:1.5}
[hidden]{display:none!important}
</style>
<div class="box" lang="he">
  <div id="msg" role="status" hidden></div>
  <button id="one">📦 כל הקבצים של הבקשה (<bdi>ZIP</bdi>)</button>
  <button id="all">🗂️ הקבצים מכל הבקשות (<bdi>ZIP</bdi>)</button>
</div>`;
	const $ = <T extends HTMLElement>(id: string) => root.getElementById(id) as T;
	const one = $<HTMLButtonElement>("one");
	const all = $<HTMLButtonElement>("all");
	const say = (text: string) => {
		$("msg").hidden = !text;
		$("msg").textContent = text;
	};
	const refresh = () => (one.hidden = !openRequest());

	async function run(collect: () => Promise<{files: Found[]; zipName: string; unread: number}>) {
		if (one.disabled) return;
		one.disabled = all.disabled = true;
		try {
			say("מחפש קבצים…");
			const {files, zipName, unread} = await collect();
			const missing = unread ? ` ${unread} בקשות לא נקראו, כדאי לנסות שוב.` : "";
			if (!files.length) return say(`לא נמצאו קבצים להורדה.${missing}`);
			const data: (Uint8Array<ArrayBuffer> | null)[] = files.map(() => null);
			let done = 0;
			await pool(files, 4, async (f, i) => {
				try {
					const r = await get(f.path);
					const type = r.headers.get("content-type") ?? "";
					if (type.includes("text/html") && !f.mime.includes("html")) throw new LoginError();
					const bytes = new Uint8Array(await r.arrayBuffer());
					if (bytes.length) data[i] = bytes;
				} catch (err) {
					if (err instanceof LoginError) throw err;
					console.error("TPP: failed fetching a request document", err);
				}
				say(`מוריד ${++done} מתוך ${files.length}…`);
			});
			const used = new Set<string>();
			const items: ZipItem[] = [];
			files.forEach((f, i) => {
				const bytes = data[i];
				if (bytes) items.push({name: unique(f.folder + safe(f.name), used), data: bytes});
			});
			if (!items.length) return say("ההורדה נכשלה. כדאי לנסות שוב.");
			save(makeZip(items), zipName);
			const failed = files.length - items.length;
			say(
				failed || missing
					? `⚠️ נשמרו ${items.length} מתוך ${files.length} קבצים.${missing}`
					: `✓ נשמרו ${items.length} קבצים ב־ZIP אחד.`
			);
		} catch (err) {
			console.error("TPP: collecting request documents failed", err);
			say(
				err instanceof LoginError
					? "ההתחברות ל־SAP פגה. רענן את הדף, התחבר ונסה שוב."
					: "לא הצלחתי לקרוא את הקבצים מ־SAP. כדאי לנסות שוב."
			);
		} finally {
			one.disabled = all.disabled = false;
		}
	}

	one.addEventListener("click", () => {
		const request = openRequest();
		if (!request) return refresh();
		void run(async () => ({
			files: await filesOf(request.path, ""),
			zipName: `technion-request-${request.id}.zip`,
			unread: 0,
		}));
	});
	all.addEventListener("click", () => {
		void run(async () => {
			// The same filter the page uses for its own list.
			const filter = encodeURIComponent("AppId eq '01'");
			const requests = await list(`${SERVICE}RequestSet?$format=json&$filter=${filter}`);
			const found: Found[][] = requests.map(() => []);
			let done = 0;
			let unread = 0;
			await pool(requests, 4, async (r, i) => {
				try {
					const path = servicePath(r.__metadata?.uri);
					if (path) found[i] = await filesOf(path, `${folderName(r)}/`);
				} catch (err) {
					if (err instanceof LoginError) throw err;
					unread++;
				}
				say(`סורק בקשה ${++done} מתוך ${requests.length}…`);
			});
			return {files: found.flat(), zipName: `technion-requests-${isoDate(new Date())}.zip`, unread};
		});
	});
	window.addEventListener("hashchange", () => {
		refresh();
		if (!one.disabled) say("");
	});
	refresh();
	(document.body ?? document.documentElement).appendChild(host);
})();
