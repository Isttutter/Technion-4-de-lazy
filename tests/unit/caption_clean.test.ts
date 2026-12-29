// Caption cleaning: strip inline caption markup and decode HTML entities so Hebrew transcripts come out clean.
import {test} from "node:test";
import assert from "node:assert/strict";
import {cleanCaption} from "../../src/js/caption_clean.ts";

test("empty / nullish is safe", () => {
	assert.equal(cleanCaption(""), "");
	assert.equal(cleanCaption(undefined), "");
	assert.equal(cleanCaption(null), "");
});

test("plain Hebrew passes through untouched", () => {
	assert.equal(cleanCaption("שלום לכולם, היום נדבר על נגזרות"), "שלום לכולם, היום נדבר על נגזרות");
});

test("strips WebVTT inline tags and timestamps", () => {
	assert.equal(cleanCaption("<c>היום</c> נלמד"), "היום נלמד");
	assert.equal(cleanCaption("<00:00:02.480>אינטגרל<00:00:03.100>"), "אינטגרל");
	assert.equal(cleanCaption("<v מרצה>שלום</v>"), "שלום");
	assert.equal(cleanCaption("שורה<br>ראשונה"), "שורה ראשונה");
});

test("decodes named HTML entities", () => {
	assert.equal(cleanCaption("a &amp; b"), "a & b");
	assert.equal(cleanCaption("x &lt; y &gt; z"), "x < y > z");
	assert.equal(cleanCaption("it&#39;s &quot;good&quot;"), `it's "good"`);
	assert.equal(cleanCaption("a&nbsp;b"), "a b");
});

test("decodes numeric entities, including Hebrew code points", () => {
	// &#1513;&#1500;&#1493;&#1501; = שלום
	assert.equal(cleanCaption("&#1513;&#1500;&#1493;&#1501;"), "שלום");
	assert.equal(cleanCaption("&#x5e9;&#x5dc;&#x5d5;&#x5dd;"), "שלום");
});

test("decodes double-escaped entities", () => {
	assert.equal(cleanCaption("a &amp;#39; b"), "a ' b");
	assert.equal(cleanCaption("&amp;lt;"), "<");
});

test("collapses whitespace left by stripped tags", () => {
	assert.equal(cleanCaption("  <c>  היום   </c>  נלמד  "), "היום נלמד");
});

test("leaves an unknown entity alone rather than mangling it", () => {
	assert.equal(cleanCaption("Q&A session"), "Q&A session");
	assert.equal(cleanCaption("fish &chips;"), "fish &chips;");
});
