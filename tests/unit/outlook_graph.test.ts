// Unit tests for the draft-only Outlook (Microsoft Graph) client. No network: auth window, fetch and storage are fakes.
// Run: npm test   (node --test, Node 22.18+ / 23.6+ strips the TypeScript types itself)
import {test} from "node:test";
import assert from "node:assert/strict";
import {
	OutlookClient,
	DraftOnlyError,
	ReconnectError,
	SCOPES,
	WrongTenantError,
	assertDraftOnly,
	assertNoSendScope,
	buildAuthUrl,
	configProblem,
	messageIdFromOutlookUrl,
	parseAddresses,
	parseRedirect,
	pkceChallenge,
	safeWebLink,
	type Account,
	type Tokens,
} from "../../src/js/outlook_graph.ts";

const CFG = {clientId: "00000000-1111-2222-3333-444444444444", tenant: "common"};
const REDIRECT = "https://abcdefghijklmnop.chromiumapp.org/";
const MSG_ID = "AAMkAGI2TG93AAA=";

const b64url = (s: string) => Buffer.from(s).toString("base64url");
const idToken = (claims: Record<string, string>) => `${b64url("{}")}.${b64url(JSON.stringify(claims))}.sig`;

// Fake organizations and students. Not real tenants, people or addresses.
const UNI = "11111111-2222-4333-8444-555555555555";
const OTHER_ORG = "99999999-8888-4777-8666-555555555555";
type Student = {oid: string; tid: string; name: string; mail: string};
const ALICE: Student = {oid: "oid-alice", tid: UNI, name: "Student A", mail: "a@campus.example.test"};
const BOB: Student = {oid: "oid-bob", tid: UNI, name: "Student B", mail: "b@campus.example.test"};
const OUTSIDER: Student = {oid: "oid-out", tid: OTHER_ORG, name: "Outsider", mail: "x@other.example.test"};

type Call = {method: string; url: string; body?: string; headers: Record<string, string>};

/** A fake Microsoft: the auth window approves (or not), the token endpoint and Graph answer from `graph`. */
function harness(
	opts: {
		approve?: boolean;
		graph?: (c: Call) => {status: number; json: unknown};
		now?: () => number;
		tenant?: string;
		silentOk?: boolean;
	} = {}
) {
	/** Who is at the Microsoft sign-in window (the browser's Microsoft session). */
	let student: Student = ALICE;
	/** Which student each issued access token belongs to. */
	const owner = new Map<string, Student>();
	const calls: Call[] = [];
	const authUrls: string[] = [];
	let tokens: Tokens | null = null;
	let account: Account | null = null;
	let refreshOk = true;
	const json = (status: number, j: unknown) =>
		new Response(JSON.stringify(j), {status, headers: {"Content-Type": "application/json"}});
	const client = new OutlookClient({
		config: {...CFG, tenant: opts.tenant ?? CFG.tenant},
		redirectUri: REDIRECT,
		now: opts.now,
		launchAuth: async (url, interactive) => {
			authUrls.push(url);
			const q = new URL(url).searchParams;
			if (opts.approve === false || (!interactive && !opts.silentOk)) throw new Error("user closed the window");
			return `${REDIRECT}?code=CODE123&state=${q.get("state")}#nonce=${q.get("nonce")}`;
		},
		fetch: (async (input: string | URL | Request, init?: RequestInit) => {
			const url = String(input);
			const headers = (init?.headers ?? {}) as Record<string, string>;
			const call = {method: init?.method ?? "GET", url, body: init?.body?.toString(), headers};
			calls.push(call);
			if (url.includes("/oauth2/v2.0/token")) {
				const p = new URLSearchParams(String(init?.body));
				if (p.get("grant_type") === "refresh_token" && !refreshOk) return json(400, {error: "invalid_grant"});
				const lastAuth = new URL(authUrls[authUrls.length - 1] ?? "https://x/?nonce=").searchParams;
				// A refresh token keeps its original owner; a code belongs to whoever signed in.
				const who =
					p.get("grant_type") === "refresh_token"
						? (owner.get(p.get("refresh_token") ?? "") ?? student)
						: student;
				const at = `AT-${who.oid}-${calls.length}`;
				owner.set(at, who);
				owner.set(`RT-${who.oid}`, who);
				return json(200, {
					access_token: at,
					refresh_token: `RT-${who.oid}`,
					expires_in: 3600,
					id_token: idToken({nonce: lastAuth.get("nonce") ?? "", oid: who.oid, tid: who.tid}),
				});
			}
			// /me answers as the student who owns the bearer token, like Graph does.
			const bearer = String(headers.Authorization ?? "").replace(/^Bearer /, "");
			if (new URL(url).pathname === "/v1.0/me" && owner.has(bearer)) {
				const who = owner.get(bearer)!;
				return json(200, {displayName: who.name, mail: who.mail});
			}
			const r = opts.graph?.(call) ?? {status: 200, json: {}};
			return json(r.status, r.json);
		}) as typeof fetch,
		store: {
			getTokens: async () => tokens,
			setTokens: async (t) => void (tokens = t),
			getAccount: async () => account,
			setAccount: async (a) => void (account = a),
		},
	});
	return {
		client,
		calls,
		authUrls,
		get tokens() {
			return tokens;
		},
		set tokens(t: Tokens | null) {
			tokens = t;
		},
		get account() {
			return account;
		},
		failRefresh() {
			refreshOk = false;
		},
		signInAs(s: Student) {
			student = s;
		},
		ownerOf(token: string | undefined) {
			return owner.get(token ?? "");
		},
	};
}

