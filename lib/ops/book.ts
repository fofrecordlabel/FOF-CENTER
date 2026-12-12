import { query } from "@/lib/pg";
import type {
  OpsAgent,
  OpsApproval,
  OpsCheck,
  OpsEvent,
  OpsLedger,
  OpsMessage,
  OpsOpportunity,
  OpsReport,
  OpsSite,
  OpsTask,
} from "@/lib/ops/types";

const KEY = "ops_store";

export type OpsBook = {
  agents: OpsAgent[];
  tasks: OpsTask[];
  events: OpsEvent[];
  messages: OpsMessage[];
  approvals: OpsApproval[];
  sites: OpsSite[];
  checks: OpsCheck[];
  ledger: OpsLedger[];
  opportunities: OpsOpportunity[];
  reports: OpsReport[];
  settings: Array<{ name: string; value: string }>;
};

export function emptyBook(): OpsBook {
  return {
    agents: [],
    tasks: [],
    events: [],
    messages: [],
    approvals: [],
    sites: [],
    checks: [],
    ledger: [],
    opportunities: [],
    reports: [],
    settings: [],
  };
}

function trim(book: OpsBook) {
  book.events = book.events.slice(-400);
  book.tasks = book.tasks.slice(-300);
  book.messages = book.messages.slice(-200);
  book.checks = book.checks.slice(-200);
  book.approvals = book.approvals.slice(-200);
}

export async function loadBook(): Promise<OpsBook> {
  const rows = await query<{ value: string }>("SELECT value FROM desk.meta WHERE name = ?", [KEY]);
  if (!rows[0]?.value) return emptyBook();
  try {
    const parsed = JSON.parse(rows[0].value) as Partial<OpsBook>;
    return { ...emptyBook(), ...parsed };
  } catch {
    return emptyBook();
  }
}

export async function saveBook(book: OpsBook) {
  trim(book);
  await query(
    `INSERT INTO desk.meta (name, value) VALUES (?, ?)
     ON CONFLICT (name) DO UPDATE SET value = EXCLUDED.value`,
    [KEY, JSON.stringify(book)]
  );
}

export async function editBook<T>(change: (book: OpsBook) => T): Promise<T> {
  const book = await loadBook();
  const result = change(book);
  await saveBook(book);
  return result;
}
