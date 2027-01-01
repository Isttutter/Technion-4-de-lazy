// Learning profile: sanitize + preamble builder. All example data here is invented.
import {test} from "node:test";
import assert from "node:assert/strict";
import {buildPreamble, hasContent, sanitizeLearnProfile, LEARN_DEFAULT} from "../../src/js/learn_core.ts";

test("sanitize: keeps known fields, drops junk styles, clamps lang, strips control chars", () => {
	const p = sanitizeLearnProfile({
		field: "  מדעי המחשב\u0007 ",
		year: "שנה ב׳",
		styles: ["steps", "bogus", "examples", "steps"],
		lang: "klingon",
		inject: false,
		strengths: "x".repeat(500),
	});
	assert.equal(p.field, "מדעי המחשב");
	assert.deepEqual(p.styles, ["steps", "examples"]); // deduped, junk dropped
	assert.equal(p.lang, "he"); // unknown -> he
	assert.equal(p.inject, false);
	assert.equal(p.strengths.length, 200); // clamped
});

test("hasContent: false for empty/default, true once a field is set", () => {
	assert.equal(hasContent(LEARN_DEFAULT), false);
	assert.equal(hasContent(sanitizeLearnProfile({field: "פיזיקה"})), true);
});

test("buildPreamble: empty when injection off or nothing filled", () => {
	assert.equal(buildPreamble(null), "");
	assert.equal(buildPreamble({inject: true}), "");
	assert.equal(buildPreamble({field: "מתמטיקה", inject: false}), "");
});

test("buildPreamble: includes the filled fields and ends with a separator", () => {
	const text = buildPreamble({
		field: "מדעי המחשב",
		year: "שנה א׳",
		styles: ["examples"],
		goal: "להצליח במת״מ",
		inject: true,
	});
	assert.match(text, /מדעי המחשב/);
	assert.match(text, /שנה א׳/);
	assert.match(text, /דוגמאות/);
	assert.match(text, /להצליח במת״מ/);
	assert.ok(text.trimEnd().endsWith("---"));
});

test("buildPreamble: never leaks absent fields as empty labels", () => {
	const text = buildPreamble({field: "כימיה", inject: true});
	assert.doesNotMatch(text, /חזק\/ה ב: *\n/);
	assert.doesNotMatch(text, /מטרה: *\n/);
});
