// Outlook drafts through Microsoft Graph: connect (OAuth 2.0 authorization code + PKCE), read ONE message the user
// picked, and save a reply or a new email as a DRAFT. This module never sends email:
//  - the requested scopes never include Mail.Send (assertNoSendScope),
//  - every Graph call goes through assertDraftOnly, an allowlist of the few endpoints below; anything else — sendMail,
//    /send, forward, delete, PATCH, moves — throws DraftOnlyError before a request is made.
// It has no chrome.* dependency (auth window, fetch, storage and clock are injected), so tests run it in Node.

export const GRAPH = "https://graph.microsoft.com/v1.0";
/** Delegated scopes. Mail.ReadWrite covers reading the chosen message and saving drafts; there is no read-only way
 * to create a draft. offline_access gives a refresh token (kept in session memory only). Never Mail.Send. */
export const SCOPES = ["openid", "profile", "offline_access", "User.Read", "Mail.ReadWrite"] as const;
/** Outlook on the web hosts a draft's webLink may point to. */
const OUTLOOK_HOSTS = /^(outlook\.office\.com|outlook\.office365\.com|outlook\.live\.com|outlook\.cloud\.microsoft)$/i;

export type OutlookConfig = {clientId: string; tenant: string};
/** oid/tid identify the student the tokens belong to (from the id_token), so sessions never mix between accounts. */
export type Tokens = {access: string; refresh?: string; expiresAt: number; oid?: string; tid?: string};
export type Account = {name: string; email: string; oid?: string; tid?: string};
export type Person = {name: string; address: string};
export type MessageSummary = {id: string; subject: string; from: Person; received: string};
export type Message = MessageSummary & {to: Person[]; cc: Person[]; body: string; webLink: string};
export type DraftResult = {id: string; webLink: string};

export class DraftOnlyError extends Error {
	constructor(what: string) {
		super(`Blocked: ${what}. This feature only reads the email you choose and saves drafts; it never sends.`);
		this.name = "DraftOnlyError";
	}
}
/** The user must sign in again (no token, expired refresh token, revoked consent). */
export class ReconnectError extends Error {
	constructor(msg = "reconnect needed") {
		super(msg);
		this.name = "ReconnectError";
	}
}
/** The account signed in belongs to another organization than the one this build is restricted to. */
export class WrongTenantError extends Error {
	constructor() {
		super("wrong_tenant");
		this.name = "WrongTenantError";
	}
}
export class GraphError extends Error {
	status: number;
	code: string;
	constructor(status: number, code: string, msg: string) {
		super(msg);
		this.name = "GraphError";
		this.status = status;
		this.code = code;
	}
}

/* ---------------- configuration ---------------- */

const GUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
/** Why the build's Outlook config can't be used, or null when it can. */
export function configProblem(cfg: Partial<OutlookConfig> | null | undefined): string | null {
	if (!cfg?.clientId) return "not_configured";
	if (!GUID.test(cfg.clientId)) return "bad_client_id";
	const t = cfg.tenant ?? "";
	if (!(["common", "organizations", "consumers"].includes(t) || GUID.test(t) || /^[a-z0-9.-]+\.[a-z]{2,}$/i.test(t)))
		return "bad_tenant";
	return null;
}

export function assertNoSendScope(scopes: readonly string[]): void {
	if (scopes.some((s) => /mail\.send/i.test(s))) throw new DraftOnlyError("the Mail.Send scope");
}

/* ---------------- draft-only request guard ---------------- */

const ID = "[A-Za-z0-9%_.~-]+"; // a URL-encoded Graph id
const ALLOWED: {method: string; path: RegExp}[] = [
	{method: "GET", path: /^\/me$/},
	{method: "GET", path: /^\/me\/mailFolders\/inbox\/messages$/},
	{method: "GET", path: new RegExp(`^/me/messages/${ID}$`)},
	{method: "POST", path: /^\/me\/messages$/}, // a new message is created as a draft in Drafts
	{method: "POST", path: new RegExp(`^/me/messages/${ID}/(createReply|createReplyAll)$`)},
];

