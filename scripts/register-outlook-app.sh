#!/usr/bin/env bash
# OWNER-ONLY, run once by the extension publisher (never by students). Creates or updates ONE Microsoft Entra app
# registration for the Outlook drafts feature, then writes its public client id to config/outlook.json.
#
# What it configures, and nothing else:
#   - sign-in audience: work/school accounts (the extension itself restricts sign-in to the Technion tenant);
#   - SPA redirect URI(s) https://<extension-id>.chromiumapp.org/  (existing URIs are kept);
#   - Microsoft Graph DELEGATED permissions: User.Read, Mail.ReadWrite, offline_access, openid, profile.
# It never creates a client secret, never adds Mail.Send or application permissions, and never deletes or removes
# anything (safe to rerun). It uses the official Azure CLI (`az`), signed in as YOU: your account needs permission to
# register applications in its directory (allowed for ordinary users by default; otherwise the Application Developer
# role). Students only ever sign in to their own accounts through the extension.
#
# Usage:
#   scripts/register-outlook-app.sh --extension-id <store id> [--dev-extension-id <id>]... [--app-id <client id>]
#                                   [--name "<display name>"] [--tenant <tenant id>] [--skip-store-check] [--yes]
set -euo pipefail
cd "$(dirname "$0")/.."

GRAPH_APP=00000003-0000-0000-c000-000000000000
TECHNION_TENANT=f1502c4c-ee2e-411c-9715-c855f6753b84
NAME="Technion 4 de lazy - Outlook drafts"
TENANT="$TECHNION_TENANT"
STORE_ID="" APP_ID="" SKIP_STORE=0 YES=0
DEV_IDS=()

while [ $# -gt 0 ]; do
	case "$1" in
		--extension-id) STORE_ID="$2"; shift 2 ;;
		--dev-extension-id) DEV_IDS+=("$2"); shift 2 ;;
		--app-id) APP_ID="$2"; shift 2 ;;
		--name) NAME="$2"; shift 2 ;;
		--tenant) TENANT="$2"; shift 2 ;;
		--skip-store-check) SKIP_STORE=1; shift ;;
		--yes) YES=1; shift ;;
		-h | --help) sed -n '2,17p' "$0"; exit 0 ;;
		*) echo "Unknown option: $1" >&2; exit 2 ;;
	esac
done

die() { echo "✗ $*" >&2; exit 1; }
[ -n "$STORE_ID" ] || die "--extension-id is required (the Chrome Web Store item id: 32 letters a-p)."
for id in "$STORE_ID" "${DEV_IDS[@]+"${DEV_IDS[@]}"}"; do
	[[ "$id" =~ ^[a-p]{32}$ ]] || die "Not a Chrome extension id: $id"
done
GUID_RE='^[0-9a-fA-F]{8}-[0-9a-fA-F]{4}-[0-9a-fA-F]{4}-[0-9a-fA-F]{4}-[0-9a-fA-F]{12}$'
[ -z "$APP_ID" ] || [[ "$APP_ID" =~ $GUID_RE ]] || die "--app-id must be a GUID"
command -v az >/dev/null || die "Azure CLI not found. Install it: https://learn.microsoft.com/cli/azure/install-azure-cli"
command -v node >/dev/null || die "node not found"
command -v curl >/dev/null || die "curl not found"

# 1. The store id must really be this product's Chrome Web Store item.
if [ "$SKIP_STORE" = 0 ]; then
	page="$(curl -fsL "https://chromewebstore.google.com/detail/$STORE_ID" || true)"
	brand="$(node -p 'require("./brand.json").name')"
	if [ -z "$page" ] || ! grep -qiF "Technion 4 de lazy" <<<"$page"; then
		die "https://chromewebstore.google.com/detail/$STORE_ID does not show \"$brand\". Check the id in the developer dashboard (or --skip-store-check for an unpublished item)."
	fi
	echo "✓ Chrome Web Store page for $STORE_ID shows \"$brand\"."
fi

REDIRECTS=("https://$STORE_ID.chromiumapp.org/")
for id in "${DEV_IDS[@]+"${DEV_IDS[@]}"}"; do REDIRECTS+=("https://$id.chromiumapp.org/"); done

cat <<EOF

This will, signed in as YOU (the publisher), create or update ONE app registration:
  name:         $NAME
  audience:     work/school accounts; the extension accepts only tenant $TENANT
  redirect URI: ${REDIRECTS[*]}   (single-page application; existing ones are kept)
  permissions:  Microsoft Graph delegated User.Read, Mail.ReadWrite, offline_access, openid, profile
  NOT added:    Mail.Send, application permissions, client secrets. Nothing is deleted.
Then it writes the public client id and tenant to config/outlook.json.
EOF
if [ "$YES" = 0 ]; then
	read -r -p "Continue? Type yes: " answer
	[ "$answer" = "yes" ] || die "Cancelled. Nothing changed."
