/**
 * Technion 4 de lazy — Claude bridge.
 *
 * An MCP server (stdio) that Claude Desktop / Claude Code launches. It listens on 127.0.0.1 only and waits for
 * the Technion 4 de lazy browser extension to connect with the matching pairing code. Each tool call is forwarded
 * to the ONE tab the user chose to share in the browser; the user can stop sharing at any moment from the page.
 */
import {timingSafeEqual} from "node:crypto";
import {McpServer} from "@modelcontextprotocol/sdk/server/mcp.js";
import {StdioServerTransport} from "@modelcontextprotocol/sdk/server/stdio.js";
import {WebSocketServer, WebSocket} from "ws";
import {z} from "zod";

const VERSION = "1.2.0";
const PORT = Number(process.env.TFDL_PORT) || 17327;
const TOKEN = (process.env.TFDL_TOKEN ?? "").trim();
const COMMAND_TIMEOUT_MS = 150_000; // long enough for the user to answer a confirmation prompt

const log = (...args: unknown[]) => console.error("[tfdl-bridge]", ...args); // stdout belongs to MCP

type Reply = {id: number; ok: boolean; result?: unknown; error?: string};
type ImageResult = {image: string; mimeType: string; note?: string};

let extension: WebSocket | null = null;
let listenError: string | null = null;
let lastRejectedAt = 0;
let nextId = 1;
const pending = new Map<number, {resolve: (r: Reply) => void; timer: NodeJS.Timeout}>();

function tokensMatch(given: string): boolean {
	if (!TOKEN || !given) return false;
	const a = Buffer.from(given),
		b = Buffer.from(TOKEN);
	return a.length === b.length && timingSafeEqual(a, b);
}

/* ------------------------------------------------------------------ *
 * Local WebSocket hub.
 *
 * The first copy of the bridge on this computer becomes the PRIMARY: it owns the port, the browser extension
 * connects to it, and it executes commands. Any further copy (a second Claude app, another chat, Claude Code…)
 * finds the port taken and becomes a PEER: it connects to the primary and relays its commands through it, so
 * every Claude client can use the shared tab. If the primary quits, a peer takes over the port.
 * ------------------------------------------------------------------ */
let mode: "starting" | "primary" | "peer" = "starting";
let peerSocket: WebSocket | null = null;

const isExtensionOrigin = (origin?: string) =>
	typeof origin === "string" && /^(chrome|moz|safari-web)-extension:\/\//.test(origin);

function failPending(error: string) {
	for (const [id, p] of pending) {
		clearTimeout(p.timer);
		p.resolve({id, ok: false, error});
	}
	pending.clear();
}

// Send a command to the extension (primary only).
function toExtension(cmd: string, args: Record<string, unknown>): Promise<Reply> {
	return new Promise((resolve) => {
		if (!extension || extension.readyState !== WebSocket.OPEN) {
			resolve({id: 0, ok: false, error: notConnectedHelp()});
			return;
		}
		const id = nextId++;
		const timer = setTimeout(() => {
			pending.delete(id);
			resolve({id, ok: false, error: "The browser did not answer in time."});
		}, COMMAND_TIMEOUT_MS);
		pending.set(id, {resolve, timer});
		extension.send(JSON.stringify({id, cmd, args}));
	});
}

