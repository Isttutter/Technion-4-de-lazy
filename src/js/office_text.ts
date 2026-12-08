// Text extraction for PDF / PPTX / DOCX, entirely in the browser.
// PPTX and DOCX are zip files of XML; we read the zip's central directory ourselves and inflate entries with the
// built-in DecompressionStream, so no zip library is needed.

type ZipEntry = {name: string; method: number; compSize: number; offset: number};

function readZipEntries(buf: ArrayBuffer): ZipEntry[] {
	const v = new DataView(buf);
	// End of central directory: signature 0x06054b50, within the last 64 KB + 22 bytes.
	let eocd = -1;
	for (let i = buf.byteLength - 22; i >= Math.max(0, buf.byteLength - 65557); i--) {
		if (v.getUint32(i, true) === 0x06054b50) {
			eocd = i;
			break;
		}
	}
	if (eocd < 0) throw new Error("not a zip file");
	const count = v.getUint16(eocd + 10, true);
	let p = v.getUint32(eocd + 16, true);
	const dec = new TextDecoder();
	const out: ZipEntry[] = [];
	for (let n = 0; n < count && v.getUint32(p, true) === 0x02014b50; n++) {
		const method = v.getUint16(p + 10, true);
		const compSize = v.getUint32(p + 20, true);
		const nameLen = v.getUint16(p + 28, true);
		const extraLen = v.getUint16(p + 30, true);
		const commentLen = v.getUint16(p + 32, true);
		const offset = v.getUint32(p + 42, true);
		const name = dec.decode(new Uint8Array(buf, p + 46, nameLen));
		out.push({name, method, compSize, offset});
		p += 46 + nameLen + extraLen + commentLen;
	}
	return out;
}

async function readZipText(buf: ArrayBuffer, e: ZipEntry): Promise<string> {
	const v = new DataView(buf);
	const start = e.offset + 30 + v.getUint16(e.offset + 26, true) + v.getUint16(e.offset + 28, true);
	const data = new Uint8Array(buf, start, e.compSize);
	if (e.method === 0) return new TextDecoder().decode(data);
	if (e.method !== 8) throw new Error(`unsupported zip method ${e.method}`);
	const stream = new Blob([data]).stream().pipeThrough(new DecompressionStream("deflate-raw"));
	return new Response(stream).text();
}

const byNumber = (a: string, b: string) =>
	Number(/(\d+)\.xml$/.exec(a)?.[1] ?? 0) - Number(/(\d+)\.xml$/.exec(b)?.[1] ?? 0);

/** Paragraph texts (<a:p>/<w:p>) of an OOXML part, one string per paragraph. */
function paragraphs(xml: string, ns: "a" | "w"): string[] {
	const doc = new DOMParser().parseFromString(xml, "application/xml");
	const paras = Array.from(doc.getElementsByTagName(`${ns}:p`));
	return paras
		.map((p) =>
			Array.from(p.getElementsByTagName(`${ns}:t`))
				.map((t) => t.textContent ?? "")
				.join("")
				.trim()
		)
		.filter(Boolean);
}

export type Kind = "pdf" | "pptx" | "docx" | "epub" | "ipynb" | "text" | "html" | "image";
export type Extracted = {text: string; units: number; kind: Kind; emptyUnits: number};

/** Hebrew name of a file's parts, for status lines ("12 עמודים"). */
export const UNIT_NAME: Record<Kind, string> = {
	pdf: "עמודים",
	pptx: "שקפים",
	docx: "מסמך",
	epub: "פרקים",
	ipynb: "תאים",
	text: "מסמך",
	html: "דף",
	image: "תמונה",
};
export const MIME: Record<Kind, string> = {
	pdf: "application/pdf",
	pptx: "application/vnd.openxmlformats-officedocument.presentationml.presentation",
	docx: "application/vnd.openxmlformats-officedocument.wordprocessingml.document",
	epub: "application/epub+zip",
	ipynb: "application/json",
	text: "text/plain",
	html: "text/html",
	image: "image/png",
};

