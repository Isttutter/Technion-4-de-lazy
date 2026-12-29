// Panopto helpers for extension pages: list a course folder's recordings and fetch a recording's transcript.
// Uses the same public endpoints the Panopto player and podcast feed use, with the user's own Panopto login.

import {cleanCaption} from "./caption_clean.js";

export const PANOPTO = "https://panoptotech.cloud.panopto.eu";

export type Session = {id: string; title: string; date: string; mp4: string};

/** Recordings of a Panopto folder, from its podcast feed (the same feed Technion++ uses to download a course). */
export async function folderSessions(folderId: string): Promise<Session[]> {
	const r = await fetch(`${PANOPTO}/Panopto/Podcast/Podcast.ashx?courseid=${encodeURIComponent(folderId)}&type=mp4`, {
		credentials: "include",
	});
	if (!r.ok) throw new Error(`HTTP ${r.status}`);
	const xml = new DOMParser().parseFromString(await r.text(), "text/xml");
	return Array.from(xml.querySelectorAll("item"))
		.map((it) => {
			const guid = it.querySelector("guid")?.textContent ?? "";
			const enc = it.querySelector("enclosure")?.getAttribute("url") ?? guid;
			const id = /Syndication\/([0-9a-f-]{36})/i.exec(guid)?.[1] ?? /([0-9a-f-]{36})/i.exec(enc)?.[1] ?? "";
			return {
				id,
				title: (it.querySelector("title")?.textContent ?? "").trim(),
				date: it.querySelector("pubDate")?.textContent ?? "",
				mp4: enc,
			};
		})
		.filter((s) => s.id)
		.reverse(); // feed is newest-first; courses read better oldest-first
}

const fmt = (s: number) =>
	`${String(Math.floor(s / 60)).padStart(2, "0")}:${String(Math.floor(s % 60)).padStart(2, "0")}`;

async function deliveryPost(id: string, extra: Record<string, string>): Promise<unknown> {
	const r = await fetch(`${PANOPTO}/Panopto/Pages/Viewer/DeliveryInfo.aspx`, {
		method: "POST",
		credentials: "include",
		headers: {accept: "application/json", "content-type": "application/x-www-form-urlencoded;charset=UTF-8"},
		body: new URLSearchParams({deliveryId: id, ...extra, responseType: "json"}),
	});
	if (!r.ok) throw new Error(`HTTP ${r.status}`);
	return r.json();
}

function parseSrt(srt: string): {start: number; text: string}[] {
	const out: {start: number; text: string}[] = [];
	for (const block of srt.replace(/\r/g, "").split(/\n\n+/)) {
		const lines = block.split("\n");
		const ti = lines.findIndex((l) => l.includes("-->"));
		const m = ti >= 0 ? /(\d+):(\d+):(\d+)[,.](\d+)/.exec(lines[ti]) : null;
		if (!m) continue;
		const text = cleanCaption(lines.slice(ti + 1).join(" "));
		if (text) out.push({start: +m[1] * 3600 + +m[2] * 60 + +m[3], text});
	}
	return out;
}

/** Transcript with [mm:ss] timestamps, or "" when the recording has no captions or slide text. */
export async function sessionTranscript(id: string): Promise<{text: string; source: string}> {
	type Delivery = {
		AvailableCaptions?: {Language: number}[];
		AvailableLanguages?: number[];
		Timestamps?: {Caption?: string; Time?: number}[];
	};
	let delivery: Delivery | null;
	try {
		const d = (await deliveryPost(id, {isEmbed: "true"})) as {Delivery?: Delivery; ErrorCode?: number};
		delivery = d.ErrorCode ? null : (d.Delivery ?? null);
	} catch {
		delivery = null;
	}
	for (const c of delivery?.AvailableCaptions ?? []) {
		try {
			const rows = (await deliveryPost(id, {getCaptions: "true", language: String(c.Language)})) as {
				Caption?: string;
				Time?: number;
			}[];
			const lines = (Array.isArray(rows) ? rows : [])
				.map((x) => ({t: x.Time ?? 0, c: cleanCaption(x.Caption)}))
				.filter((x) => x.c)
				.map((x) => `[${fmt(x.t)}] ${x.c}`);
			if (lines.length) return {text: lines.join("\n"), source: "כתוביות"};
		} catch {
			/* next language */
		}
	}
	for (const lang of [0, ...(delivery?.AvailableLanguages ?? []).filter((l) => l !== 0)]) {
		try {
			const r = await fetch(`${PANOPTO}/Panopto/Pages/Transcription/GenerateSRT.ashx?id=${id}&language=${lang}`, {
				credentials: "include",
			});
			if (!r.ok) continue;
			const segs = parseSrt(await r.text());
			if (segs.length)
				return {text: segs.map((s) => `[${fmt(s.start)}] ${s.text}`).join("\n"), source: "כתוביות"};
		} catch {
			/* next */
		}
	}
	const slides = (delivery?.Timestamps ?? [])
		.map((t) => ({t: t.Time ?? 0, c: cleanCaption(t.Caption)}))
		.filter((t) => t.c);
	if (slides.length)
		return {
			text: slides.map((t) => `[${fmt(t.t)}] ${t.c}`).join("\n"),
			source: "טקסט השקפים",
		};
	return {text: "", source: ""};
}

export const viewerUrl = (id: string) => `${PANOPTO}/Panopto/Pages/Viewer.aspx?id=${id}`;
export const embedUrl = (id: string) => `${PANOPTO}/Panopto/Pages/Embed.aspx?id=${id}&autoplay=false`;