function startPrimary() {
	const wss = new WebSocketServer({
		host: "127.0.0.1",
		port: PORT,
		maxPayload: 8 * 1024 * 1024,
		// Browser extensions (Origin chrome-extension://…) or other copies of this bridge (no Origin, Node client).
		// Websites can't connect: they always send an http(s) Origin. Both kinds must still present the pairing code.
		verifyClient: ({origin}: {origin?: string}) => origin === undefined || isExtensionOrigin(origin),
	});

	wss.on("listening", () => {
		mode = "primary";
		listenError = null;
		log(`primary: listening on ws://127.0.0.1:${PORT}`);
	});
	wss.on("error", (err: NodeJS.ErrnoException) => {
		if (err.code === "EADDRINUSE") {
			log("port in use — joining the running bridge as a peer");
			startPeer();
			return;
		}
		listenError = `Could not start the local bridge: ${err.message}`;
		log(listenError);
	});

	wss.on("connection", (ws, req) => {
		const fromExtension = isExtensionOrigin(req.headers.origin);
		let authed = false;
		const authTimer = setTimeout(() => ws.close(4001, "no hello"), 5000);

		ws.on("message", async (raw) => {
			let msg: Record<string, unknown>;
			try {
				msg = JSON.parse(raw.toString());
			} catch {
				return;
			}
			if (!authed) {
				if (msg.type !== (fromExtension ? "hello" : "peer_hello")) return;
				clearTimeout(authTimer);
				if (!tokensMatch(String(msg.token ?? ""))) {
					ws.send(JSON.stringify({type: "hello_error", error: "wrong pairing code"}));
					ws.close(4003, "wrong pairing code");
					if (fromExtension) lastRejectedAt = Date.now();
					log(`rejected a ${fromExtension ? "browser" : "peer"} connection with a wrong pairing code`);
					return;
				}
				authed = true;
				if (fromExtension) {
					if (extension && extension !== ws) extension.close(4000, "replaced by a newer connection");
					extension = ws;
					log("extension connected");
				} else log("peer connected");
				ws.send(JSON.stringify({type: "hello_ok", version: VERSION}));
				return;
			}
			if (msg.type === "ping") {
				ws.send(JSON.stringify({type: "pong"}));
				return;
			}
			if (fromExtension) {
				if (typeof msg.id === "number" && pending.has(msg.id)) {
					const p = pending.get(msg.id)!;
					pending.delete(msg.id);
					clearTimeout(p.timer);
					p.resolve(msg as unknown as Reply);
				}
				return;
			}
			// peer → relay its command to the browser and send the answer back
			if (typeof msg.id === "number" && typeof msg.cmd === "string") {
				const reply = await toExtension(msg.cmd, (msg.args ?? {}) as Record<string, unknown>);
				if (ws.readyState === WebSocket.OPEN) ws.send(JSON.stringify({...reply, id: msg.id}));
			}
		});

		ws.on("close", () => {
			clearTimeout(authTimer);
			if (fromExtension && extension === ws) {
				extension = null;
				log("extension disconnected");
				failPending("The browser disconnected (tab closed, sharing stopped or browser quit).");
			}
		});
	});
}

const peerPending = new Map<number, {resolve: (r: Reply) => void; timer: NodeJS.Timeout}>();

function startPeer() {
	mode = "peer";
	const ws = new WebSocket(`ws://127.0.0.1:${PORT}`);
	peerSocket = ws;
	ws.on("open", () => ws.send(JSON.stringify({type: "peer_hello", token: TOKEN})));
	ws.on("message", (raw) => {
		let msg: Record<string, unknown>;
		try {
			msg = JSON.parse(raw.toString());
		} catch {
			return;
		}
		if (msg.type === "hello_ok") {
			listenError = null;
			log("peer: connected to the running bridge");
		} else if (msg.type === "hello_error") {
			listenError =
				"Another copy of this connector is already running with a DIFFERENT pairing code. Make sure every Claude " +
				"app uses the same pairing code from the Technion 4 de lazy extension settings.";
		} else if (typeof msg.id === "number" && peerPending.has(msg.id)) {
			const p = peerPending.get(msg.id)!;
			peerPending.delete(msg.id);
			clearTimeout(p.timer);
			p.resolve(msg as unknown as Reply);
		}
	});
	ws.on("error", () => {
		/* close follows */
	});
	ws.on("close", () => {
		if (peerSocket !== ws) return;
		peerSocket = null;
		for (const [id, p] of peerPending) {
			clearTimeout(p.timer);
			p.resolve({id, ok: false, error: "Lost the connection to the other Claude app's bridge. Try again."});
		}
		peerPending.clear();
		// The primary may have quit — try to take over the port (or rejoin as a peer).
		setTimeout(() => {
			mode = "starting";
			startPrimary();
		}, 1000);
	});
}

