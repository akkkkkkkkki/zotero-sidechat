import { readFileSync, writeFileSync } from "node:fs";
import { resolve } from "node:path";
import { pathToFileURL } from "node:url";

// Zotero requires a nonempty URL even for local builds. This reserved domain
// cannot deliver updates; configuring a repository replaces it.
export const unconfiguredUpdateUrl = "https://zotero-paper-chat.invalid/updates.json";

export function validateRepository(value) {
  if (
    typeof value !== "string" ||
    !/^[A-Za-z0-9][A-Za-z0-9-]*\/[A-Za-z0-9][A-Za-z0-9._-]*$/u.test(value)
  ) {
    throw new Error("Use a GitHub repository in OWNER/REPOSITORY format.");
  }
  if (value.toLowerCase() === "vishnutskumar/zotero-ai-explain") {
    throw new Error("Configure your own repository, not the upstream project.");
  }
  return value;
}
export function repositoryUrls(repository) {
  const name = validateRepository(repository);
  const homepage = `https://github.com/${name}`;
  return {
    homepage,
    updateUrl: `${homepage}/releases/latest/download/updates.json`,
    downloadBase: `${homepage}/releases/download`
  };
}
export function readRepositoryConfig(path = "repository.config.json") {
  const config = JSON.parse(readFileSync(path, "utf8"));
  if (config.repository === null) return null;
  return validateRepository(config.repository);
}
export function configureRepository(repository, directory = ".") {
  const urls = repositoryUrls(repository);
  const read = (name) => JSON.parse(readFileSync(resolve(directory, name), "utf8"));
  const write = (name, data) =>
    writeFileSync(resolve(directory, name), `${JSON.stringify(data, null, 2)}\n`);
  const config = read("repository.config.json");
  const manifest = read("addon/manifest.json");
  const pkg = read("package.json");
  config.repository = repository;
  manifest.applications.zotero.update_url = urls.updateUrl;
  pkg.repository = { type: "git", url: `${urls.homepage}.git` };
  pkg.homepage = urls.homepage;
  pkg.bugs = { url: `${urls.homepage}/issues` };
  write("repository.config.json", config);
  write("addon/manifest.json", manifest);
  write("package.json", pkg);
}
if (process.argv[1] && import.meta.url === pathToFileURL(resolve(process.argv[1])).href) {
  configureRepository(process.argv[2]);
  console.log(
    "Repository URLs configured. This command does not create, push or publish a repository."
  );
}
