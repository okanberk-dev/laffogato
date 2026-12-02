import { describe, expect, it } from "vitest";

import {
  MAX_ORDER_NOTIFY_EMAILS,
  normalizeNotifyBranches,
  recipientSourcesForBranch,
  resolveStaffRecipients,
  type NotifyAccount,
  type RecipientSettings,
} from "@/lib/email/staff-order-notice-core";

const KNOWN = ["tuzla", "marina"] as const;

const panelUsers: NotifyAccount[] = [
  { email: "sahip@laffogato.net", role: "owner" },
  { email: "mudur@laffogato.net", role: "manager" },
  { email: "kasiyer@laffogato.net", role: "cashier" },
];

const general: RecipientSettings = {
  orderNotifyEnabled: true,
  orderNotifyRoles: ["owner", "manager", "cashier"],
  orderNotifyEmails: "mutfak@laffogato.net",
  notificationEmail: "operasyon@laffogato.net",
};

function mailed(settings: RecipientSettings, branch: string | undefined) {
  return resolveStaffRecipients({
    ...recipientSourcesForBranch(settings, branch, KNOWN),
    panelUsers,
    envAdmins: [],
  })
    .map((r) => r.email)
    .sort();
}

/** What the sender did before branches: the general fields, as they were. */
function mailedBefore(settings: RecipientSettings) {
  return resolveStaffRecipients({
    enabled: settings.orderNotifyEnabled,
    roles: ["owner", "manager", "cashier"],
    extraEmails: settings.orderNotifyEmails ?? "",
    notificationEmail: settings.notificationEmail ?? "",
    panelUsers,
    envAdmins: [],
  })
    .map((r) => r.email)
    .sort();
}

describe("recipientSourcesForBranch: no branch entries", () => {
  it("every branch gets exactly today's list", () => {
    const before = mailedBefore(general);
    expect(before).toEqual([
      "kasiyer@laffogato.net",
      "mudur@laffogato.net",
      "mutfak@laffogato.net",
      "operasyon@laffogato.net",
      "sahip@laffogato.net",
    ]);
    for (const settings of [
      general,
      { ...general, orderNotifyBranches: {} },
      { ...general, orderNotifyBranches: undefined },
      { ...general, orderNotifyBranches: null },
    ]) {
      expect(mailed(settings, "tuzla")).toEqual(before);
      expect(mailed(settings, "marina")).toEqual(before);
      expect(mailed(settings, undefined)).toEqual(before);
    }
  });

  it("the switch stays the general one", () => {
    const off = { ...general, orderNotifyEnabled: false };
    expect(mailed(off, "marina")).toEqual([]);
    const offWithEntry = {
      ...off,
      orderNotifyBranches: {
        marina: { roles: ["owner"], emails: "" },
      },
    };
    expect(mailed(offWithEntry, "marina")).toEqual([]);
  });
});

describe("recipientSourcesForBranch: a branch with its own list", () => {
  const settings: RecipientSettings = {
    ...general,
    orderNotifyBranches: {
      marina: { roles: ["manager"], emails: "marina-bar@laffogato.net" },
    },
  };

  it("that branch is mailed to its roles and addresses alone", () => {
    expect(mailed(settings, "marina")).toEqual([
      "marina-bar@laffogato.net",
      "mudur@laffogato.net",
    ]);
  });

  it("the general roles, extras and operations address stay out of it", () => {
    const src = recipientSourcesForBranch(settings, "marina", KNOWN);
    expect(src.roles).toEqual(["manager"]);
    expect(src.extraEmails).toBe("marina-bar@laffogato.net");
    expect(src.notificationEmail).toBe("");
    expect(src.enabled).toBe(true);
  });

  it("the other branch is untouched", () => {
    expect(mailed(settings, "tuzla")).toEqual(mailedBefore(general));
  });

  it("an order without a branch is Tuzla's", () => {
    const tuzlaOwn: RecipientSettings = {
      ...general,
      orderNotifyBranches: {
        tuzla: { roles: ["owner"], emails: "" },
      },
    };
    for (const branch of [undefined, null, "", "  "]) {
      expect(
        resolveStaffRecipients({
          ...recipientSourcesForBranch(tuzlaOwn, branch, KNOWN),
          panelUsers,
          envAdmins: [],
        }).map((r) => r.email),
      ).toEqual(["sahip@laffogato.net"]);
    }
    // And a Marina entry does not catch a branchless order.
    expect(mailed(settings, undefined)).toEqual(mailedBefore(general));
  });

  it("an entry with nobody in it mails nobody (it is not the general list)", () => {
    const empty: RecipientSettings = {
      ...general,
      orderNotifyBranches: { marina: { roles: [], emails: "" } },
    };
    expect(mailed(empty, "marina")).toEqual([]);
    expect(mailed(empty, "tuzla")).toEqual(mailedBefore(general));
  });

  it("a personal mailbox in a branch's list is still never mailed", () => {
    const gmail: RecipientSettings = {
      ...general,
      orderNotifyBranches: {
        marina: { roles: [], emails: "biri@gmail.com\nbar@laffogato.net" },
      },
    };
    expect(mailed(gmail, "marina")).toEqual(["bar@laffogato.net"]);
  });

  it("a branch id is read in lower case", () => {
    expect(mailed(settings, "MARINA")).toEqual(mailed(settings, "marina"));
  });
});