function viaPeer(cmd: string, args: Record<string, unknown>): Promise<Reply> {
	return new Promise((resolve) => {
		if (!peerSocket || peerSocket.readyState !== WebSocket.OPEN) {
			resolve({
				id: 0,
				ok: false,
				error: listenError ?? "Connecting to the browser bridge… try again in a second.",
			});
			return;
		}
		const id = nextId++;
		const timer = setTimeout(() => {
			peerPending.delete(id);
			resolve({id, ok: false, error: "The browser did not answer in time."});
		}, COMMAND_TIMEOUT_MS + 5000);
		peerPending.set(id, {resolve, timer});
		peerSocket.send(JSON.stringify({id, cmd, args}));
	});
}

function notConnectedHelp(): string {
	if (listenError) return listenError;
	if (!TOKEN)
		return (
			"The bridge has no pairing code. Open the Technion 4 de lazy extension settings, copy the pairing code " +
			"and paste it into this connector's settings in Claude Desktop (or the TFDL_TOKEN env var), then restart."
		);
	if (Date.now() - lastRejectedAt < 120_000)
		return (
			"The browser tried to connect with a DIFFERENT pairing code. Ask the user to copy the pairing code from the " +
			"Technion 4 de lazy extension settings into this connector's settings in Claude Desktop (then restart it)."
		);
	return (
		"No browser tab is shared right now. Ask the user to open the Moodle/Technion page they want help with and " +
		'click "🤖 Let Claude control this tab" (in the extension popup or the AI button menu on the page). ' +
		"If they already did, check that the pairing code in the extension matches this connector's settings."
	);
}

async function send(cmd: string, args: Record<string, unknown> = {}): Promise<Reply> {
	if (mode === "starting") await new Promise((r) => setTimeout(r, 800));
	return mode === "peer" ? viaPeer(cmd, args) : toExtension(cmd, args);
}

startPrimary();

/* ------------------------------------------------------------------ *
 * MCP tools
 * ------------------------------------------------------------------ */
const server = new McpServer({name: "technion-4-de-lazy", version: VERSION});

type ToolResult = {
	content: ({type: "text"; text: string} | {type: "image"; data: string; mimeType: string})[];
	isError?: boolean;
};

function asText(r: Reply): ToolResult {
	if (!r.ok) return {content: [{type: "text", text: `Error: ${r.error ?? "unknown error"}`}], isError: true};
	const text = typeof r.result === "string" ? r.result : JSON.stringify(r.result, null, 2);
	return {content: [{type: "text", text}]};
}

const ref = z.number().int().positive().describe('Element number from read_page, e.g. 12 for "[#12 button …]"');

server.registerTool(
	"get_tab_info",
	{
		title: "Shared tab info",
		description:
			"Returns the URL and title of the single browser tab the user shared with you, or explains how the " +
			"user can share one. Call this first.",
		inputSchema: {},
	},
	async () => asText(await send("tab_info"))
);

server.registerTool(
	"read_page",
	{
		title: "Read the shared page",
		description:
			"Reads the shared tab as Markdown-like text. Every interactive element is shown inline with a number, " +
			'e.g. [#4 link "HW 2" → https://…], [#9 textbox "Answer" = ""], [#12 button "Submit"]. Use those numbers ' +
			"with click / type_text / select_option. Numbers change after the page changes — call read_page again.",
		inputSchema: {
			max_chars: z.number().int().min(1000).max(200000).optional().describe("Default 40000"),
		},
	},
	async ({max_chars}) => asText(await send("read_page", {max_chars: max_chars ?? 40000}))
);

