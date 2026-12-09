// Adds a small "✨ סכם" button next to every presentation / PDF / Word file on Moodle.
// Clicking it opens the extension's slides page, which reads the file and sends it to the AI.
// Self-contained content script (no imports).
(async function () {
	if (window.top !== window.self) return;
	if (!/^moodle\d*\.technion\.ac\.il$/.test(location.hostname)) return;
	const {ai_helper} = (await chrome.storage.local.get({ai_helper: true})) as {ai_helper: boolean};
	if (!ai_helper) return;

	// PDFs, slides, Word, e-books, notebooks, text and code files, HTML and images.
	const FILE_RE =
		/\.(pdf|pptx?|docx|epub|ipynb|txt|md|csv|tex|py|c|h|cc|cpp|hpp|java|js|ts|m|r|sql|s|asm|v|vhd|html?|png|jpe?g|gif|webp)(?:$|[?#])/i;
	const ICON_RE = /\/(pdf|powerpoint|document|text|sourcecode|epub|html|image|markup)(?:[-_]\d+)?(?:$|[?/.])/i;
	// Moodle activities that are themselves reading material (book chapters, pages).
	const DOC_RE = /\/mod\/(book|page)\/view\.php\?.*id=/;
	const MARK = "tskSlides";

	function candidate(a: HTMLAnchorElement): boolean {
		if (a.dataset[MARK]) return false;
		let href: URL;
		try {
			href = new URL(a.href);
		} catch {
			return false;
		}
		if (href.hostname !== location.hostname) return false;
		if (href.pathname.includes("/pluginfile.php/")) return FILE_RE.test(href.pathname);
		if (DOC_RE.test(href.href)) return true;
		if (href.pathname.endsWith("/mod/resource/view.php")) {
			// Only resources whose icon says it's a PDF / slides / Word file.
			const box = a.closest(".activity, .activity-item, li, .modtype_resource") ?? a;
			const icon = box.querySelector<HTMLImageElement>("img.activityicon, img.iconlarge, img.icon, img");
			return !!icon && ICON_RE.test(icon.src);
		}
		return false;
	}

	function nameOf(a: HTMLAnchorElement): string {
		const label =
			a.querySelector(".instancename")?.firstChild?.textContent ??
			a.closest("[data-activityname]")?.getAttribute("data-activityname") ??
			a.textContent ??
			"";
		return label.replace(/\s+/g, " ").trim();
	}

	function addButton(a: HTMLAnchorElement) {
		a.dataset[MARK] = "1";
		const b = document.createElement("button");
		b.type = "button";
		b.className = "tsk-slides-btn";
		b.textContent = "✨ סכם";
		b.title = "סיכום הקובץ עם AI (Technion 4 de lazy)";
		b.addEventListener("click", (e) => {
			e.preventDefault();
			e.stopPropagation();
			void chrome.runtime.sendMessage({type: "tfdl_open_slides", url: a.href, title: nameOf(a)});
		});
		a.insertAdjacentElement("afterend", b);
	}

	const style = document.createElement("style");
	style.textContent = `.tsk-slides-btn{display:inline-flex;align-items:center;gap:4px;margin-inline-start:8px;padding:2px 10px;border:0;border-radius:999px;background:#ebf5ff;color:#0866ff;font:600 12.5px/1.8 system-ui,-apple-system,"Segoe UI",sans-serif;cursor:pointer;vertical-align:middle;white-space:nowrap}
.tsk-slides-btn:hover{background:#dbe9ff}
.tsk-course-btn{position:fixed;z-index:2147483000;bottom:16px;right:16px;border:0;border-radius:999px;padding:10px 16px;background:#0866ff;color:#fff;font:700 14px/1.4 system-ui,-apple-system,"Segoe UI",sans-serif;cursor:pointer;box-shadow:0 6px 18px rgb(0 0 0/25%)}
.tsk-course-btn:hover{background:#0059e6}
html[tplus="dm"] .tsk-slides-btn,[data-bs-theme="dark"] .tsk-slides-btn{background:#263951;color:#8ab4ff}`;
	(document.head ?? document.documentElement).appendChild(style);

	/* ---------- "🎓 אתר לימוד לכל הקורס" on a course page ---------- */
	type Item = {kind: "file" | "folder" | "panopto"; url: string; name: string; section: string};
	function sectionOf(el: Element): string {
		const sec = el.closest("li.section, .course-section, [data-for='section']");
		const name = sec?.querySelector(".sectionname, h3, .course-section-header h3")?.textContent ?? "";
		return name.replace(/\s+/g, " ").trim() || "כללי";
	}
	function collectCourse(): Item[] {
		const items: Item[] = [];
		const seen = new Set<string>();
		for (const a of Array.from(
			document.querySelectorAll<HTMLAnchorElement>(".course-content a[href], #region-main a[href]")
		)) {
			if (seen.has(a.href)) continue;
			let kind: Item["kind"] | null = null;
			// Folders first: their "✨ סכם את התיקייה" button marks them too.
			if (/\/mod\/folder\/view\.php/.test(a.href)) kind = "folder";
			else if (a.dataset[MARK] || (candidate(a) && (a.dataset[MARK] = "1"))) kind = "file";
			else if (/panopto\.eu\/Panopto\/Pages\/(Viewer|Embed)\.aspx\?.*id=/i.test(a.href)) kind = "panopto";
			if (!kind) continue;
			seen.add(a.href);
			items.push({kind, url: a.href, name: nameOf(a) || a.href.split("/").pop() || "", section: sectionOf(a)});
		}
		return items;
	}
	async function panoptoFolders(): Promise<{id: string; label: string}[]> {
		// Same course → Panopto folder table Technion++ uses for its "וידאו (פנופטו)" buttons.
		const num = /\b(\d{8})\b/.exec(`${document.title} ${document.querySelector("h1")?.textContent ?? ""}`)?.[1];
		if (!num) return [];
		const short = num.substring(1, 4) + num.substring(5, 8);
		const s = (await chrome.storage.local.get({videos_data: {}, videos_courses: []})) as {
			videos_data: Record<string, {l: string; t: number; vn?: string}[]>;
			videos_courses: string[][];
		};
		const match = s.videos_courses.find((item) => item.join(" ").includes(short));
		const data = match ? (s.videos_data[match[0]] ?? []) : [];
		return data.map((d, i) => ({
			id: d.l,
			label: d.vn ?? (d.t > 0 ? ["הרצאות", "תרגולים"][d.t - 1] : `וידאו ${i + 1}`),
		}));
	}
	if (/\/course\/view\.php/.test(location.pathname)) {
		const btn = document.createElement("button");
		btn.type = "button";
		btn.className = "tsk-course-btn";
		btn.textContent = "🎓 אתר לימוד לכל הקורס";
		btn.title = "מוריד את כל הקבצים וההקלטות ובונה מהם אתר לימוד עם AI (Technion 4 de lazy)";
		btn.addEventListener("click", async () => {
			const title = (document.querySelector("h1")?.textContent ?? document.title).replace(/\s+/g, " ").trim();
			void chrome.runtime.sendMessage({
				type: "tfdl_open_course",
				course: {title, url: location.href, items: collectCourse(), folders: await panoptoFolders()},
			});
		});
		document.documentElement.appendChild(btn);
	}

	function addFolderButton(a: HTMLAnchorElement) {
		a.dataset[MARK] = "1";
		const b = document.createElement("button");
		b.type = "button";
		b.className = "tsk-slides-btn";
		b.textContent = "✨ סכם את התיקייה";
		b.title = "כל הקבצים בתיקייה: סיכום, אתר לימוד או הורדה (Technion 4 de lazy)";
		b.addEventListener("click", (e) => {
			e.preventDefault();
			e.stopPropagation();
			const name = nameOf(a) || "תיקייה";
			void chrome.runtime.sendMessage({
				type: "tfdl_open_course",
				course: {
					title: name,
					url: a.href,
					items: [{kind: "folder", url: a.href, name, section: name}],
					folders: [],
				},
			});
		});
		a.insertAdjacentElement("afterend", b);
	}

	/* ---------- one button per course topic: summarize ALL the files in it together ---------- */
	function addSectionButtons() {
		for (const sec of Array.from(document.querySelectorAll<HTMLElement>("li.section, .course-section"))) {
			if (sec.dataset.tskSecSum) continue;
			// Moodle 4: a header bar to append to. Older layouts: only the topic title — put the button right after it.
			const bar = sec.querySelector<HTMLElement>(".course-section-header, .section-header");
			const header = bar ?? sec.querySelector<HTMLElement>(".sectionname, h3");
			if (!header) continue;
			const files = Array.from(sec.querySelectorAll<HTMLAnchorElement>("a[href]")).filter(
				(a) => a.dataset[MARK] === "1" || candidate(a)
			);
			const uniq = [...new Map(files.map((a) => [a.href, a])).values()];
			if (uniq.length < 2) continue; // a single file already has its own ✨ button
			sec.dataset.tskSecSum = "1";
			const b = document.createElement("button");
			b.type = "button";
			b.className = "tsk-slides-btn tsk-secsum-btn";
			b.textContent = `✨ סכם את כל הקבצים בנושא (${uniq.length})`;
			b.title = "מחלץ את הטקסט מכל הקבצים בנושא ושולח אותם יחד ל־AI כקובץ אחד (Technion 4 de lazy)";
			b.addEventListener("click", (e) => {
				e.preventDefault();
				e.stopPropagation();
				const course = (document.querySelector(".page-header-headings h1, h1")?.textContent ?? "")
					.replace(/\s+/g, " ")
					.trim();
				const topic = sectionOf(header);
				void chrome.runtime.sendMessage({
					type: "tfdl_open_slides_multi",
					title: course ? `${topic} — ${course}` : topic,
					files: uniq.slice(0, 40).map((a) => ({u: a.href, t: nameOf(a)})),
				});
			});
			if (bar) bar.appendChild(b);
			else header.insertAdjacentElement("afterend", b);
		}
	}

	const scan = () => {
		addSectionButtons();
		for (const a of Array.from(document.querySelectorAll<HTMLAnchorElement>("a[href]"))) {
			if (candidate(a)) addButton(a);
			else if (
				!a.dataset[MARK] &&
				/\/mod\/folder\/view\.php\?.*id=/.test(a.href) &&
				a.hostname === location.hostname
			)
				addFolderButton(a);
		}
	};

	/* ---------- on the material's own page (a PDF shown in Moodle, a book, a page, a folder) ---------- */
	const own = /\/mod\/(resource|book|page|folder)\/view\.php/.exec(location.pathname)?.[1];
	if (own) {
		const fab = document.createElement("button");
		fab.type = "button";
		fab.className = "tsk-course-btn";
		fab.textContent = own === "folder" ? "✨ סכם את כל התיקייה" : "✨ סכם את החומר הזה";
		fab.addEventListener("click", () => {
			const title = (document.querySelector("h1, h2")?.textContent ?? document.title).replace(/\s+/g, " ").trim();
			if (own === "folder") {
				void chrome.runtime.sendMessage({
					type: "tfdl_open_course",
					course: {
						title,
						url: location.href,
						items: [{kind: "folder", url: location.href, name: title, section: title}],
						folders: [],
					},
				});
			} else {
				void chrome.runtime.sendMessage({type: "tfdl_open_slides", url: location.href, title});
			}
		});
		document.documentElement.appendChild(fab);
	}
	scan();
	// Moodle 4 loads course sections lazily.
	let t = 0;
	new MutationObserver(() => {
		clearTimeout(t);
		t = window.setTimeout(scan, 300);
	}).observe(document.body, {childList: true, subtree: true});
})();
