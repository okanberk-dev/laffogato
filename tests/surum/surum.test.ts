import { execSync } from "node:child_process";
import { readFileSync } from "node:fs";

import { describe, expect, it } from "vitest";

import { formatSiteVersion, SITE_VERSION, siteCommit } from "@/lib/version";

const root = new URL("../../", import.meta.url).pathname;

describe("site version", () => {
  it("is package.json's version", () => {
    const pkg = JSON.parse(readFileSync(`${root}package.json`, "utf8"));
    expect(SITE_VERSION).toBe(pkg.version);
    expect(SITE_VERSION).toMatch(/^\d+\.\d+\.\d+$/);
  });

  it("formats with and without a commit", () => {
    expect(formatSiteVersion("0.2.0", "c6027ab")).toBe("Site 0.2.0 (c6027ab)");
    expect(formatSiteVersion("0.2.0", "")).toBe("Site 0.2.0");
  });

  it("shortens the host's commit and ignores junk", () => {
    const sha = "c6027aba1234567890abcdef1234567890abcdef";
    expect(siteCommit({ VERCEL_GIT_COMMIT_SHA: sha } as never)).toBe("c6027ab");
    expect(siteCommit({ SOURCE_COMMIT: sha } as never)).toBe("c6027ab");
    expect(siteCommit({ VERCEL_GIT_COMMIT_SHA: "not a sha" } as never)).toBe(
      "",
    );
    expect(siteCommit({} as never)).toBe("");
  });

  it("CHANGELOG.md's newest section is the current version, in Turkish", () => {
    const log = readFileSync(`${root}CHANGELOG.md`, "utf8");
    const first = log.match(/^## (\d+\.\d+\.\d+)(?: \((.+)\))?$/m);
    expect(first?.[1]).toBe(SITE_VERSION);
    expect(first?.[2]).toMatch(
      /^\d{1,2} (Ocak|Şubat|Mart|Nisan|Mayıs|Haziran|Temmuz|Ağustos|Eylül|Ekim|Kasım|Aralık) \d{4}$/,
    );
  });

  it("no customer-facing source imports the version file", () => {
    // Only the admin settings page may read it.
    const out = execSync(`grep -rl "lib/version" src || true`, { cwd: root })
      .toString()
      .trim()
      .split("\n")
      .filter(Boolean);
    expect(out.every((f) => f.startsWith("src/app/admin/"))).toBe(true);
  });
});
