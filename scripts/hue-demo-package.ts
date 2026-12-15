#!/usr/bin/env bun
/**
 * Packages docs/qa/hue-demo.html as a standalone offline deck.
 *
 * The talk runs on a laptop without network, so the deck is copied to
 * `dist/hue-demo/index.html` only after this script refuses any script, remote
 * stylesheet, image, fetched asset or @import. dist/ is gitignored: the package
 * is built per talk and is not a committed artefact.
 *
 *   bun run scripts/hue-demo-package.ts [outDir]
 */

import { copyFileSync, mkdirSync, readFileSync } from "node:fs";
import { join, resolve } from "node:path";

const root = join(import.meta.dir, "..");
const source = join(root, "docs/qa/hue-demo.html");
const outDir = resolve(process.argv[2] ?? join(root, "dist/hue-demo"));

const html = readFileSync(source, "utf8");

// Anything fetched at read time would break the deck with no network.
const refused: [RegExp, string][] = [
	[/<script\b/i, "a script"],
	[/<link\b/i, "a stylesheet link"],
	[/<img\b/i, "an image"],
	[/\bsrc=/i, "a fetched asset"],
	[/@import|url\(\s*["']?https?:/i, "remote CSS"],
];
const found = refused.filter(([pattern]) => pattern.test(html));
if (found.length) {
	for (const [, name] of found) console.error(`refusing to package: ${name}`);
	process.exit(1);
}

mkdirSync(outDir, { recursive: true });
const target = join(outDir, "index.html");
copyFileSync(source, target);

console.log(`packaged ${target}`);
console.log(
	"no script, no remote stylesheet, no image: the deck reads offline",
);
console.log(`open:     xdg-open ${target}`);
console.log(
	`localhost: cd ${outDir} && python3 -m http.server 8791 --bind 127.0.0.1`,
);
console.log(
	"           rồi mở http://127.0.0.1:8791/ (không cần cơ sở dữ liệu)",
);