server.registerTool(
	"click",
	{
		title: "Click an element",
		description:
			"Clicks the element with the given number from read_page. Clicks that submit, send, upload, finish or " +
			"delete something ask the user to confirm in the browser first.",
		inputSchema: {ref},
	},
	async (args) => asText(await send("click", args))
);

server.registerTool(
	"type_text",
	{
		title: "Type into a field",
		description:
			"Types text into a textbox, textarea or rich-text editor from read_page. Replaces the current value " +
			"unless append is true. Password fields are not allowed.",
		inputSchema: {
			ref,
			text: z.string().max(100000),
			append: z.boolean().optional(),
			press_enter: z.boolean().optional().describe("Press Enter afterwards (e.g. to run a search)"),
		},
	},
	async (args) => asText(await send("type_text", args))
);

server.registerTool(
	"select_option",
	{
		title: "Choose a dropdown option",
		description: "Selects an option in a <select> dropdown, by its visible text or value.",
		inputSchema: {ref, option: z.string()},
	},
	async (args) => asText(await send("select_option", args))
);

server.registerTool(
	"set_checked",
	{
		title: "Tick or untick a checkbox / radio",
		description: "Checks or unchecks a checkbox or radio button.",
		inputSchema: {ref, checked: z.boolean()},
	},
	async (args) => asText(await send("set_checked", args))
);

server.registerTool(
	"scroll",
	{
		title: "Scroll the page",
		description: "Scrolls the shared page.",
		inputSchema: {direction: z.enum(["up", "down", "top", "bottom"])},
	},
	async (args) => asText(await send("scroll", args))
);

server.registerTool(
	"navigate",
	{
		title: "Open a URL in the shared tab",
		description:
			"Opens a URL in the shared tab. Only Technion sites (*.technion.ac.il) and Technion Panopto are allowed.",
		inputSchema: {url: z.string().url()},
	},
	async (args) => asText(await send("navigate", args))
);

server.registerTool(
	"go_back",
	{title: "Go back", description: "Goes back one page in the shared tab's history.", inputSchema: {}},
	async () => asText(await send("go_back"))
);

server.registerTool(
	"get_lecture_transcript",
	{
		title: "Get the Panopto lecture transcript",
		description:
			"When the shared tab is a Panopto recording (Viewer.aspx?id=…), returns its transcript with [mm:ss] timestamps, " +
			"taken from Panopto's captions (or the slide text if the recording has no captions). Use it to summarise the " +
			"lecture, build a study website, flashcards or a quiz, or as a NotebookLM source for a Video/Audio Overview.",
		inputSchema: {},
	},
	async () => asText(await send("lecture_transcript"))
);

server.registerTool(
	"download_lecture_video",
	{
		title: "Download the Panopto lecture video",
		description:
			"When the shared tab is a Panopto recording, downloads the lecture as an MP4 into the user's Downloads folder " +
			"(using their own Panopto access).",
		inputSchema: {},
	},
	async () => asText(await send("download_video"))
);

server.registerTool(
	"screenshot",
	{
		title: "Screenshot the shared tab",
		description:
			"Takes a screenshot of the visible part of the shared tab. Works only while that tab is the visible " +
			"tab in its window.",
		inputSchema: {},
	},
	async () => {
		const r = await send("screenshot");
		if (!r.ok) return asText(r);
		const img = r.result as ImageResult;
		return {
			content: [
				{type: "image", data: img.image, mimeType: img.mimeType},
				...(img.note ? [{type: "text" as const, text: img.note}] : []),
			],
		};
	}
);

await server.connect(new StdioServerTransport());
log(`MCP server ready (v${VERSION})${TOKEN ? "" : " — WARNING: no pairing code set"}`);

const shutdown = () => process.exit(0);
process.stdin.on("close", shutdown);
process.on("SIGTERM", shutdown);
process.on("SIGINT", shutdown);
