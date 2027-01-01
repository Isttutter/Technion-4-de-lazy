// One-shot countdown timer: pure helpers (formatting, clamping, remaining, done).
import {test} from "node:test";
import assert from "node:assert/strict";
import {
	type TimerState,
	MAX_MIN,
	TIMER_DEFAULT,
	clampMinutes,
	fmtClock,
	isDone,
	remaining,
} from "../../src/js/timer.ts";

test("fmtClock: MM:SS under an hour, H:MM:SS at/over an hour, never negative", () => {
	assert.equal(fmtClock(0), "00:00");
	assert.equal(fmtClock(5000), "00:05");
	assert.equal(fmtClock(65_000), "01:05");
	assert.equal(fmtClock(600_000), "10:00");
	assert.equal(fmtClock(3_600_000), "1:00:00");
	assert.equal(fmtClock(3_725_000), "1:02:05");
	assert.equal(fmtClock(-5000), "00:00");
});

test("clampMinutes: clamps to [1, MAX_MIN] and returns ms; junk -> 10 min", () => {
	assert.equal(clampMinutes(10), 10 * 60_000);
	assert.equal(clampMinutes("25"), 25 * 60_000);
	assert.equal(clampMinutes(0), 1 * 60_000);
	assert.equal(clampMinutes(-3), 1 * 60_000);
	assert.equal(clampMinutes(99999), MAX_MIN * 60_000);
	assert.equal(clampMinutes("abc"), 10 * 60_000);
});

const t = (over: Partial<TimerState> = {}): TimerState => ({...TIMER_DEFAULT, ...over});

test("remaining: counts down from endsAt while running, else the paused remainder", () => {
	const now = 1_000_000;
	assert.equal(remaining(t({running: true, endsAt: now + 30_000}), now), 30_000);
	assert.equal(remaining(t({running: true, endsAt: now - 5_000}), now), 0); // never negative
	assert.equal(remaining(t({running: false, remainingMs: 42_000}), now), 42_000);
});

test("isDone: only while running and past endsAt", () => {
	const now = 2_000_000;
	assert.equal(isDone(t({running: true, endsAt: now - 1}), now), true);
	assert.equal(isDone(t({running: true, endsAt: now + 1}), now), false);
	assert.equal(isDone(t({running: false, endsAt: now - 1}), now), false);
});