/** Throws unless (method, url) is one of the draft-only endpoints. Checked before every request. */
export function assertDraftOnly(method: string, url: string): void {
	let u: URL;
	try {
		u = new URL(url);
	} catch {
		throw new DraftOnlyError(`a malformed address`);
	}
	if (u.origin !== "https://graph.microsoft.com" || !u.pathname.startsWith("/v1.0/"))
		throw new DraftOnlyError(`a request outside Microsoft Graph`);
	const path = u.pathname.slice("/v1.0".length);
	// Belt and braces: whatever the allowlist says, nothing that sends, forwards or deletes.
	if (/\/send(mail)?\b|\/(forward|createforward|move|copy)\b/i.test(path) || method.toUpperCase() === "DELETE")
		throw new DraftOnlyError(`${method} ${path}`);
	if (!ALLOWED.some((a) => a.method === method.toUpperCase() && a.path.test(path)))
		throw new DraftOnlyError(`${method} ${path}`);
}

/* ---------------- OAuth helpers ---------------- */

const b64url = (bytes: Uint8Array) =>
	btoa(String.fromCharCode(...bytes))
		.replace(/\+/g, "-")
		.replace(/\//g, "_")
		.replace(/=+$/, "");

export function randomString(bytes = 32): string {
	return b64url(crypto.getRandomValues(new Uint8Array(bytes)));
}

export async function pkceChallenge(verifier: string): Promise<string> {
	const digest = await crypto.subtle.digest("SHA-256", new TextEncoder().encode(verifier));
	return b64url(new Uint8Array(digest));
}

const authority = (cfg: OutlookConfig) => `https://login.microsoftonline.com/${encodeURIComponent(cfg.tenant)}`;

export function buildAuthUrl(
	cfg: OutlookConfig,
	redirectUri: string,
	p: {state: string; nonce: string; challenge: string; prompt?: "select_account" | "none"; loginHint?: string}
): string {
	assertNoSendScope(SCOPES);
	const q = new URLSearchParams({
		client_id: cfg.clientId,
		response_type: "code",
		redirect_uri: redirectUri,
		response_mode: "query",
		scope: SCOPES.join(" "),
		state: p.state,
		nonce: p.nonce,
		code_challenge: p.challenge,
		code_challenge_method: "S256",
		prompt: p.prompt ?? "select_account",
	});
	if (p.loginHint) q.set("login_hint", p.loginHint);
	return `${authority(cfg)}/oauth2/v2.0/authorize?${q}`;
}

/** Reads the auth window's final address. Rejects a state mismatch (CSRF) and reports the provider's error. */
export function parseRedirect(redirected: string, redirectUri: string, expectedState: string): string {
	const u = new URL(redirected);
	const want = new URL(redirectUri);
	if (u.origin !== want.origin) throw new Error("auth_bad_redirect");
	const q = u.searchParams;
	if (q.get("state") !== expectedState) throw new Error("auth_state_mismatch");
	const err = q.get("error");
	if (err) throw new Error(`auth_${err}${q.get("error_description") ? `: ${q.get("error_description")}` : ""}`);
	const code = q.get("code");
	if (!code) throw new Error("auth_no_code");
	return code;
}

function jwtPayload(jwt: string): Record<string, unknown> {
	const part = jwt.split(".")[1] ?? "";
	const bin = atob(
		part
			.replace(/-/g, "+")
			.replace(/_/g, "/")
			.padEnd(Math.ceil(part.length / 4) * 4, "=")
	);
	return JSON.parse(new TextDecoder().decode(Uint8Array.from(bin, (c) => c.charCodeAt(0))));
}

/* ---------------- client ---------------- */

export type Deps = {
	config: OutlookConfig;
	redirectUri: string;
	/** Opens the Microsoft sign-in window; resolves with the final redirect address. */
	launchAuth: (url: string, interactive: boolean) => Promise<string>;
	fetch: typeof fetch;
	/** Tokens: session memory only. Account: the name and address shown in the UI. */
	store: {
		getTokens(): Promise<Tokens | null>;
		setTokens(t: Tokens | null): Promise<void>;
		getAccount(): Promise<Account | null>;
		setAccount(a: Account | null): Promise<void>;
	};
	now?: () => number;
};

const SKEW = 120_000; // refresh two minutes early

export class OutlookClient {
	private d: Deps;
	constructor(deps: Deps) {
		const problem = configProblem(deps.config);
		if (problem) throw new Error(problem);
		this.d = deps;
	}
	private now() {
		return (this.d.now ?? Date.now)();
	}

	/** Explicit, interactive sign-in and consent by the student at the keyboard. Only ever called from a click.
	 * Any earlier session on this browser is dropped first, so one student's tokens never outlive another's sign-in. */
	async connect(): Promise<Account> {
		await this.d.store.setTokens(null);
		await this.d.store.setAccount(null);
		const tokens = await this.authorize(true);
		await this.d.store.setTokens(tokens);
		const me = (await this.request("GET", "/me?$select=displayName,mail,userPrincipalName")) as {
			displayName?: string;
			mail?: string;
			userPrincipalName?: string;
		};
		const account: Account = {
			name: me.displayName ?? "",
			email: me.mail || me.userPrincipalName || "",
			oid: tokens.oid,
			tid: tokens.tid,
		};
		await this.d.store.setAccount(account);
		return account;
	}

	/** Forgets the tokens and the account on this device. (Consent itself is revoked on Microsoft's side.) */
	async disconnect(): Promise<void> {
		await this.d.store.setTokens(null);
		await this.d.store.setAccount(null);
	}

	private async authorize(interactive: boolean, loginHint?: string): Promise<Tokens> {
		const state = randomString(16),
			nonce = randomString(16),
			verifier = randomString(48);
		const url = buildAuthUrl(this.d.config, this.d.redirectUri, {
			state,
			nonce,
			challenge: await pkceChallenge(verifier),
			prompt: interactive ? "select_account" : "none",
			loginHint,
		});
		let redirected: string;
		try {
			redirected = await this.d.launchAuth(url, interactive);
		} catch (e) {
			if (!interactive) throw new ReconnectError(String(e));
			throw new Error(`auth_cancelled: ${e instanceof Error ? e.message : String(e)}`, {cause: e});
		}
		const code = parseRedirect(redirected, this.d.redirectUri, state);
		return this.token({grant_type: "authorization_code", code, code_verifier: verifier}, nonce);
	}

	private async token(params: Record<string, string>, nonce?: string): Promise<Tokens> {
		const body = new URLSearchParams({
			client_id: this.d.config.clientId,
			redirect_uri: this.d.redirectUri,
			scope: SCOPES.join(" "),
			...params,
		});
		const r = await this.d.fetch(`${authority(this.d.config)}/oauth2/v2.0/token`, {
			method: "POST",
			headers: {"Content-Type": "application/x-www-form-urlencoded"},
			body,
		});
		const j = (await r.json().catch(() => ({}))) as Record<string, unknown>;
		if (!r.ok || typeof j.access_token !== "string") {
			const code = String(j.error ?? r.status);
			if (params.grant_type === "refresh_token") throw new ReconnectError(code);
			throw new Error(
				`token_${code}${j.error_description ? `: ${String(j.error_description).split("\n")[0]}` : ""}`
			);
		}
		let oid: string | undefined, tid: string | undefined;
		if (nonce !== undefined) {
			// The id_token comes straight from the token endpoint over TLS, so checking its claims is enough here.
			const idt = typeof j.id_token === "string" ? jwtPayload(j.id_token) : null;
			if (!idt || idt.nonce !== nonce) throw new Error("auth_nonce_mismatch");
			oid = typeof idt.oid === "string" ? idt.oid : undefined;
			tid = typeof idt.tid === "string" ? idt.tid : undefined;
			// A build restricted to one organization (a tenant GUID) accepts only that organization's accounts.
			if (GUID.test(this.d.config.tenant) && tid?.toLowerCase() !== this.d.config.tenant.toLowerCase())
				throw new WrongTenantError();
		}
		return {
			access: j.access_token,
			refresh: typeof j.refresh_token === "string" ? j.refresh_token : undefined,
			expiresAt: this.now() + Number(j.expires_in ?? 3600) * 1000,
			oid,
			tid,
		};
	}

	/** A valid access token: refreshes when it's about to expire, then tries a silent sign-in, else ReconnectError. */
	private async accessToken(force = false): Promise<string> {
		const t = await this.d.store.getTokens();
		if (!t) throw new ReconnectError("not connected");
		if (!force && t.expiresAt - SKEW > this.now()) return t.access;
		let next: Tokens | null = null;
		if (t.refresh) {
			try {
				// A refresh token belongs to the student it was issued to; keep that identity on the new tokens.
				next = {
					...(await this.token({grant_type: "refresh_token", refresh_token: t.refresh})),
					oid: t.oid,
					tid: t.tid,
				};
			} catch {
				next = null;
			}
		}
		if (!next) {
			const account = await this.d.store.getAccount();
			try {
				next = await this.authorize(false, account?.email || undefined);
			} catch {
				await this.d.store.setTokens(null);
				throw new ReconnectError("session expired");
			}
			// The browser's Microsoft session may now be someone else's: never continue as a different student.
			if (account?.oid && next.oid !== account.oid) {
				await this.d.store.setTokens(null);
				await this.d.store.setAccount(null);
				throw new ReconnectError("different account");
			}
		}
		await this.d.store.setTokens(next);
		return next.access;
	}

	/** Every Graph call goes through here, and through the draft-only guard. */
	async request(
		method: string,
		path: string,
		body?: unknown,
		headers: Record<string, string> = {}
	): Promise<unknown> {
		const url = GRAPH + path;
		assertDraftOnly(method, url);
		const send = async (force: boolean) =>
			this.d.fetch(url, {
				method,
				headers: {
					Authorization: `Bearer ${await this.accessToken(force)}`,
					...(body === undefined ? {} : {"Content-Type": "application/json"}),
					...headers,
				},
				body: body === undefined ? undefined : JSON.stringify(body),
			});
		let r = await send(false);
		if (r.status === 401) r = await send(true); // revoked or expired early: one retry with a fresh token
		if (r.status === 401) {
			await this.d.store.setTokens(null);
			throw new ReconnectError("unauthorized");
		}
		const j = (await r.json().catch(() => null)) as {error?: {code?: string; message?: string}} | null;
		if (!r.ok) throw new GraphError(r.status, j?.error?.code ?? "", j?.error?.message ?? `HTTP ${r.status}`);
		return j;
	}

	/** Subject, sender and date of the latest inbox emails — no bodies — so the user can choose one. */
	async listRecent(top = 15): Promise<MessageSummary[]> {
		const n = Math.min(Math.max(1, Math.floor(top)), 25);
		const j = (await this.request(
			"GET",
			`/me/mailFolders/inbox/messages?$top=${n}&$orderby=receivedDateTime%20desc&$select=id,subject,from,receivedDateTime`
		)) as {value?: RawMessage[]};
		return (j.value ?? []).map(summary);
	}

	/** The one message the user chose, as plain text (Graph converts HTML bodies, so no markup is rendered). */
	async getMessage(id: string): Promise<Message> {
		const j = (await this.request(
			"GET",
			`/me/messages/${encodeId(id)}?$select=id,subject,from,toRecipients,ccRecipients,receivedDateTime,body,webLink`,
			undefined,
			{Prefer: 'outlook.body-content-type="text"'}
		)) as RawMessage;
		return {
			...summary(j),
			to: (j.toRecipients ?? []).map(person),
			cc: (j.ccRecipients ?? []).map(person),
			body: String(j.body?.content ?? ""),
			webLink: safeWebLink(j.webLink),
		};
	}

	/** Saves a reply to `id` in Drafts with exactly `text` as the new part (Outlook adds the quoted thread below). */
	async createReplyDraft(id: string, text: string, all = false): Promise<DraftResult> {
		const j = (await this.request(
			"POST",
			`/me/messages/${encodeId(id)}/${all ? "createReplyAll" : "createReply"}`,
			{
				message: {body: {contentType: "Text", content: text}},
			}
		)) as RawMessage;
		return {id: String(j.id ?? ""), webLink: safeWebLink(j.webLink)};
	}

	/** Saves a new email in Drafts. */
	async createNewDraft(d: {to: string[]; cc?: string[]; subject: string; text: string}): Promise<DraftResult> {
		const rec = (list: string[] = []) => list.map((address) => ({emailAddress: {address}}));
		const j = (await this.request("POST", "/me/messages", {
			subject: d.subject,
			body: {contentType: "Text", content: d.text},
			toRecipients: rec(d.to),
			ccRecipients: rec(d.cc),
		})) as RawMessage;
		return {id: String(j.id ?? ""), webLink: safeWebLink(j.webLink)};
	}
}

/* ---------------- parsing ---------------- */

type RawPerson = {emailAddress?: {name?: string; address?: string}};
type RawMessage = {
	id?: string;
	subject?: string;
	from?: RawPerson;
	toRecipients?: RawPerson[];
	ccRecipients?: RawPerson[];
	receivedDateTime?: string;
	body?: {content?: string};
	webLink?: string;
};
const person = (p: RawPerson | undefined): Person => ({
	name: String(p?.emailAddress?.name ?? ""),
	address: String(p?.emailAddress?.address ?? ""),
});
const summary = (m: RawMessage): MessageSummary => ({
	id: String(m.id ?? ""),
	subject: String(m.subject ?? ""),
	from: person(m.from),
	received: String(m.receivedDateTime ?? ""),
});

export function encodeId(id: string): string {
	if (!id || id.length > 512) throw new Error("bad_message_id");
	return encodeURIComponent(id);
}

/** Only an https Outlook on the web address is offered as "open the draft"; anything else becomes "". */
export function safeWebLink(link: unknown): string {
	try {
		const u = new URL(String(link ?? ""));
		return u.protocol === "https:" && OUTLOOK_HOSTS.test(u.hostname) ? u.href : "";
	} catch {
		return "";
	}
}

/** The open message's id from an Outlook on the web address (…/mail/inbox/id/<id>), or null. */
export function messageIdFromOutlookUrl(href: string): string | null {
	try {
		const u = new URL(href);
		if (!OUTLOOK_HOSTS.test(u.hostname)) return null;
		const m = /\/id\/([^/?#]+)/.exec(u.pathname);
		const raw = m?.[1] ?? u.searchParams.get("ItemID") ?? u.searchParams.get("itemid");
		if (!raw) return null;
		const id = decodeURIComponent(raw);
		return /^[A-Za-z0-9+/=_-]{20,512}$/.test(id) ? id : null;
	} catch {
		return null;
	}
}

/** Comma/semicolon separated addresses → a clean list, or the invalid ones. */
export function parseAddresses(s: string): {ok: string[]; bad: string[]} {
	const parts = s
		.split(/[,;\s]+/)
		.map((x) => x.trim())
		.filter(Boolean);
	const re = /^[^\s@<>()",;]+@[^\s@<>()",;]+\.[^\s@<>()",;]+$/;
	return {ok: parts.filter((p) => re.test(p)), bad: parts.filter((p) => !re.test(p))};
}