async function pptxText(buf: ArrayBuffer): Promise<Extracted> {
	const entries = readZipEntries(buf);
	const slides = entries
		.filter((e) => /^ppt\/slides\/slide\d+\.xml$/.test(e.name))
		.sort((a, b) => byNumber(a.name, b.name));
	const byName = new Map(entries.map((e) => [e.name, e]));
	// A slide's notes are linked from its relationships file (numbers don't have to match).
	async function notesFor(slideName: string): Promise<ZipEntry | undefined> {
		const rels = byName.get(`${slideName.replace(/^ppt\/slides\//, "ppt/slides/_rels/")}.rels`);
		if (!rels) return undefined;
		const target = /Target="\.\.\/notesSlides\/(notesSlide\d+\.xml)"/.exec(await readZipText(buf, rels))?.[1];
		return target ? byName.get(`ppt/notesSlides/${target}`) : undefined;
	}
	let empty = 0;
	const parts: string[] = [];
	for (const s of slides) {
		const num = /(\d+)\.xml$/.exec(s.name)?.[1] ?? "?";
		const body = paragraphs(await readZipText(buf, s), "a");
		// Notes slides usually belong to the slide with the same number; they hold the lecturer's remarks.
		const n = await notesFor(s.name);
		const noteText = n ? paragraphs(await readZipText(buf, n), "a").filter((t) => !/^\d+$/.test(t)) : [];
		if (!body.length && !noteText.length) empty++;
		parts.push(
			`--- שקף ${num} ---\n${body.join("\n")}${noteText.length ? `\n[הערות המרצה] ${noteText.join(" ")}` : ""}`
		);
	}
	return {text: parts.join("\n\n"), units: slides.length, kind: "pptx", emptyUnits: empty};
}

async function docxText(buf: ArrayBuffer): Promise<Extracted> {
	const entry = readZipEntries(buf).find((e) => e.name === "word/document.xml");
	if (!entry) throw new Error("no word/document.xml");
	const paras = paragraphs(await readZipText(buf, entry), "w");
	return {text: paras.join("\n"), units: 1, kind: "docx", emptyUnits: paras.length ? 0 : 1};
}

type PdfTextItem = {str?: string; hasEOL?: boolean};
type PdfJs = {
	GlobalWorkerOptions: {workerSrc: string};
	getDocument: (src: {data: Uint8Array}) => {
		promise: Promise<{
			numPages: number;
			getPage: (n: number) => Promise<{getTextContent: () => Promise<{items: PdfTextItem[]}>}>;
		}>;
	};
};

async function pdfText(buf: ArrayBuffer): Promise<Extracted> {
	const pdfjs = (await import(/* @vite-ignore */ chrome.runtime.getURL("lib/pdfjs/pdf.min.mjs"))) as PdfJs;
	pdfjs.GlobalWorkerOptions.workerSrc = chrome.runtime.getURL("lib/pdfjs/pdf.worker.min.mjs");
	const pdf = await pdfjs.getDocument({data: new Uint8Array(buf)}).promise;
	const parts: string[] = [];
	let empty = 0;
	for (let i = 1; i <= pdf.numPages; i++) {
		const content = await (await pdf.getPage(i)).getTextContent();
		const text = content.items
			.map((it) => (it.str ?? "") + (it.hasEOL ? "\n" : " "))
			.join("")
			.replace(/[ \t]+\n/g, "\n")
			.replace(/\n{3,}/g, "\n\n")
			.trim();
		if (!text) empty++;
		parts.push(`--- עמוד ${i} ---\n${text}`);
	}
	return {text: parts.join("\n\n"), units: pdf.numPages, kind: "pdf", emptyUnits: empty};
}

const TEXT_EXT =
	/\.(txt|md|markdown|csv|tsv|tex|py|c|h|cc|cpp|hpp|java|js|ts|m|r|sql|json|xml|yaml|yml|s|asm|v|vhd|sh)$/i;

