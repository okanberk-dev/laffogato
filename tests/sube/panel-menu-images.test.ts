import { beforeEach, describe, expect, it, vi } from "vitest";

import { imageVersion } from "@/lib/admin/image-bytes";
import { menuImagePath, servedImage } from "@/lib/admin/image-url";

// Panelin okumasındaki görsel adresleri (S2, 30 Kas 2026;
// src/lib/admin/menu-panel-images.ts): liste sorguları data URL'i
// veritabanından hiç çekmez; yüklenmiş fotoğrafın damgası (id, updatedAt)
// başına bir kez okunur ve Data Cache'te kalır. Veritabanı ve önbellek
// bellekte taklit.

interface Filter {
  op: "eq" | "ilike" | "any";
  column?: string;
  value: unknown;
}

const fake = vi.hoisted(() => ({
  rows: [] as Array<{ id: string; image: string; updatedAt: string }>,
  queries: [] as Array<{ columns: string; filters: Filter[]; bytes: number }>,
  cache: new Map<string, unknown>(),
}));

function like(value: string, pattern: string): boolean {
  const prefix = pattern.replace(/%$/, "").toLowerCase();
  return value.toLowerCase().startsWith(prefix);
}

function matches(row: Record<string, string>, f: Filter): boolean {
  if (f.op === "eq") return row[f.column!] === f.value;
  if (f.op === "ilike") return like(row[f.column!] ?? "", String(f.value));
  return (f.value as Filter[]).some((c) => matches(row, c));
}

vi.mock("@/lib/db", () => {
  class Query {
    filters: Filter[] = [];
    single = false;
    constructor(private readonly columns: string) {}
    eq(column: string, value: unknown) {
      this.filters.push({ op: "eq", column, value });
      return this;
    }
    ilike(column: string, value: string) {
      this.filters.push({ op: "ilike", column, value });
      return this;
    }
    anyOf(conditions: Array<{ column: string; op: string; value: unknown }>) {
      this.filters.push({ op: "any", value: conditions as Filter[] });
      return this;
    }
    maybeSingle() {
      this.single = true;
      return this;
    }
    then<R>(resolve: (v: unknown) => R) {
      const cols = this.columns.split(",").map((c) => c.trim());
      const data = fake.rows
        .filter((r) => this.filters.every((f) => matches(r, f)))
        .map((r) =>
          Object.fromEntries(
            cols.map((c) => [c, (r as Record<string, string>)[c]]),
          ),
        );
      fake.queries.push({
        columns: this.columns,
        filters: this.filters,
        bytes: Buffer.byteLength(JSON.stringify(data)),
      });
      return Promise.resolve({
        data: this.single ? (data[0] ?? null) : data,
        error: null,
        status: 200,
      }).then(resolve);
    }
  }
  return {
    TABLES: { menuItems: "menu_items" },
    getDb: () => ({
      from: () => ({ select: (columns: string) => new Query(columns) }),
    }),
  };
});

// The Data Cache: keyed by name and arguments, as unstable_cache is.
vi.mock("@/lib/cache/presentation", () => ({
  presentationCache:
    <A extends unknown[], T>(name: string, fn: (...a: A) => Promise<T>) =>
    async (...args: A): Promise<T> => {
      const key = JSON.stringify([name, ...args]);
      if (!fake.cache.has(key)) fake.cache.set(key, await fn(...args));
      return fake.cache.get(key) as T;
    },
}));

const DATA_PHOTO = `data:image/webp;base64,${"QUJD".repeat(50_000)}`;
const R2_PHOTO =
  "https://pub-0123456789abcdef.r2.dev/img/6f1c2a9d3b40e1a2.webp";

beforeEach(() => {
  fake.queries.length = 0;
  fake.cache.clear();
  fake.rows = [
    { id: "mnu-0001", image: R2_PHOTO, updatedAt: "2026-11-20T08:00:00.000Z" },
    {
      id: "mnu-0002",
      image: DATA_PHOTO,
      updatedAt: "2026-11-21T08:00:00.000Z",
    },
    { id: "mnu-0003", image: "", updatedAt: "2026-11-21T08:00:00.000Z" },
    {
      id: "mnu-0004",
      image: "/menu/latte.webp",
      updatedAt: "2026-11-21T08:00:00.000Z",
    },
    {
      id: "mnu-0005",
      image: "data:text/html,<b>x</b>",
      updatedAt: "2026-11-21T08:00:00.000Z",
    },
  ];
});

describe("listMenuImagesForPanel", () => {
  it("müşteri menüsünün adresleri; görselsiz ve adres olmayan kalem haritada yok", async () => {
    const { listMenuImagesForPanel } =
      await import("@/lib/admin/menu-panel-images");
    const map = await listMenuImagesForPanel();
    expect(Object.fromEntries(map)).toEqual({
      "mnu-0001": R2_PHOTO,
      "mnu-0002": servedImage(
        DATA_PHOTO,
        menuImagePath("mnu-0002", imageVersion(DATA_PHOTO)),
      ),
      "mnu-0004": "/menu/latte.webp",
    });
    for (const address of map.values()) {
      expect(address.startsWith("data:")).toBe(false);
    }
  });

  it("liste sorguları data URL'i çekmez; damga kalem başına bir kez okunur, sonra önbellekten", async () => {
    const { listMenuImagesForPanel } =
      await import("@/lib/admin/menu-panel-images");
    await listMenuImagesForPanel();
    await listMenuImagesForPanel();
    await listMenuImagesForPanel();
    const lists = fake.queries.filter(
      (q) => !q.filters.some((f) => f.op === "eq"),
    );
    expect(lists).toHaveLength(6);
    for (const q of lists) expect(q.bytes).toBeLessThan(1000);
    // The uploaded photo's list query names its id and stamp time only.
    expect(
      lists.filter((q) => q.filters.some((f) => f.op === "ilike")),
    ).toEqual(
      Array(3).fill(expect.objectContaining({ columns: "id, updatedAt" })),
    );
    // The photo itself: one read in three panel reads.
    const photoReads = fake.queries.filter((q) => q.columns === "image");
    expect(photoReads).toHaveLength(1);
    expect(photoReads[0].filters).toEqual([
      { op: "eq", column: "id", value: "mnu-0002" },
      { op: "eq", column: "updatedAt", value: "2026-11-21T08:00:00.000Z" },
    ]);
  });

  it("fotoğraf değişince (updatedAt) yeni damga, yeni adres", async () => {
    const { listMenuImagesForPanel } =
      await import("@/lib/admin/menu-panel-images");
    const first = (await listMenuImagesForPanel()).get("mnu-0002");
    const next = `data:image/webp;base64,${"WFla".repeat(1000)}`;
    fake.rows[1] = {
      ...fake.rows[1],
      image: next,
      updatedAt: "2026-11-30T09:00:00.000Z",
    };
    const second = (await listMenuImagesForPanel()).get("mnu-0002");
    expect(second).not.toBe(first);
    expect(second).toBe(menuImagePath("mnu-0002", imageVersion(next)));
  });

  it("tek kalem: yalnız o kalemin sorguları", async () => {
    const { listMenuImagesForPanel } =
      await import("@/lib/admin/menu-panel-images");
    expect(
      Object.fromEntries(await listMenuImagesForPanel("mnu-0001")),
    ).toEqual({
      "mnu-0001": R2_PHOTO,
    });
    expect(await listMenuImagesForPanel("mnu-0003")).toEqual(new Map());
  });
});
