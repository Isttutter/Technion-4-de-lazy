// One optional "next step" suggestion after a finished workflow (extension pages only; styles in slides.css).
// It answers "what now?": one sentence and at most a few buttons. A button only navigates, opens, focuses or fills
// the page; nothing consequential (sending, saving, sharing with an AI) happens without the user's own click on that
// action's real control. Dismiss with ✕ or Escape. Announced politely to screen readers.

export type NextAction = {label: string; run?: () => void; href?: string};

const BOX_ID = "tsk-next";

function box(): HTMLElement {
	let el = document.getElementById(BOX_ID);
	if (el) return el;
	el = document.createElement("div");
	el.id = BOX_ID;
	el.className = "tsk-next";
	el.setAttribute("role", "status");
	el.setAttribute("aria-live", "polite");
	el.hidden = true;
	el.addEventListener("keydown", (e) => {
		if (e.key === "Escape") hideNext();
	});
	const anchor = document.getElementById("msg");
	if (anchor?.parentNode) anchor.after(el);
	else (document.querySelector("main") ?? document.body).append(el);
	return el;
}

export function hideNext() {
	const el = document.getElementById(BOX_ID);
	if (el) {
		el.hidden = true;
		el.replaceChildren();
	}
}

/** Shows `text` (plain text, never HTML) and optional actions. Replaces any previous suggestion. */
export function showNext(text: string, actions: NextAction[] = []) {
	const el = box();
	const p = document.createElement("p");
	const b = document.createElement("b");
	b.textContent = "הצעד הבא: ";
	p.append(b, text);
	const row = document.createElement("div");
	row.className = "sl-row";
	for (const a of actions) {
		let c: HTMLElement;
		if (a.href) {
			const link = document.createElement("a");
			link.href = a.href;
			link.target = "_blank";
			link.rel = "noopener noreferrer";
			link.textContent = `${a.label} (נפתח בלשונית חדשה)`;
			c = link;
		} else {
			const btn = document.createElement("button");
			btn.type = "button";
			btn.textContent = a.label;
			btn.addEventListener("click", () => {
				hideNext();
				a.run?.();
			});
			c = btn;
		}
		c.classList.add("sl-btn");
		row.append(c);
	}
	const x = document.createElement("button");
	x.type = "button";
	x.className = "tsk-next-x";
	x.textContent = "✕";
	x.setAttribute("aria-label", "סגירת ההצעה");
	x.addEventListener("click", hideNext);
	el.replaceChildren(x, p, ...(actions.length ? [row] : []));
	el.hidden = false;
}
