// Bilingual, typo-tolerant search matching used by the popup quick search.
import {test} from "node:test";
import assert from "node:assert/strict";
import {normalize, levenshtein, fuzzyThreshold, scoreToken, scoreItem} from "../../src/js/search_match.ts";

test("normalize: lowercases, strips punctuation and Hebrew niqqud, collapses spaces", () => {
	assert.equal(normalize("  Moodle!!  "), "moodle");
	assert.equal(normalize("gr++"), "gr");
	assert.equal(normalize("שָׁלוֹם, עולם"), "שלום עולם");
	assert.equal(normalize('מדמ"ח'), "מדמ ח");
});

test("levenshtein basics", () => {
	assert.equal(levenshtein("moodle", "moodle"), 0);
	assert.equal(levenshtein("mooodle", "moodle"), 1);
	assert.equal(levenshtein("timerr", "timer"), 1);
	assert.equal(levenshtein("abc", "xyz"), 3);
});

test("fuzzyThreshold grows with length; none for very short", () => {
	assert.equal(fuzzyThreshold(2), 0);
	assert.equal(fuzzyThreshold(4), 1);
	assert.equal(fuzzyThreshold(6), 2);
	assert.equal(fuzzyThreshold(12), 3);
});

test("scoreToken: exact > prefix > substring > fuzzy > none", () => {
	assert.equal(scoreToken("moodle", ["moodle", "assignments"]), 4);
	assert.equal(scoreToken("mood", ["moodle"]), 3); // prefix
	assert.equal(scoreToken("dle", ["moodle"]), 2); // substring
	assert.equal(scoreToken("mooodle", ["moodle"]), 1); // fuzzy (dist 1)
	assert.equal(scoreToken("zzzz", ["moodle"]), 0); // none
});

test("scoreItem: English query matches a Hebrew item via its alias keywords", () => {
	const hay = "מטלות קרובות מודל moodle assignments homework";
	assert.ok(scoreItem("moodle", hay));
	assert.ok(scoreItem("assignments", hay));
	assert.equal(scoreItem("moodle", hay)!.fuzzy, false);
});

test("scoreItem: Hebrew query matches", () => {
	assert.ok(scoreItem("מודל", "מטלות מודל moodle"));
	assert.ok(scoreItem("מטלות", "מטלות מודל moodle"));
});

test("scoreItem: typo still matches, flagged fuzzy", () => {
	const r = scoreItem("mooodle", "מודל moodle assignments");
	assert.ok(r);
	assert.equal(r!.fuzzy, true);
	const r2 = scoreItem("timmer", "טיימר timer countdown");
	assert.ok(r2 && r2.fuzzy);
});

test("scoreItem: every query token must match, else null", () => {
	assert.equal(scoreItem("moodle zzzznope", "moodle assignments"), null);
	assert.equal(scoreItem("totallyunrelated", "moodle assignments"), null);
	assert.equal(scoreItem("", "moodle"), null);
});

test("scoreItem: multi-word query both tokens present", () => {
	assert.ok(scoreItem("recorded course", "חיפוש קורס מוקלט recorded course lecture"));
});