const graphOk = (c: Call) => {
	const path = new URL(c.url).pathname;
	if (path === "/v1.0/me") return {status: 200, json: {displayName: "Test Student", mail: "student@example.test"}};
	if (path.endsWith("/createReply"))
		return {status: 201, json: {id: "DRAFT1", webLink: "https://outlook.office.com/mail/drafts/id/DRAFT1"}};
	if (path === "/v1.0/me/messages" && c.method === "POST")
		return {status: 201, json: {id: "DRAFT2", webLink: "https://evil.example/phish"}};
	if (path.startsWith("/v1.0/me/messages/"))
		return {
			status: 200,
			json: {
				id: MSG_ID,
				subject: "שאלה על התרגיל",
				from: {emailAddress: {name: "Lecturer", address: "lecturer@example.test"}},
				body: {contentType: "text", content: "<script>alert(1)</script> שלום"},
				webLink: "https://outlook.office.com/mail/inbox/id/x",
			},
		};
	if (path.endsWith("/inbox/messages")) return {status: 200, json: {value: [{id: "A", subject: "s1"}]}};
	return {status: 404, json: {error: {code: "NotFound", message: "nope"}}};
};

/* ---------- configuration ---------- */

test("unconfigured or malformed config is reported and the client refuses to start", () => {
	assert.equal(configProblem({clientId: "", tenant: "common"}), "not_configured");
	assert.equal(configProblem(null), "not_configured");
	assert.equal(configProblem({clientId: "YOUR-CLIENT-ID", tenant: "common"}), "bad_client_id");
	assert.equal(configProblem({clientId: CFG.clientId, tenant: "bad tenant!"}), "bad_tenant");
	assert.equal(configProblem(CFG), null);
	assert.equal(configProblem({clientId: CFG.clientId, tenant: "technion.ac.il"}), null);
	assert.throws(() => new OutlookClient({config: {clientId: "", tenant: "common"}} as never), /not_configured/);
});

/* ---------- no send, ever ---------- */

test("requested scopes never include Mail.Send", () => {
	assert.ok(!SCOPES.some((s) => /send/i.test(s)));
	assert.throws(() => assertNoSendScope(["Mail.ReadWrite", "Mail.Send"]), DraftOnlyError);
	const url = buildAuthUrl(CFG, REDIRECT, {state: "s", nonce: "n", challenge: "c"});
	assert.ok(!/send/i.test(new URL(url).searchParams.get("scope") ?? ""));
});

