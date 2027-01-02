// Fuzzy, bilingual matching for the popup's quick search. Pure (no DOM), so it unit-tests on its own. The popup feeds
// each item a "haystack" string (its Hebrew label + title + English/Hebrew alias keywords) and we score the query
// against it token by token, tolerating typos (Levenshtein) so "mooodle" still finds מודל and "timerr" finds the
// timer. scoreItem returns null when a query token matches nothing, so unrelated items drop out.

/** Lowercase, drop Hebrew nikud/punctuation and Latin punctuation, collapse spaces. */
export function normalize(s: string): string {
	return (s || "")
		.toLowerCase()
		.replace(/[\u0591-\u05c7]/g, "") // Hebrew niqqud/te'amim
		.replace(/["'״׳`’‘“”.,:;!?()[\]{}/\\|@#%^&*_=+~<>–—-]/g, " ")
		.replace(/\s+/g, " ")
		.trim();
}

export const tokens = (s: string): string[] => normalize(s).split(" ").filter(Boolean);

/** Classic Levenshtein edit distance. */
export function levenshtein(a: string, b: string): number {
	if (a === b) return 0;
	if (!a.length) return b.length;
	if (!b.length) return a.length;
	let prev = Array.from({length: b.length + 1}, (_, i) => i);
	for (let i = 1; i <= a.length; i++) {
		const cur = [i];
		for (let j = 1; j <= b.length; j++) {
			const cost = a[i - 1] === b[j - 1] ? 0 : 1;
			cur[j] = Math.min(cur[j - 1] + 1, prev[j] + 1, prev[j - 1] + cost);
		}
		prev = cur;
	}
	return prev[b.length];
}

/** How many edits a token of this length may differ by and still count as a fuzzy hit. */
export const fuzzyThreshold = (len: number): number => (len <= 2 ? 0 : len <= 4 ? 1 : len <= 7 ? 2 : 3);

/** Best match score of one query token against a set of haystack tokens: 4 exact, 3 prefix, 2 substring, 1 fuzzy, 0 none. */
export function scoreToken(qt: string, hayTokens: string[]): number {
	let best = 0;
	const thr = fuzzyThreshold(qt.length);
	for (const ht of hayTokens) {
		if (ht === qt) return 4;
		if (ht.startsWith(qt)) best = Math.max(best, 3);
		else if (ht.includes(qt) || (qt.includes(ht) && ht.length >= 3)) best = Math.max(best, 2);
		else if (thr > 0) {
			const d = levenshtein(qt, ht);
			if (d <= thr && d < qt.length) best = Math.max(best, 1);
		}
	}
	return best;
}

/**
 * Score a whole query against one item's haystack. Every query token must match something (else null, so the item is
 * not a result). fuzzy is true when the only way some token matched was an approximate (typo) hit.
 */
export function scoreItem(query: string, haystack: string): {score: number; fuzzy: boolean} | null {
	const qt = tokens(query);
	if (!qt.length) return null;
	const ht = tokens(haystack);
	if (!ht.length) return null;
	let score = 0;
	let fuzzy = false;
	for (const t of qt) {
		const s = scoreToken(t, ht);
		if (s === 0) return null;
		if (s === 1) fuzzy = true;
		score += s;
	}
	return {score, fuzzy};
}
