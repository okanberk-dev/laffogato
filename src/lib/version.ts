import pkg from "../../package.json";

/**
 * The site's version, read from package.json so there is one place to
 * change it (CHANGELOG.md and CLAUDE.md > Çalışma Kuralları say when).
 * Shown only in the admin (Ayarlar); no customer page imports this file.
 */
export const SITE_VERSION: string = pkg.version;

/**
 * The commit this deploy was built from, shortened to seven characters, or
 * "" when the host does not say. Vercel sets VERCEL_GIT_COMMIT_SHA; Coolify
 * sets SOURCE_COMMIT (docs/ADMIN.md > Sürüm). If neither is present at run
 * time the line shows the version alone.
 */
export function siteCommit(env: NodeJS.ProcessEnv = process.env): string {
  const sha = (env.VERCEL_GIT_COMMIT_SHA || env.SOURCE_COMMIT || "").trim();
  return /^[0-9a-f]{7,40}$/i.test(sha) ? sha.slice(0, 7).toLowerCase() : "";
}

/** "Site 0.2.0 (c6027ab)", or "Site 0.2.0" when the commit is unknown. */
export function formatSiteVersion(version: string, commit: string): string {
  return commit ? `Site ${version} (${commit})` : `Site ${version}`;
}