fi

# 2. Sign in (interactive, official Microsoft login) if needed.
az account show >/dev/null 2>&1 || az login --allow-no-subscriptions >/dev/null
echo "✓ Signed in to Azure CLI as $(az account show --query user.name -o tsv)"

# 3. Find the existing registration (config, --app-id or display name) or create one.
[ -n "$APP_ID" ] || APP_ID="$(node -p 'require("./config/outlook.json").clientId || ""')"
if [ -z "$APP_ID" ]; then
	matches="$(az ad app list --display-name "$NAME" --query "[].appId" -o tsv)"
	count="$(grep -c . <<<"$matches" || true)"
	[ "$count" -le 1 ] || die "Several apps are named \"$NAME\". Pass --app-id <client id> to pick one."
	APP_ID="$matches"
fi
if [ -n "$APP_ID" ]; then
	az ad app show --id "$APP_ID" >/dev/null 2>&1 || die "App $APP_ID not found in this directory (signed in to the right account?)."
	echo "✓ Updating existing app $APP_ID"
else
	APP_ID="$(az ad app create --display-name "$NAME" --sign-in-audience AzureADMultipleOrgs --query appId -o tsv)"
	echo "✓ Created app $APP_ID"
fi
OBJECT_ID="$(az ad app show --id "$APP_ID" --query id -o tsv)"

# 4. Refuse (don't fix silently) if the app already has a secret or Mail.Send.
current="$(az ad app show --id "$APP_ID" -o json)"
scopes="$(az ad sp show --id "$GRAPH_APP" --query "oauth2PermissionScopes[].{id:id,value:value}" -o json)"
body="$(CURRENT="$current" SCOPES="$scopes" REDIRECTS="${REDIRECTS[*]}" GRAPH_APP="$GRAPH_APP" node --input-type=module -e '
const app = JSON.parse(process.env.CURRENT), all = JSON.parse(process.env.SCOPES);
const id = (v) => { const s = all.find((x) => x.value === v); if (!s) throw new Error(`Graph scope ${v} not found`); return s.id; };
const send = all.filter((x) => /^Mail\.Send/.test(x.value)).map((x) => x.id);
const graph = (app.requiredResourceAccess ?? []).find((r) => r.resourceAppId === process.env.GRAPH_APP);
const problems = [];
if ((app.passwordCredentials ?? []).length) problems.push("the app has a client secret (remove it in Entra; the extension must not use one)");
if ((graph?.resourceAccess ?? []).some((a) => send.includes(a.id) || a.type === "Role"))
	problems.push("the app has Mail.Send or an application permission (remove it in Entra)");
if (problems.length) { console.error(problems.join("\n")); process.exit(3); }
const want = ["User.Read", "Mail.ReadWrite", "offline_access", "openid", "profile"].map((v) => ({id: id(v), type: "Scope"}));
const kept = (graph?.resourceAccess ?? []).filter((a) => !want.some((w) => w.id === a.id));
const others = (app.requiredResourceAccess ?? []).filter((r) => r.resourceAppId !== process.env.GRAPH_APP);
const uris = [...new Set([...(app.spa?.redirectUris ?? []), ...process.env.REDIRECTS.split(" ")])];
console.log(JSON.stringify({
	spa: {redirectUris: uris},
	requiredResourceAccess: [...others, {resourceAppId: process.env.GRAPH_APP, resourceAccess: [...kept, ...want]}],
}));
')" || die "Not changed: fix the problem above in the Entra admin center, then rerun."

# 5. Apply (merge only) through Microsoft Graph, as you.
az rest --method PATCH --uri "https://graph.microsoft.com/v1.0/applications/$OBJECT_ID" \
	--headers "Content-Type=application/json" --body "$body" >/dev/null
echo "✓ Redirect URIs and delegated permissions set"

# 6. Write only the public client id and tenant.
APP_ID="$APP_ID" TENANT="$TENANT" node --input-type=module -e '
import fs from "node:fs";
const f = "config/outlook.json", j = JSON.parse(fs.readFileSync(f, "utf8"));
j.clientId = process.env.APP_ID; j.tenant = process.env.TENANT; delete j.$clientIdTodo;
fs.writeFileSync(f, JSON.stringify(j, null, "\t") + "\n");
'
echo "✓ config/outlook.json: clientId=$APP_ID tenant=$TENANT"

cat <<EOF

Next (manual):
  1. Rebuild and package: npm run release:chrome
  2. Test with your own Technion account (docs/OUTLOOK_SETUP.md §5).
  3. If Technion requires administrator approval for third-party apps, students will see "Need admin approval".
     Only a Technion Entra administrator can grant it, e.g. via:
       https://login.microsoftonline.com/$TENANT/adminconsent?client_id=$APP_ID
     Ask Technion IT; this script does not and cannot grant it.
EOF