test("the guard rejects every send / forward / delete path and anything off the allowlist", () => {
	const G = "https://graph.microsoft.com/v1.0";
	for (const [m, p] of [
		["POST", "/me/sendMail"],
		["POST", `/me/messages/${MSG_ID}/send`],
		["POST", `/me/messages/${MSG_ID}/reply`],
		["POST", `/me/messages/${MSG_ID}/replyAll`],
		["POST", `/me/messages/${MSG_ID}/forward`],
		["POST", `/me/messages/${MSG_ID}/createForward`],
		["POST", `/me/messages/${MSG_ID}/move`],
		["PATCH", `/me/messages/${MSG_ID}`],
		["DELETE", `/me/messages/${MSG_ID}`],
		["GET", "/users/someone@example.test/messages"],
		["GET", "/me/mailFolders/drafts/messages"],
	])
		assert.throws(() => assertDraftOnly(m, G + p), DraftOnlyError, `${m} ${p}`);
	assert.throws(() => assertDraftOnly("GET", "https://evil.example/v1.0/me"), DraftOnlyError);
	assert.throws(() => assertDraftOnly("GET", "https://graph.microsoft.com/beta/me"), DraftOnlyError);
	for (const [m, p] of [
		["GET", "/me"],
		["GET", "/me/mailFolders/inbox/messages?$top=5"],
		["GET", `/me/messages/${encodeURIComponent(MSG_ID)}?$select=id`],
		["POST", "/me/messages"],
		["POST", `/me/messages/${encodeURIComponent(MSG_ID)}/createReply`],
		["POST", `/me/messages/${encodeURIComponent(MSG_ID)}/createReplyAll`],
	])
		assert.doesNotThrow(() => assertDraftOnly(m, G + p), `${m} ${p}`);
});

test("client.request refuses a send endpoint before any network call", async () => {
	const h = harness({graph: graphOk});
	await h.client.connect();
	const before = h.calls.length;
	await assert.rejects(h.client.request("POST", "/me/sendMail", {message: {}}), DraftOnlyError);
	await assert.rejects(h.client.request("POST", `/me/messages/${MSG_ID}/send`), DraftOnlyError);
	assert.equal(h.calls.length, before);
});

/* ---------- consent and authorization ---------- */

test("connect uses PKCE (S256), state and nonce, then stores tokens and the account", async () => {
	const h = harness({graph: graphOk});
	const acc = await h.client.connect();
	assert.deepEqual(acc, {name: ALICE.name, email: ALICE.mail, oid: ALICE.oid, tid: ALICE.tid});
	const q = new URL(h.authUrls[0]).searchParams;
	assert.equal(q.get("response_type"), "code");
	assert.equal(q.get("code_challenge_method"), "S256");
	assert.ok((q.get("code_challenge") ?? "").length >= 43);
	assert.ok(q.get("state") && q.get("nonce"));
	assert.equal(q.get("prompt"), "select_account");
	const tokenCall = h.calls.find((c) => c.url.includes("/token"))!;
	const body = new URLSearchParams(tokenCall.body);
	assert.equal(body.get("grant_type"), "authorization_code");
	assert.ok(!body.has("client_secret"), "no client secret in a browser extension");
	assert.equal(await pkceChallenge(body.get("code_verifier")!), q.get("code_challenge"));
	assert.ok(h.tokens?.access);
});

test("cancelled consent stores nothing", async () => {
	const h = harness({approve: false, graph: graphOk});
	await assert.rejects(h.client.connect(), /auth_cancelled/);
	assert.equal(h.tokens, null);
	assert.equal(h.account, null);
});

test("redirect parsing rejects a wrong state, a provider error and a foreign origin", () => {
	assert.throws(() => parseRedirect(`${REDIRECT}?code=x&state=evil`, REDIRECT, "good"), /state_mismatch/);
	assert.throws(
		() => parseRedirect(`${REDIRECT}?error=access_denied&state=good`, REDIRECT, "good"),
		/auth_access_denied/
	);
	assert.throws(() => parseRedirect("https://evil.example/?code=x&state=good", REDIRECT, "good"), /bad_redirect/);
	assert.equal(parseRedirect(`${REDIRECT}?code=x&state=good`, REDIRECT, "good"), "x");
});

/* ---------- explicit read ---------- */

test("nothing is read until a read method is called; the list carries no bodies", async () => {
	const h = harness({graph: graphOk});
	await h.client.connect();
	assert.ok(!h.calls.some((c) => c.url.includes("/messages")), "connect must not touch the mailbox");
	await h.client.listRecent(50);
	const list = h.calls.find((c) => c.url.includes("/inbox/messages"))!;
	const sel = new URL(list.url).searchParams.get("$select") ?? "";
	assert.ok(!/body/i.test(sel), "the picker list must not fetch bodies");
	assert.equal(new URL(list.url).searchParams.get("$top"), "25", "capped");
	const m = await h.client.getMessage(MSG_ID);
	const get = h.calls[h.calls.length - 1];
	assert.match(get.headers.Prefer, /body-content-type="text"/);
	assert.equal(m.body, "<script>alert(1)</script> שלום", "returned as data; the page renders it as text");
});

