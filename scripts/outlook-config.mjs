// Resolves the Outlook drafts build configuration, shared by vite.config.ts and scripts/package-chrome.mjs.
// Source: config/outlook.json, overridden by TFDL_MS_CLIENT_ID / TFDL_MS_TENANT (forks, development, CI).
import fs from "node:fs";
import path from "node:path";

export const GUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
/** Technion's tenant (see config/outlook.json → $tenantSource). */
export const TECHNION_TENANT = "f1502c4c-ee2e-411c-9715-c855f6753b84";

/** @returns {{clientId: string, tenant: string}} */
export function outlookConfig(root) {
	const file = path.join(root, "config", "outlook.json");
	const json = fs.existsSync(file) ? JSON.parse(fs.readFileSync(file, "utf8")) : {};
	const clientId = String(process.env.TFDL_MS_CLIENT_ID ?? json.clientId ?? "").trim();
	const tenant = String(process.env.TFDL_MS_TENANT ?? json.tenant ?? TECHNION_TENANT).trim() || TECHNION_TENANT;
	if (clientId && !GUID.test(clientId))
		throw new Error("Outlook config: clientId must be the Application (client) ID GUID, or empty");
	if (!(
		GUID.test(tenant) ||
		["organizations", "common", "consumers"].includes(tenant) ||
		/^[a-z0-9.-]+\.[a-z]{2,}$/i.test(tenant)
	))
		throw new Error(`Outlook config: bad tenant "${tenant}"`);
	return {clientId, tenant};
}
