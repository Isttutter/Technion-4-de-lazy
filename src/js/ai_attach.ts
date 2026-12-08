// Runs on claude.ai / chatgpt.com. When the extension's slides page opened this tab to summarize a file,
// it asks that page for the file and attaches it to the chat box, so the user only has to press send.
// Self-contained content script (no imports).
(async function () {
	if (window.top !== window.self) return;

	type Pending = {files: {name: string; mime: string; b64: string}[]} | null;
	// The slides page registers this tab right after opening it, so ask a few times before giving up.
	// Extension pages (slides, course) answer "tsk_attach_get"; the service worker answers "tsk_attach_get_bg" for
	// files sent from content scripts (Panopto, the AI panel, Outlook).
	const ask = async (type: string): Promise<Pending> => {
		try {
			return ((await chrome.runtime.sendMessage({type})) as Pending) ?? null;
		} catch {
			return null;
		}
	};
	let pending: Pending = null;
	for (let i = 0; i < 8 && !pending; i++) {
		pending = (await ask("tsk_attach_get")) ?? (await ask("tsk_attach_get_bg"));
		if (!pending) await new Promise((r) => setTimeout(r, 400));
	}
	if (!pending?.files?.length) return;

	const files = pending.files.map((f) => {
		const bin = atob(f.b64);
		const bytes = new Uint8Array(bin.length);
		for (let i = 0; i < bin.length; i++) bytes[i] = bin.charCodeAt(i);
		return new File([bytes], f.name, {type: f.mime});
	});
	const file = files[0];
	const names = files.map((f) => f.name).join(", ");

	const sleep = (ms: number) => new Promise((r) => setTimeout(r, ms));

	function toast(text: string, ok: boolean) {
		const el = document.createElement("div");
		el.textContent = text;
		el.style.cssText = `position:fixed;z-index:2147483647;top:16px;left:50%;transform:translateX(-50%);max-width:90vw;padding:10px 16px;border-radius:10px;font:600 14px/1.5 system-ui,-apple-system,"Segoe UI",sans-serif;direction:rtl;box-shadow:0 8px 24px rgb(0 0 0/25%);color:#fff;background:${ok ? "#0866ff" : "#e41e3f"}`;
		document.documentElement.appendChild(el);
		setTimeout(() => el.remove(), ok ? 6000 : 12000);
	}

	function viaInput(): boolean {
		const inputs = Array.from(document.querySelectorAll<HTMLInputElement>("input[type=file]"));
		const input = inputs.find((i) => !i.disabled) ?? null;
		if (!input) return false;
		const dt = new DataTransfer();
		for (const f of files) dt.items.add(f);
		input.files = dt.files;
		input.dispatchEvent(new Event("input", {bubbles: true}));
		input.dispatchEvent(new Event("change", {bubbles: true}));
		return true;
	}

	function viaDrop(): boolean {
		const box = document.querySelector<HTMLElement>(
			"div[contenteditable=true], .ProseMirror, textarea, #prompt-textarea"
		);
		if (!box) return false;
		const dt = new DataTransfer();
		for (const f of files) dt.items.add(f);
		for (const type of ["dragenter", "dragover", "drop"]) {
			box.dispatchEvent(new DragEvent(type, {bubbles: true, cancelable: true, dataTransfer: dt}));
		}
		return true;
	}

	function fallbackDownload() {
		for (const f of files) {
			const url = URL.createObjectURL(f);
			const a = document.createElement("a");
			a.href = url;
			a.download = f.name;
			document.documentElement.appendChild(a);
			a.click();
			a.remove();
			setTimeout(() => URL.revokeObjectURL(url), 30000);
		}
	}

	// The chat UI is a single-page app; wait until its composer exists.
	for (let i = 0; i < 40; i++) {
		if (document.querySelector("input[type=file], div[contenteditable=true], #prompt-textarea")) break;
		await sleep(250);
	}
	await sleep(600);

	// Count visible mentions of the file name outside the text box, before and after attaching,
	// to tell whether the app really shows the attachment (the prompt itself mentions the title).
	const stem = file.name.replace(/\.[^.]+$/, "").slice(0, 18);
	const mentions = () =>
		Array.from(document.body.querySelectorAll<HTMLElement>("*")).filter(
			(el) =>
				el.children.length === 0 &&
				(el.textContent ?? "").includes(stem) &&
				!el.closest("[contenteditable=true], textarea") &&
				el.getBoundingClientRect().width > 0
		).length;
	const before = mentions();
	const done = viaInput() || viaDrop();
	let attached = false;
	for (let i = 0; done && i < 16 && !attached; i++) {
		await sleep(250);
		attached = mentions() > before;
	}
	void chrome.runtime.sendMessage({type: "tsk_attach_done", ok: attached}).catch(() => undefined);
	if (attached) {
		toast(`📎 צורף לצ'אט: ${names} — בדוק את ההוראה ולחץ שלח`, true);
	} else {
		fallbackDownload();
		toast(`לא הצלחתי לצרף אוטומטית. הקבצים ירדו (${names}) — גרור אותם לחלון הצ'אט ושלח.`, false);
	}
})();