/* ---------- edit before create, success ---------- */

test("a reply draft carries exactly the edited text, via createReply only", async () => {
	const h = harness({graph: graphOk});
	await h.client.connect();
	const edited = "שלום,\nתודה על התשובה.\n[שם]";
	const r = await h.client.createReplyDraft(MSG_ID, edited);
	const c = h.calls[h.calls.length - 1];
	assert.equal(c.method, "POST");
	assert.match(new URL(c.url).pathname, /\/createReply$/);
	assert.deepEqual(JSON.parse(c.body!), {message: {body: {contentType: "Text", content: edited}}});
	assert.deepEqual(r, {id: "DRAFT1", webLink: "https://outlook.office.com/mail/drafts/id/DRAFT1"});
	assert.ok(!h.calls.some((x) => /send/i.test(new URL(x.url).pathname)));
});

test("a new draft is POST /me/messages with the edited fields; a non-Outlook webLink is dropped", async () => {
	const h = harness({graph: graphOk});
	await h.client.connect();
	const r = await h.client.createNewDraft({to: ["a@example.test"], subject: "נושא", text: "גוף"});
	const c = h.calls[h.calls.length - 1];
	assert.equal(new URL(c.url).pathname, "/v1.0/me/messages");
	const b = JSON.parse(c.body!);
	assert.equal(b.subject, "נושא");
	assert.equal(b.body.content, "גוף");
	assert.deepEqual(b.toRecipients, [{emailAddress: {address: "a@example.test"}}]);
	assert.equal(r.webLink, "", "evil.example link must not be offered");
});

/* ---------- expiry, revocation, disconnect ---------- */

test("an expired token is refreshed before the call", async () => {
	let t = 1_000_000;
	const h = harness({graph: graphOk, now: () => t});
	await h.client.connect();
	t += 2 * 3600 * 1000;
	await h.client.listRecent();
	const tokenCalls = h.calls.filter((c) => c.url.includes("/token"));
	assert.equal(new URLSearchParams(tokenCalls[tokenCalls.length - 1].body).get("grant_type"), "refresh_token");
});

test("when refresh and silent sign-in fail, tokens are cleared and ReconnectError is thrown", async () => {
	let t = 1_000_000;
	const h = harness({graph: graphOk, now: () => t});
	await h.client.connect();
	h.failRefresh();
	t += 2 * 3600 * 1000;
	await assert.rejects(h.client.listRecent(), ReconnectError);
	assert.equal(h.tokens, null);
	const silent = new URL(h.authUrls[h.authUrls.length - 1]).searchParams;
	assert.equal(silent.get("prompt"), "none", "silent attempt never shows UI");
});

test("a 401 (revoked consent) after a forced refresh clears tokens", async () => {
	const h = harness({
		graph: (c) =>
			c.url.endsWith("/me?$select=displayName,mail,userPrincipalName") ? graphOk(c) : {status: 401, json: {}},
	});
	await h.client.connect();
	await assert.rejects(h.client.listRecent(), ReconnectError);
	assert.equal(h.tokens, null);
});

test("disconnect forgets tokens and account; later calls need a reconnect", async () => {
	const h = harness({graph: graphOk});
	await h.client.connect();
	await h.client.disconnect();
	assert.equal(h.tokens, null);
	assert.equal(h.account, null);
	await assert.rejects(h.client.getMessage(MSG_ID), ReconnectError);
});

/* ---------- helpers ---------- */

test("message id from an Outlook address; other hosts ignored", () => {
	const id = "AAQkADAwATM0MDAAMS1iNmIyLTBjNzctMDACLTAwCgAQAJ3x";
	assert.equal(messageIdFromOutlookUrl(`https://outlook.office.com/mail/inbox/id/${encodeURIComponent(id)}`), id);
	assert.equal(messageIdFromOutlookUrl(`https://outlook.cloud.microsoft/mail/id/${id}`), id);
	assert.equal(messageIdFromOutlookUrl(`https://evil.example/mail/inbox/id/${id}`), null);
	assert.equal(messageIdFromOutlookUrl("https://outlook.office.com/mail/inbox"), null);
	assert.equal(messageIdFromOutlookUrl("not a url"), null);
});

