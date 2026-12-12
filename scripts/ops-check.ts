import assert from "node:assert/strict";
import { readFileSync, readdirSync } from "node:fs";
import { join } from "node:path";
import { describe, it } from "node:test";
import {
  actionItems,
  assessTerms,
  classifyMessage,
  decodeHeader,
  draftReply,
  extractDeadline,
  extractMoneyCents,
  fingerprint,
  followUpDay,
  isRobotAddress,
  listenerDelta,
  marketingPosition,
  marketingSpend,
  opportunityKind,
  parseAddress,
} from "../lib/ops/intel";
import {
  allowedSiteUrl,
  decide,
  eventDisposition,
  isPrivateAddress,
  RED_HANDLERS,
  secretMatches,
  YELLOW_HANDLERS,
} from "../lib/ops/policy";
import { jobKey, retryAt } from "../lib/ops/time";

function tree(dir: string): string[] {
  const files: string[] = [];
  for (const entry of readdirSync(dir, { withFileTypes: true })) {
    const path = join(dir, entry.name);
    if (entry.isDirectory()) files.push(...tree(path));
    else if (/\.(ts|tsx)$/.test(entry.name)) files.push(path);
  }
  return files;
}

describe("permissions", () => {
  it("keeps red work blocked after approval", () => {
    for (const handler of RED_HANDLERS) {
      assert.equal(decide(handler, true), "blocked");
      assert.equal(decide(handler, false), "blocked");
    }
  });

  it("holds yellow work until it is approved", () => {
    for (const handler of YELLOW_HANDLERS) {
      assert.equal(decide(handler, false), "hold");
      assert.equal(decide(handler, true), "run");
    }
  });

  it("blocks unknown handlers", () => {
    assert.equal(decide("green.report", true), "blocked");
    assert.equal(decide("send_email", true), "blocked");
    assert.equal(decide("", true), "blocked");
  });

  it("sorts incoming events", () => {
    assert.equal(eventDisposition("email.received"), "accept");
    assert.equal(eventDisposition("opportunity.spotted"), "accept");
    assert.equal(eventDisposition("site.ping"), "accept");
    assert.equal(eventDisposition("email.send"), "block");
    assert.equal(eventDisposition("payment.transfer"), "block");
    assert.equal(eventDisposition("contract.sign"), "block");
    assert.equal(eventDisposition("dns.change"), "block");
    assert.equal(eventDisposition("record.delete"), "block");
    assert.equal(eventDisposition("deal.accept"), "block");
    assert.equal(eventDisposition("something.else"), "reject");
  });

  it("compares secrets without accepting a different length", () => {
    assert.equal(secretMatches("desk-secret", "desk-secret"), true);
    assert.equal(secretMatches("desk-secret", "desk-secreT"), false);
    assert.equal(secretMatches("desk-secret", "short"), false);
    assert.equal(secretMatches(undefined, "desk-secret"), false);
  });
});

describe("scheduling", () => {
  it("keys hourly work in Eastern time", () => {
    assert.equal(jobKey("website.check", "hour", new Date("2026-12-11T15:00:00Z")), "website.check:2026-12-11:10");
    assert.equal(jobKey("music.report", "day", new Date("2026-12-11T15:00:00Z")), "music.report:2026-12-11");
  });

  it("waits longer after each failed try", () => {
    const start = Date.parse("2026-12-11T15:00:00Z");
    assert.equal(retryAt(1, start), "2026-12-11T15:15:00.000Z");
    assert.equal(retryAt(2, start), "2026-12-11T16:00:00.000Z");
  });
});

describe("email intelligence", () => {
  it("classifies the business categories", () => {
    assert.equal(classifyMessage("Invoice 1042 for $1,250 due 2026-12-20"), "invoice");
    assert.equal(classifyMessage("We would love to book BIGDEUCEFOF for a live show in Atlanta"), "booking");
    assert.equal(classifyMessage("DistroKid distribution offer for the new single"), "distribution");
    assert.equal(classifyMessage("Playlist pitching campaign for your new single"), "marketing");
    assert.equal(classifyMessage("Unsubscribe from this crypto airdrop"), "spam");
    assert.equal(classifyMessage("Hello, are you open to a conversation about the next record?"), "inquiry");
  });

  it("extracts money and deadlines", () => {
    assert.equal(extractMoneyCents("Please remit $1,250.50"), 125050);
    assert.equal(extractMoneyCents("Fee is $1500"), 150000);
    assert.equal(extractMoneyCents("no money here"), null);
    assert.equal(extractDeadline("due 2026-12-20"), "2026-12-20");
    assert.equal(extractDeadline("by December 20, 2026"), "2026-12-20");
    assert.equal(extractDeadline("before 12/20/2026"), "2026-12-20");
  });

  it("parses a from header and skips robot addresses", () => {
    assert.deepEqual(parseAddress('"Ada Lovelace" <Ada@Venue.com>'), { name: "Ada Lovelace", email: "ada@venue.com" });
    assert.equal(decodeHeader("=?UTF-8?B?Qm9va2luZyBpbnF1aXJ5?="), "Booking inquiry");
    assert.equal(isRobotAddress("noreply@venue.com"), true);
    assert.equal(isRobotAddress("bookings@venue.com"), false);
  });

  it("writes a draft and leaves spam unanswered", () => {
    const draft = draftReply({ category: "invoice", subject: "Invoice 10", fromName: "Ada Lovelace" });
    assert.equal(draft.subject, "Re: Invoice 10");
    assert.match(draft.body, /No payment has been made/);
    assert.deepEqual(draftReply({ category: "spam", subject: "Buy followers", fromName: null }), { subject: "", body: "" });
    assert.deepEqual(actionItems({ category: "spam", deadline: "2026-12-20", amountCents: 100 }), []);
  });

  it("turns deal mail into an opportunity and leaves marketing mail out", () => {
    assert.equal(opportunityKind("booking", "publishing split and a booking"), "booking");
    assert.equal(opportunityKind("inquiry", "sync license for the hook"), "licensing");
    assert.equal(opportunityKind("marketing", "playlist pitching"), null);
    assert.equal(opportunityKind("invoice", "invoice attached"), null);
  });

  it("flags ownership language", () => {
    const high = assessTerms("Exclusive in perpetuity master buyout and work for hire");
    assert.equal(high.risk, "high");
    assert.ok(high.flags.includes("Perpetual term"));
    assert.ok(high.flags.includes("Buyout"));
    assert.equal(assessTerms("exclusive for one single").risk, "watch");
    assert.equal(assessTerms("Friday show at the venue, $1500").risk, "none");
  });

  it("keeps a stable fingerprint", () => {
    assert.equal(fingerprint(["A", "B"]), fingerprint(["A", "B"]));
    assert.notEqual(fingerprint(["A", "B"]), fingerprint(["A", "C"]));
    assert.equal(followUpDay("2026-12-11"), "2026-12-14");
  });
});

