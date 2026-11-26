import {
  readRepositoryConfig,
  repositoryUrls,
  unconfiguredUpdateUrl
} from "./repository-config.mjs";
import { execFileSync } from "node:child_process";
import { createHash } from "node:crypto";
import {
  existsSync,
  copyFileSync,
  cpSync,
  mkdirSync,
  readFileSync,
  rmSync,
  writeFileSync
} from "node:fs";
import { join } from "node:path";

import {
  buildUpdateManifest,
  formatCompatibilitySummary,
  readProjectVersions,
  validateReleaseVersions
} from "./release-version.mjs";

// argv[2] is explicit and wins. CI workflows that aren't on a tag (e.g.
// the cross-platform matrix on a feature branch or workflow_dispatch)
// pass the manifest version as argv[2]; GITHUB_REF_NAME would otherwise
// be the branch name like "forge/foo" and fail the semver guard.
const tag =
  process.argv[2] ??
  (process.env.GITHUB_REF_TYPE === "tag" ? process.env.GITHUB_REF_NAME : "") ??
  "";
const versions = readProjectVersions();
const repository = readRepositoryConfig();
const urls = repository ? repositoryUrls(repository) : null;
if (urls && versions.zoteroUpdateUrl !== urls.updateUrl) {
  throw new Error(
    "Update URL differs from repository.config.json; run npm run repo:configure first."
  );
}
if (!urls && versions.zoteroUpdateUrl !== unconfiguredUpdateUrl) {
  throw new Error("Unconfigured builds must use the reserved local-build update URL.");
}
if (tag && !urls)
  throw new Error("Configure your GitHub repository before packaging a release tag.");
// Local-build path: when no tag is provided (dev workflow), accept the
// manifest version verbatim (incl. `-dev` suffixes). Release-tag path
// (CI on a `v*.*.*` push) keeps the strict validation that the tag,
// package.json, and manifest.json all agree.
let version;
if (tag === "") {
  version = versions.manifestVersion;
  if (versions.packageVersion !== versions.manifestVersion) {
    throw new Error(
      `package.json version ${versions.packageVersion} does not match addon/manifest.json version ${versions.manifestVersion}`
    );
  }
  console.log(`package-xpi: local build, version=${version}`);
} else {
  version = validateReleaseVersions(tag, versions);
}
const distDirectory = "dist";
const artifactName = `zotero-sidechat-v${version}.xpi`;
const artifactPath = join(distDirectory, artifactName);
const updateManifestPath = join(distDirectory, "updates.json");
const latestArtifactPath = "zotero-sidechat.xpi";

mkdirSync(distDirectory, { recursive: true });
rmSync(artifactPath, { force: true });
rmSync(latestArtifactPath, { force: true });
// Clean up legacy ESM bundle if present from previous builds; the active
// distribution is the IIFE bundle at content/zotero-ai-explain.js.
rmSync("addon/content/zotero-ai-explain.sys.mjs", { force: true });

// Bundle the llm-proxy server + backends into the XPI so end users do
// not have to keep the dev checkout on disk. We stage a `llm-proxy/`
// subtree under `addon/` (mirroring the runtime path the bootstrap
// resolves via `data.rootURI`) and clean it up after zipping.
const stagedProxyDir = "addon/llm-proxy";
rmSync(stagedProxyDir, { recursive: true, force: true });
mkdirSync(stagedProxyDir, { recursive: true });
// `cpSync` with `recursive: true` is portable across macOS / Linux and
// avoids shelling out to `cp -R`. The filter strips local-only files
// (test fixtures, README) so the XPI stays lean.
cpSync("scripts/llm-proxy", stagedProxyDir, {
  recursive: true,
  filter(src) {
    if (src.endsWith("README.md")) return false;
    return true;
  }
});

try {
  // Cross-platform zip: POSIX runners have `zip` preinstalled; Windows
  // runners (GitHub-hosted) ship 7-Zip at `7z` on PATH but no `zip`.
  // `7z a -tzip` produces a standards-compliant zip that Zotero accepts.
  const isWindows = process.platform === "win32";
  const archiveTarget = `../${artifactPath}`;
  const includes = ["manifest.json", "bootstrap.js", "content", "llm-proxy"];
  if (existsSync("addon/locale")) includes.push("locale");
  if (isWindows) {
    execFileSync("7z", ["a", "-tzip", "-mx=5", archiveTarget, ...includes], {
      cwd: "addon",
      stdio: "inherit"
    });
  } else {
    execFileSync("zip", ["-X", "-r", archiveTarget, ...includes], {
      cwd: "addon",
      stdio: "inherit"
    });
  }
} finally {
  // Always remove the staged copy; leaving it would confuse subsequent
  // `npm run build` invocations (they expect a clean addon/ tree).
  rmSync(stagedProxyDir, { recursive: true, force: true });
}
copyFileSync(artifactPath, latestArtifactPath);

rmSync(updateManifestPath, { force: true });
if (urls) {
  const updateHash = `sha256:${createHash("sha256").update(readFileSync(artifactPath)).digest("hex")}`;
  const updateLink = `${urls.downloadBase}/v${version}/${artifactName}`;
  writeFileSync(
    updateManifestPath,
    `${JSON.stringify(buildUpdateManifest(version, versions, { updateHash, updateLink }), null, 2)}\n`
  );
} else {
  console.log("No repository configured: local XPI only; no working automatic update source.");
}

console.log(artifactPath);
if (urls) console.log(updateManifestPath);
console.log(latestArtifactPath);
console.log(formatCompatibilitySummary(versions));
