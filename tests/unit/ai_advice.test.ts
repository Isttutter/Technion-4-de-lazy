// The AI-for-task advice must point only at real providers, so tapping one always sets a valid provider.
import {test} from "node:test";
import assert from "node:assert/strict";
import {AI_ADVICE, PROVIDER_KEYS} from "../../src/js/ai_shared.ts";

test("every advice entry targets a real provider and has task + why", () => {
	assert.ok(AI_ADVICE.length >= 5);
	for (const a of AI_ADVICE) {
		assert.ok(PROVIDER_KEYS.includes(a.to), `unknown provider: ${a.to}`);
		assert.ok(a.task.trim().length > 0);
		assert.ok(a.why.trim().length > 0);
	}
});

test("advice covers the main providers", () => {
	const targets = new Set(AI_ADVICE.map((a) => a.to));
	for (const p of ["claude", "gemini", "perplexity", "chatgpt"]) assert.ok(targets.has(p as never), `missing ${p}`);
});