describe("recipientSourcesForBranch: unknown branches", () => {
  it("an entry of a branch the site does not know is ignored", () => {
    const settings: RecipientSettings = {
      ...general,
      orderNotifyBranches: {
        bodrum: { roles: ["owner"], emails: "" },
      },
    };
    // Not in `known`: its order reads the general list, and so does a known one.
    expect(mailed(settings, "bodrum")).toEqual(mailedBefore(general));
    expect(mailed(settings, "tuzla")).toEqual(mailedBefore(general));
  });

  it("a known branch added later (SITE_BRANCHES) uses its entry", () => {
    const settings: RecipientSettings = {
      ...general,
      orderNotifyBranches: { bodrum: { roles: ["owner"], emails: "" } },
    };
    const src = recipientSourcesForBranch(settings, "bodrum", [
      "tuzla",
      "marina",
      "bodrum",
    ]);
    expect(src.roles).toEqual(["owner"]);
  });

  it("the default `known` is SITE_BRANCHES (tuzla, marina)", () => {
    const settings: RecipientSettings = {
      ...general,
      orderNotifyBranches: { marina: { roles: ["owner"], emails: "" } },
    };
    expect(recipientSourcesForBranch(settings, "marina").roles).toEqual([
      "owner",
    ]);
  });
});

describe("normalizeNotifyBranches: damaged values are safe", () => {
  it("anything that is not an object reads as {}", () => {
    for (const raw of [
      undefined,
      null,
      7,
      true,
      [],
      [{ roles: ["owner"] }],
      "",
      "not json",
      "[1,2]",
      "null",
    ]) {
      expect(normalizeNotifyBranches(raw)).toEqual({});
    }
  });

  it("a JSON string is read", () => {
    expect(
      normalizeNotifyBranches(
        JSON.stringify({ marina: { roles: ["owner"], emails: "a@b.co" } }),
      ),
    ).toEqual({ marina: { roles: ["owner"], emails: "a@b.co" } });
  });

  it("a damaged entry is dropped, so the branch falls back to the general list", () => {
    const out = normalizeNotifyBranches({
      marina: "owner",
      tuzla: { emails: "a@b.co" }, // no roles array
      bad: null,
      "Bad Id": { roles: ["owner"], emails: "" },
      "1x": { roles: ["owner"], emails: "" },
      ok: { roles: ["owner"], emails: "" },
    });
    expect(Object.keys(out)).toEqual(["ok"]);
    const settings: RecipientSettings = {
      ...general,
      orderNotifyBranches: { marina: "owner", tuzla: { emails: "a@b.co" } },
    };
    expect(mailed(settings, "marina")).toEqual(mailedBefore(general));
    expect(mailed(settings, "tuzla")).toEqual(mailedBefore(general));
  });

  it("roles: unknown and repeated roles go, the panel's order stays", () => {
    const out = normalizeNotifyBranches({
      marina: {
        roles: ["cashier", "root", "owner", "owner", 5, null],
        emails: "",
      },
    });
    expect(out.marina.roles).toEqual(["owner", "cashier"]);
  });

  it("emails: missing or not text read as none, bad ones are dropped, the list is capped", () => {
    expect(
      normalizeNotifyBranches({ marina: { roles: [] } }).marina.emails,
    ).toBe("");
    expect(
      normalizeNotifyBranches({ marina: { roles: [], emails: 5 } }).marina
        .emails,
    ).toBe("");
    expect(
      normalizeNotifyBranches({
        marina: { roles: [], emails: "A@B.co, nonsense; a@b.co\nc@d.co" },
      }).marina.emails,
    ).toBe("a@b.co\nc@d.co");
    const many = Array.from({ length: MAX_ORDER_NOTIFY_EMAILS + 5 }, (_, i) => {
      return `kisi${i}@laffogato.net`;
    }).join("\n");
    expect(
      normalizeNotifyBranches({
        marina: { roles: [], emails: many },
      }).marina.emails.split("\n"),
    ).toHaveLength(MAX_ORDER_NOTIFY_EMAILS);
  });
});
