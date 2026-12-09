import js from "@eslint/js";
import tseslint from "typescript-eslint";
import eslintConfigPrettier from "eslint-config-prettier";
import globals from "globals";

export default tseslint.config(
	{
		ignores: [
			"node_modules/",
			"dist/",
			"dist.zip",
			"source.zip",
			"bridge/node_modules/",
			"bridge/server/",
			"src/lib/",
			".test-dist/",
			"release/",
			"safari/",
		],
	},
	js.configs.recommended,
	...tseslint.configs.recommended,
	eslintConfigPrettier,
	{
		languageOptions: {
			ecmaVersion: "latest",
			sourceType: "module",
			globals: {
				...globals.browser,
				...globals.webextensions,
			},
		},
		rules: {
			"@typescript-eslint/no-explicit-any": "warn",
			"no-case-declarations": "off",
			"no-fallthrough": "warn",
			"prefer-template": "warn",
		},
	},
	{
		// Node test helpers and build scripts.
		files: ["tests/**/*.mjs", "tests/**/*.ts", "scripts/**/*.mjs"],
		languageOptions: {globals: {...globals.node}},
	},
	{
		// Tampermonkey userscripts get these from the userscript manager.
		files: ["userscripts/**/*.js", "*.user.js"],
		languageOptions: {globals: {GM_getValue: "readonly", GM_setValue: "readonly"}},
	}
);