export function sniffKind(buf: ArrayBuffer, nameHint = ""): Kind | null {
	const head = new Uint8Array(buf, 0, Math.min(16, buf.byteLength));
	const ascii = String.fromCharCode(...head);
	if (ascii.startsWith("%PDF-")) return "pdf";
	if (head[0] === 0x89 && ascii.slice(1, 4) === "PNG") return "image";
	if (head[0] === 0xff && head[1] === 0xd8) return "image";
	if (ascii.startsWith("GIF8") || (ascii.startsWith("RIFF") && ascii.slice(8, 12) === "WEBP")) return "image";
	if (head[0] === 0x50 && head[1] === 0x4b) {
		try {
			const names = readZipEntries(buf).map((e) => e.name);
			if (names.some((n) => n.startsWith("ppt/"))) return "pptx";
			if (names.includes("word/document.xml")) return "docx";
			if (names.includes("META-INF/container.xml")) return "epub";
		} catch {
			/* fall through */
		}
	}
	const path = nameHint.split(/[?#]/)[0];
	if (/\.ipynb$/i.test(path)) return "ipynb";
	if (/\.(pdf|pptx|docx|epub)$/i.test(path)) return /\.(\w+)$/.exec(path)![1].toLowerCase() as Kind;
	if (/\.(png|jpe?g|gif|webp)$/i.test(path)) return "image";
	const start = new TextDecoder()
		.decode(new Uint8Array(buf, 0, Math.min(512, buf.byteLength)))
		.trimStart()
		.toLowerCase();
	if (/\.html?$/i.test(path) || start.startsWith("<!doctype html") || start.startsWith("<html")) return "html";
	if (TEXT_EXT.test(path)) return "text";
	return null;
}

function decodeText(buf: ArrayBuffer): string {
	const utf8 = new TextDecoder("utf-8").decode(buf);
	// Old Hebrew files are often windows-1255; lots of U+FFFD means it wasn't UTF-8.
	if ((utf8.match(/�/g)?.length ?? 0) > 20) return new TextDecoder("windows-1255").decode(buf);
	return utf8;
}

/** Readable text of an HTML element: blocks on their own lines, list items marked, scripts and navigation dropped. */
function htmlToText(root: Element): string {
	const SKIP = /^(SCRIPT|STYLE|NOSCRIPT|NAV|HEADER|FOOTER|BUTTON|FORM|SVG|TEMPLATE)$/;
	const BLOCK = /^(P|DIV|SECTION|ARTICLE|LI|UL|OL|TR|TABLE|H[1-6]|PRE|BLOCKQUOTE|DD|DT|FIGURE|FIGCAPTION|BR|HR)$/;
	let out = "";
	const walk = (n: Node) => {
		if (n.nodeType === Node.TEXT_NODE) {
			out += (n.textContent ?? "").replace(/\s+/g, " ");
			return;
		}
		if (n.nodeType !== Node.ELEMENT_NODE) return;
		const el = n as Element;
		const tag = el.tagName.toUpperCase(); // XHTML (e-books) keeps tag names lowercase
		if (SKIP.test(tag) || el.classList.contains("sr-only") || el.classList.contains("accesshide")) return;
		const block = BLOCK.test(tag);
		if (block) out += "\n";
		if (/^H[1-6]$/.test(tag)) out += `${"#".repeat(Number(tag[1]))} `;
		if (tag === "LI") out += "- ";
		if (tag === "IMG" && el.getAttribute("alt")) out += `[תמונה: ${el.getAttribute("alt")}]`;
		if (tag === "TD" || tag === "TH") out += " | ";
		el.childNodes.forEach(walk);
		if (block) out += "\n";
	};
	walk(root);
	return out
		.split("\n")
		.map((l) => l.trim())
		.join("\n")
		.replace(/\n{3,}/g, "\n\n")
		.trim();
}

function htmlText(buf: ArrayBuffer): Extracted {
	const doc = new DOMParser().parseFromString(decodeText(buf), "text/html");
	// Moodle books (print view), pages and labels keep their content in these containers.
	const root =
		doc.querySelector(".book_content, #page-mod-book-print .book, [role=main], #region-main, main, article") ??
		doc.body;
	const text = root ? htmlToText(root) : "";
	return {text, units: 1, kind: "html", emptyUnits: text ? 0 : 1};
}

async function epubText(buf: ArrayBuffer): Promise<Extracted> {
	const entries = readZipEntries(buf);
	const byName = new Map(entries.map((e) => [e.name, e]));
	const read = async (name: string) => {
		const e = byName.get(name);
		return e ? readZipText(buf, e) : "";
	};
	const container = new DOMParser().parseFromString(await read("META-INF/container.xml"), "application/xml");
	const opfPath = container.querySelector("rootfile")?.getAttribute("full-path") ?? "";
	const opf = new DOMParser().parseFromString(await read(opfPath), "application/xml");
	const dir = opfPath.includes("/") ? opfPath.slice(0, opfPath.lastIndexOf("/") + 1) : "";
	const manifest = new Map(
		Array.from(opf.getElementsByTagName("item")).map((i) => [i.getAttribute("id"), i.getAttribute("href") ?? ""])
	);
	const parts: string[] = [];
	let empty = 0;
	const spine = Array.from(opf.getElementsByTagName("itemref"));
	for (const [i, ref] of spine.entries()) {
		const href = decodeURIComponent(manifest.get(ref.getAttribute("idref")) ?? "");
		const html = await read(dir + href);
		const doc = new DOMParser().parseFromString(html, "application/xhtml+xml");
		const text = doc.body ? htmlToText(doc.body) : "";
		if (!text) empty++;
		parts.push(`--- פרק ${i + 1} ---\n${text}`);
	}
	return {text: parts.join("\n\n"), units: spine.length, kind: "epub", emptyUnits: empty};
}

function ipynbText(buf: ArrayBuffer): Extracted {
	type Cell = {
		cell_type: string;
		source: string | string[];
		outputs?: {text?: string | string[]; data?: Record<string, string | string[]>}[];
	};
	const nb = JSON.parse(decodeText(buf)) as {cells?: Cell[]; metadata?: {language_info?: {name?: string}}};
	const lang = nb.metadata?.language_info?.name ?? "python";
	const join = (s: string | string[] | undefined) => (Array.isArray(s) ? s.join("") : (s ?? ""));
	const cells = nb.cells ?? [];
	const parts = cells.map((c, i) => {
		const src = join(c.source).trim();
		if (c.cell_type === "markdown") return src;
		const outs = (c.outputs ?? [])
			.map((o) => join(o.text ?? o.data?.["text/plain"]))
			.filter(Boolean)
			.join("\n")
			.trim();
		return `תא קוד ${i + 1}:\n\`\`\`${lang}\n${src}\n\`\`\`${outs ? `\nפלט:\n\`\`\`\n${outs.slice(0, 2000)}\n\`\`\`` : ""}`;
	});
	return {text: parts.join("\n\n"), units: cells.length, kind: "ipynb", emptyUnits: 0};
}

export async function extractText(buf: ArrayBuffer, nameHint = ""): Promise<Extracted> {
	const kind = sniffKind(buf, nameHint);
	if (kind === "pdf") return pdfText(buf);
	if (kind === "pptx") return pptxText(buf);
	if (kind === "docx") return docxText(buf);
	if (kind === "epub") return epubText(buf);
	if (kind === "ipynb") return ipynbText(buf);
	if (kind === "html") return htmlText(buf);
	if (kind === "image") return {text: "", units: 1, kind: "image", emptyUnits: 1};
	if (kind === "text") {
		const text = decodeText(buf).trim();
		return {text, units: 1, kind: "text", emptyUnits: text ? 0 : 1};
	}
	throw new Error("unsupported");
}

/* ---------- fetching a file from Moodle with the user's login ---------- */
export function isTechnionUrl(u: string): boolean {
	try {
		const url = new URL(u);
		return (
			url.protocol === "https:" && (url.hostname === "technion.ac.il" || url.hostname.endsWith(".technion.ac.il"))
		);
	} catch {
		return false;
	}
}

/** Moodle's resource/view.php may answer with an HTML wrapper page instead of the file; find the file link in it. */
function fileLinkFromHtml(html: string, base: string): string | null {
	const doc = new DOMParser().parseFromString(html, "text/html");
	const cands = [
		doc.querySelector<HTMLObjectElement>("object[data*='pluginfile.php']")?.getAttribute("data"),
		doc.querySelector<HTMLIFrameElement>("iframe[src*='pluginfile.php']")?.getAttribute("src"),
		doc.querySelector<HTMLAnchorElement>(".resourceworkaround a[href*='pluginfile.php']")?.getAttribute("href"),
		doc.querySelector<HTMLAnchorElement>("a[href*='pluginfile.php']")?.getAttribute("href"),
	];
	const hit = cands.find(Boolean);
	return hit ? new URL(hit, base).href : null;
}

/** Moodle activities whose content is the page itself (not a file). Books are read from their print view (all chapters). */
const DOC_PAGE = /\/mod\/(book|page|label|lesson|wiki|glossary)\/view\.php/;
export const isDocPage = (u: string) => DOC_PAGE.test(u);
function printUrl(u: string): string {
	const url = new URL(u);
	if (url.pathname.endsWith("/mod/book/view.php") && url.searchParams.get("id"))
		return `${url.origin}/mod/book/tool/print/index.php?id=${url.searchParams.get("id")}`;
	return u;
}

export async function fetchFile(u: string): Promise<{buf: ArrayBuffer; name: string}> {
	let res = await fetch(printUrl(u), {credentials: "include"});
	if (!res.ok) throw new Error(`HTTP ${res.status}`);
	if ((res.headers.get("content-type") ?? "").includes("text/html")) {
		const html = await res.text();
		if (/login\/index\.php|name="password"/.test(html) && !/region-main/.test(html)) throw new Error("login");
		const link = isDocPage(u) ? null : fileLinkFromHtml(html, res.url);
		if (!link || !isTechnionUrl(link)) {
			if (isDocPage(u) || /pluginfile\.php/.test(res.url)) {
				// A book / page / HTML file: the content is the HTML itself.
				const title = new DOMParser().parseFromString(html, "text/html").title.split(/[|:]/)[0].trim();
				return {buf: new TextEncoder().encode(html).buffer as ArrayBuffer, name: `${title || "דף"}.html`};
			}
			throw new Error("nofile");
		}
		res = await fetch(link, {credentials: "include"});
		if (!res.ok) throw new Error(`HTTP ${res.status}`);
	}
	const disp = res.headers.get("content-disposition") ?? "";
	const fromHeader = /filename\*=UTF-8''([^;]+)/i.exec(disp)?.[1] ?? /filename="?([^";]+)"?/i.exec(disp)?.[1];
	// A plain filename="…" may contain a literal "%" (e.g. "50% off.pdf"), which decodeURIComponent rejects.
	const decode = (x: string) => {
		try {
			return decodeURIComponent(x);
		} catch {
			return x;
		}
	};
	const name = decode(fromHeader ?? new URL(res.url).pathname.split("/").pop() ?? "");
	return {buf: await res.arrayBuffer(), name};
}