describe("money and listeners", () => {
  it("counts marketing spend against capital", () => {
    const spent = marketingSpend(
      [
        { category: "ads", amount_cents: 4000, spent_on: "2026-12-02" },
        { category: "studio", amount_cents: 9000, spent_on: "2026-12-02" },
        { category: "ads", amount_cents: 1000, spent_on: "2026-11-02" },
      ],
      [{ category: "marketing", amount_cents: 2500, status: "active" }, { category: "marketing", amount_cents: 2500, status: "paused" }],
      "2026-12"
    );
    assert.equal(spent, 6500);
    assert.deepEqual(marketingPosition(10000, spent), { budget: 10000, spent: 6500, left: 3500 });
    assert.equal(marketingPosition(null, spent).left, null);
  });

  it("reads the listener move from the last two logs", () => {
    assert.equal(
      listenerDelta([
        { log_date: "2026-12-01", created_at: "2026-12-01T00:00:00Z", listeners: 100 },
        { log_date: "2026-12-02", created_at: "2026-12-02T00:00:00Z", listeners: 80 },
      ]),
      -20
    );
  });
});

describe("site addresses", () => {
  it("allows public hosts and refuses local targets", () => {
    assert.equal(allowedSiteUrl("https://bigdeucefof.com"), "https://bigdeucefof.com");
    assert.equal(allowedSiteUrl("https://fofrecords.com/path/"), "https://fofrecords.com/path");
    assert.equal(allowedSiteUrl("http://localhost:3000"), null);
    assert.equal(allowedSiteUrl("http://127.0.0.1"), null);
    assert.equal(allowedSiteUrl("http://169.254.169.254"), null);
    assert.equal(allowedSiteUrl("https://user:pass@example.com"), null);
    assert.equal(allowedSiteUrl("file:///etc/passwd"), null);
    assert.equal(isPrivateAddress("10.1.1.1"), true);
    assert.equal(isPrivateAddress("192.168.0.5"), true);
    assert.equal(isPrivateAddress("172.16.0.1"), true);
    assert.equal(isPrivateAddress("8.8.8.8"), false);
  });
});

describe("source guard", () => {
  it("keeps the Gmail send call inside the mailbox module", () => {
    const root = join(import.meta.dirname, "..");
    const files = [...tree(join(root, "lib/ops")), ...tree(join(root, "app/ops")), ...tree(join(root, "app/api/ops")), ...tree(join(root, "app/api/cron/ops"))];
    const sendMarks = ["messages/send", "gmail.send"];
    for (const file of files) {
      const source = readFileSync(file, "utf8");
      const relative = file.slice(root.length + 1);
      for (const mark of sendMarks) {
        assert.equal(source.includes(mark), relative === "lib/ops/gmail.ts", `${relative} ${mark}`);
      }
      for (const banned of ["gmail.modify", "addOrder(", "DELETE FROM", "/dns"]) {
        assert.equal(source.includes(banned), false, `${relative} ${banned}`);
      }
    }
    const actions = readFileSync(join(root, "lib/ops/actions.ts"), "utf8");
    const engine = readFileSync(join(root, "lib/ops/engine.ts"), "utf8");
    const events = readFileSync(join(root, "app/api/ops/events/route.ts"), "utf8");
    assert.equal(actions.includes("sendGmailMessage"), true);
    assert.equal(engine.includes("sendGmailMessage"), false);
    assert.equal(events.includes("sendGmailMessage"), false);
    assert.equal(eventDisposition("email.send"), "block");
  });

  it("schedules the cycle on the desk site and leaves the webhook outside the lock", () => {
    const root = join(import.meta.dirname, "..");
    const schedule = readFileSync(join(root, "netlify/functions/ops-cycle.mjs"), "utf8");
    const gate = readFileSync(join(root, "middleware.ts"), "utf8");
    assert.equal(schedule.includes('schedule: "15 */3 * * *"'), true);
    assert.equal(gate.includes("api/ops/events"), true);
    assert.equal(gate.includes("api/cron"), true);
  });
});
