import { copyFileSync, cpSync, mkdirSync, rmSync } from "node:fs";
import { URL } from "node:url";

const target = new URL("../addon/content/katex/", import.meta.url);
const source = new URL("../node_modules/katex/", import.meta.url);
rmSync(target, { recursive: true, force: true });
mkdirSync(target, { recursive: true });
copyFileSync(new URL("dist/katex.min.css", source), new URL("katex.min.css", target));
copyFileSync(new URL("LICENSE", source), new URL("LICENSE", target));
cpSync(new URL("dist/fonts/", source), new URL("fonts/", target), { recursive: true });
