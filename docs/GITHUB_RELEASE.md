# GitHub release

How to cut a version of Technion 4 de lazy on GitHub. Building locally never publishes anything. Pushing a version tag
makes GitHub Actions build a **draft** release; it becomes public only when the owner presses **Publish release**.

## Workflows

| File                            | Runs on                     | Does                                                                                                                                                        |
| ------------------------------- | --------------------------- | ----------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `.github/workflows/ci.yml`      | push to `main`, PRs, manual | `npm ci`, connector build, `npm run check`, `npm test`, production build, Chrome package checks; keeps the zip as a 14-day run artifact. Publishes nothing. |
| `.github/workflows/release.yml` | push of a tag `v*.*.*`      | Same checks, then a **draft** GitHub release with the assets below. Never uploads to the Chrome Web Store.                                                  |

The release job uses the GitHub environment `release`. To require a manual approval before it runs, add required
reviewers to that environment (Settings → Environments → release). Optional repository **variables** (not secrets):
`TFDL_MS_CLIENT_ID`, `TFDL_MS_TENANT` for Outlook drafts ([OUTLOOK_SETUP.md](OUTLOOK_SETUP.md)).

## Artifacts

| File                                              | What                                              |
| ------------------------------------------------- | ------------------------------------------------- |
| `technion-4-de-lazy-chrome-<v>.zip` (+ `.sha256`) | Chrome Web Store upload / unzip and Load unpacked |
| `technion-4-de-lazy-source-<v>.zip`               | Source archive (also what AMO asks for)           |
| `technion-4-de-lazy-<v>.mcpb`                     | Claude Desktop connector                          |
| `other.sha256`                                    | Checksums of the source zip and connector         |

Locally the same files come from `npm run build:bridge && npm run release:chrome` (`release/`, `source.zip`,
`bridge/technion-4-de-lazy.mcpb`). `dist.zip` is the unmodified build (also loads in Firefox via `npm run
build:firefox`).

## Cut a release (owner)

1. **Version bump** — the same number in `package.json` and `src/manifest.json` (and the README badge).
2. **Changelog** — a `## <version>` section at the top of `CHANGELOG.md` (the release notes are taken from it), and the
   user-facing items in `src/html/release_notes.html` (plus its `id="date"`).
3. **Verify locally:**

    ```sh
    npm ci
    npm run build:bridge
    npm run release:chrome                       # check + unit tests + build + package checks
    npm run test:e2e:build                       # test build with a fake Outlook client id (.test-dist/)
    export CHROME="<Chrome for Testing binary>"  # see tests/README.md
    python3 tests/e2e_outlook.py && python3 tests/e2e_outlook_draft.py && python3 tests/e2e_panels.py
    python3 tests/e2e_downloads.py && python3 tests/e2e_control.py && python3 tests/e2e_moodle.py
    python3 tests/audit_pages.py
    ```

4. **Commit, tag, push** (replace `1.13.0`):

    ```sh
    git checkout -b release/v1.13.0
    git add -A && git status            # review: no dist/, release/, .env, tokens or real student data
    git commit -m "Release 1.13.0"
    git push -u origin release/v1.13.0  # open a PR, let CI pass, merge to main
    git checkout main && git pull
    git tag -a v1.13.0 -m "Technion 4 de lazy 1.13.0"
    git push origin v1.13.0             # starts the draft-release workflow
    ```

    The workflow fails if the tag doesn't match `package.json` or `CHANGELOG.md` has no entry for it.
    It also fails while `config/outlook.json` has no Outlook client ID (run `scripts/register-outlook-app.sh` first;
    see [OUTLOOK_SETUP.md](OUTLOOK_SETUP.md)).

5. **Review the draft** on GitHub → Releases: notes, assets, checksums (compare with your local
   `release/*.sha256`; the zip is reproducible). Then **Publish release**.
6. **Chrome Web Store** — upload the same zip manually: [CHROME_WEB_STORE_RELEASE.md](CHROME_WEB_STORE_RELEASE.md).

Without the workflow (e.g. Actions disabled), after step 3 the GitHub CLI can create the same draft from your machine:

```sh
v=1.13.0
cp source.zip release/technion-4-de-lazy-source-$v.zip
cp bridge/technion-4-de-lazy.mcpb release/technion-4-de-lazy-$v.mcpb
gh release create v$v --draft --verify-tag --title "Technion 4 de lazy $v" --notes-file <(awk -v v=$v '$0 ~ "^## "v"$" {on=1; next} /^## / && on {exit} on' CHANGELOG.md) \
  release/technion-4-de-lazy-chrome-$v.zip release/technion-4-de-lazy-chrome-$v.zip.sha256 \
  release/technion-4-de-lazy-source-$v.zip release/technion-4-de-lazy-$v.mcpb
```

## Rollback and recovery

- **Bad draft:** delete the draft release and the tag (`git push --delete origin v1.13.0 && git tag -d v1.13.0`),
  fix, and tag again.
- **Bad published GitHub release:** mark it as pre-release or delete it; publish a fixed **higher** version. Don't
  reuse a version number that users may have installed.
- **Bad Chrome Web Store version:** the store can't go back to a lower version number. Either use the dashboard's
  rollback to the previous package (if offered for the item) or upload the previous good source rebuilt with a
  **higher** version number (e.g. 1.13.1 = 1.12.15's code). Pausing/unpublishing is also in the dashboard.
- **Workflow failed:** nothing was published. Read the log, fix, delete and re-push the tag.

## Manual-only steps

- Merging to `main`, creating and pushing tags, and pressing **Publish release** on GitHub.
- Anything in the Chrome Web Store dashboard (upload, listing, privacy answers, submit).
- Microsoft app registration and the manual Outlook test with a real account.
- Firefox (AMO) or Safari/App Store distribution, if wanted.

## Tooling note: CLI-Anything

[CLI-Anything](https://github.com/HKUDS/CLI-Anything) was evaluated for this repository and not used. It generates a
Python/Click command-line harness for desktop software from its source (GIMP, Blender, LibreOffice…), and generating
one installs Python packages and puts a CLI on the PATH. This project is a browser extension whose developer workflow
is already scriptable (`npm run check`, `npm test`, `npm run release:chrome`, the Python browser tests), so a
generated harness would duplicate those scripts without adding a capability, and nothing from it belongs in the
shipped extension. Installing it is a Claude Code `/plugin` command that only the user can run.