test("safeWebLink and parseAddresses", () => {
	assert.equal(safeWebLink("javascript:alert(1)"), "");
	assert.equal(safeWebLink("http://outlook.office.com/x"), "");
	assert.equal(safeWebLink("https://outlook.live.com/mail/x"), "https://outlook.live.com/mail/x");
	assert.deepEqual(parseAddresses("a@b.co; c@d.org , bad"), {ok: ["a@b.co", "c@d.org"], bad: ["bad"]});
});

/* ---------- each student signs in with their own account ---------- */

test("two students on one browser: each session is the student's own, /me only", async () => {
	const h = harness({graph: graphOk, tenant: UNI});
	const a = await h.client.connect();
	assert.equal(a.email, ALICE.mail);
	assert.equal(a.oid, ALICE.oid);
	await h.client.listRecent();
	await h.client.disconnect();

	h.signInAs(BOB);
	const b = await h.client.connect();
	assert.equal(b.email, BOB.mail);
	assert.equal(h.ownerOf(h.tokens?.access)?.oid, BOB.oid, "stored token belongs to B");
	await h.client.getMessage(MSG_ID);
	await h.client.createReplyDraft(MSG_ID, "תשובה של B");

	const graph = h.calls.filter((c) => c.url.startsWith("https://graph.microsoft.com/"));
	for (const c of graph) assert.match(new URL(c.url).pathname, /^\/v1\.0\/me(\/|$)/, `only /me: ${c.url}`);
	const afterB = graph.slice(graph.findIndex((c) => h.ownerOf(c.headers.Authorization?.slice(7))?.oid === BOB.oid));
	assert.ok(afterB.length >= 3);
	for (const c of afterB)
		assert.equal(h.ownerOf(c.headers.Authorization?.slice(7))?.oid, BOB.oid, "B's calls never use A's token");
});

test("a new sign-in replaces the previous student's session even without disconnect", async () => {
	const h = harness({graph: graphOk, tenant: UNI});
	await h.client.connect();
	h.signInAs(BOB);
	await h.client.connect();
	assert.equal(h.account?.oid, BOB.oid);
	assert.equal(h.ownerOf(h.tokens?.access)?.oid, BOB.oid);
});

test("a failed sign-in by a second student leaves no session of the first", async () => {
	const h = harness({graph: graphOk, tenant: UNI});
	await h.client.connect();
	h.signInAs(OUTSIDER);
	await assert.rejects(h.client.connect(), WrongTenantError);
	assert.equal(h.tokens, null, "A's tokens were dropped before B's attempt");
	assert.equal(h.account, null);
});

test("an account from another organization is refused and nothing is stored", async () => {
	const h = harness({graph: graphOk, tenant: UNI});
	h.signInAs(OUTSIDER);
	await assert.rejects(h.client.connect(), WrongTenantError);
	assert.equal(h.tokens, null);
	assert.ok(!h.calls.some((c) => c.url.startsWith("https://graph.microsoft.com/")), "no Graph call as outsider");
	assert.match(h.authUrls[0], new RegExp(`login\\.microsoftonline\\.com/${UNI}/oauth2`), "tenant authority");
});

test("silent re-sign-in as a different student is refused and clears the session", async () => {
	let t = 1_000_000;
	const h = harness({graph: graphOk, tenant: UNI, silentOk: true, now: () => t});
	await h.client.connect();
	h.failRefresh();
	h.signInAs(BOB); // the browser's Microsoft session switched to another student
	t += 2 * 3600 * 1000;
	await assert.rejects(h.client.listRecent(), ReconnectError);
	assert.equal(h.tokens, null);
	assert.equal(h.account, null);
	assert.ok(!h.calls.some((c) => h.ownerOf(c.headers.Authorization?.slice(7))?.oid === BOB.oid), "never used B");
});

test("a refreshed token keeps the original student", async () => {
	let t = 1_000_000;
	const h = harness({graph: graphOk, tenant: UNI, now: () => t});
	await h.client.connect();
	t += 2 * 3600 * 1000;
	await h.client.listRecent();
	assert.equal(h.tokens?.oid, ALICE.oid);
	assert.equal(h.ownerOf(h.tokens?.access)?.oid, ALICE.oid);
});
