// Clean one Panopto caption/transcript line for plain text. Panopto's caption text (especially from the getCaptions
// endpoint) carries inline markup — WebVTT tags like <c>, <i>, <v Speaker>, inline timestamps <00:00:02.480>, <br> —
// and HTML entities (&amp; &lt; &#39; and numeric &#1488;). Left in, they litter a Hebrew transcript with "<" and "&"
// gibberish. This strips the tags and decodes the entities. Leaf module (no imports) so it unit-tests on its own.

const NAMED: Record<string, string> = {
	amp: "&",
	lt: "<",
	gt: ">",
	quot: '"',
	apos: "'",
	nbsp: " ",
	// Panopto sometimes double-escapes the apostrophe entity name.
	"#39": "'",
};

const cp = (n: number): string => {
	try {
		return n > 0 && n <= 0x10ffff ? String.fromCodePoint(n) : "";
	} catch {
		return "";
	}
};

const decodeEntities = (s: string): string =>
	s
		.replace(/&#x([0-9a-f]+);/gi, (_, h) => cp(parseInt(h, 16)))
		.replace(/&#(\d+);/g, (_, d) => cp(parseInt(d, 10)))
		.replace(/&([a-z0-9#]+);/gi, (m, n) => NAMED[n.toLowerCase()] ?? m);

/** Strip inline caption tags and decode HTML entities; collapse runs of spaces. Safe on empty/undefined. */
export function cleanCaption(s: string | undefined | null): string {
	if (!s) return "";
	let out = s.replace(/<[^>]*>/g, " ");
	// Decode twice so a double-escaped entity (&amp;#39;) resolves too; a plain string is unchanged by the 2nd pass.
	out = decodeEntities(decodeEntities(out));
	return out.replace(/[ \t\u00a0]+/g, " ").trim();
}
