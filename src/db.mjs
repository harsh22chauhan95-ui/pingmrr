import fs from "node:fs";
import path from "node:path";
import crypto from "node:crypto";
import { DatabaseSync } from "node:sqlite";
import { SAMPLE_EVENTS } from "./sample-events.mjs";

export function openDatabase(dbPath, { seedDemo = true } = {}) {
  if (dbPath !== ":memory:") {
    fs.mkdirSync(path.dirname(dbPath), { recursive: true });
  }

  const db = new DatabaseSync(dbPath);
  if (dbPath !== ":memory:") {
    db.exec("PRAGMA journal_mode = WAL;");
  }
  db.exec(`

    CREATE TABLE IF NOT EXISTS events (
      id TEXT PRIMARY KEY,
      provider TEXT NOT NULL,
      event_type TEXT NOT NULL,
      raw_event_name TEXT NOT NULL,
      product_name TEXT NOT NULL,
      plan_name TEXT NOT NULL,
      billing_interval TEXT NOT NULL DEFAULT 'month',
      amount_cents INTEGER NOT NULL DEFAULT 0,
      currency TEXT NOT NULL DEFAULT 'USD',
      amount_usd_cents INTEGER NOT NULL DEFAULT 0,
      customer_email TEXT NOT NULL DEFAULT '',
      customer_name TEXT NOT NULL DEFAULT '',
      country TEXT NOT NULL DEFAULT '',
      invoice_url TEXT NOT NULL DEFAULT '',
      occurred_at TEXT NOT NULL,
      is_demo INTEGER NOT NULL DEFAULT 0,
      recovered INTEGER NOT NULL DEFAULT 0,
      payload_json TEXT NOT NULL DEFAULT '{}',
      created_at TEXT NOT NULL
    );

    CREATE TABLE IF NOT EXISTS channels (
      id TEXT PRIMARY KEY,
      kind TEXT NOT NULL,
      label TEXT NOT NULL,
      target TEXT NOT NULL,
      enabled INTEGER NOT NULL DEFAULT 1,
      extra_json TEXT NOT NULL DEFAULT '{}',
      updated_at TEXT NOT NULL
    );

    CREATE TABLE IF NOT EXISTS deliveries (
      id TEXT PRIMARY KEY,
      event_id TEXT NOT NULL,
      channel_id TEXT NOT NULL,
      channel_kind TEXT NOT NULL,
      status TEXT NOT NULL,
      detail TEXT NOT NULL DEFAULT '',
      created_at TEXT NOT NULL
    );

    CREATE TABLE IF NOT EXISTS waitlist (
      id TEXT PRIMARY KEY,
      email TEXT NOT NULL UNIQUE,
      providers_csv TEXT NOT NULL DEFAULT '',
      mrr_band TEXT NOT NULL DEFAULT '',
      source TEXT NOT NULL DEFAULT 'landing',
      created_at TEXT NOT NULL
    );
  `);

  const countRow = db.prepare("SELECT COUNT(*) AS count FROM events").get();
  if (seedDemo && Number(countRow.count) === 0) {
    const insertEvent = db.prepare(`
      INSERT INTO events (
        id, provider, event_type, raw_event_name, product_name, plan_name,
        billing_interval, amount_cents, currency, amount_usd_cents,
        customer_email, customer_name, country, invoice_url, occurred_at,
        is_demo, recovered, payload_json, created_at
      ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
    `);
    const now = Date.now();
    for (let i = 0; i < SAMPLE_EVENTS.length; i += 1) {
      const ev = SAMPLE_EVENTS[i];
      const occurredAt = new Date(now - ev.minutesAgo * 60_000).toISOString();
      insertEvent.run(
        `demo_${i + 1}`,
        ev.provider,
        ev.eventType,
        ev.rawEventName,
        ev.productName,
        ev.planName,
        ev.interval,
        ev.amountCents,
        ev.currency,
        ev.amountUsdCents,
        ev.customerEmail,
        ev.customerName,
        ev.country,
        ev.invoiceUrl,
        occurredAt,
        1,
        0,
        JSON.stringify(ev.rawPreview || {}),
        occurredAt
      );
    }
  }

  return createRepository(db);
}

function mapEventRow(row) {
  if (!row) return null;
  return {
    id: row.id,
    provider: row.provider,
    eventType: row.event_type,
    rawEventName: row.raw_event_name,
    productName: row.product_name,
    planName: row.plan_name,
    interval: row.billing_interval,
    amountCents: Number(row.amount_cents),
    currency: row.currency,
    amountUsdCents: Number(row.amount_usd_cents),
    customerEmail: row.customer_email,
    customerName: row.customer_name,
    country: row.country,
    invoiceUrl: row.invoice_url,
    occurredAt: row.occurred_at,
    isDemo: Boolean(row.is_demo),
    recovered: Boolean(row.recovered),
    createdAt: row.created_at
  };
}

function mapChannelRow(row) {
  let extra = {};
  try {
    extra = JSON.parse(row.extra_json || "{}");
  } catch {
    extra = {};
  }
  return {
    id: row.id,
    kind: row.kind,
    label: row.label,
    target: row.target,
    enabled: Boolean(row.enabled),
    extra,
    updatedAt: row.updated_at
  };
}

export function createRepository(db) {
  return {
    close() {
      db.close();
    },

    insertEvent(event, { isDemo = false, rawPayload = {} } = {}) {
      const id = event.id || `evt_${crypto.randomBytes(6).toString("hex")}`;
      const now = new Date().toISOString();
      db.prepare(`
        INSERT INTO events (
          id, provider, event_type, raw_event_name, product_name, plan_name,
          billing_interval, amount_cents, currency, amount_usd_cents,
          customer_email, customer_name, country, invoice_url, occurred_at,
          is_demo, recovered, payload_json, created_at
        ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, 0, ?, ?)
      `).run(
        id,
        event.provider,
        event.eventType,
        event.rawEventName || event.eventType,
        event.productName || "SaaS Product",
        event.planName || "Pro",
        event.interval || "month",
        Math.round(Number(event.amountCents || 0)),
        (event.currency || "USD").toUpperCase(),
        Math.round(Number(event.amountUsdCents ?? event.amountCents ?? 0)),
        event.customerEmail || "",
        event.customerName || "",
        event.country || "",
        event.invoiceUrl || "",
        event.occurredAt || now,
        isDemo ? 1 : 0,
        JSON.stringify(rawPayload),
        now
      );
      return this.getEventById(id);
    },

    getEventById(id) {
      const row = db.prepare("SELECT * FROM events WHERE id = ?").get(id);
      return mapEventRow(row);
    },

    markEventRecovered(id, recovered = true) {
      db.prepare("UPDATE events SET recovered = ? WHERE id = ?").run(recovered ? 1 : 0, id);
      return this.getEventById(id);
    },

    listEvents({ limit = 50, provider = "", eventType = "" } = {}) {
      const clauses = [];
      const params = [];
      if (provider) {
        clauses.push("provider = ?");
        params.push(provider);
      }
      if (eventType) {
        clauses.push("event_type = ?");
        params.push(eventType);
      }
      const where = clauses.length ? `WHERE ${clauses.join(" AND ")}` : "";
      params.push(Math.min(Math.max(Number(limit) || 50, 1), 200));
      const rows = db
        .prepare(`SELECT * FROM events ${where} ORDER BY occurred_at DESC, created_at DESC LIMIT ?`)
        .all(...params);
      return rows.map(mapEventRow);
    },

    listChannels() {
      const rows = db.prepare("SELECT * FROM channels ORDER BY updated_at DESC").all();
      return rows.map(mapChannelRow);
    },

    upsertChannel({ id, kind, label, target, enabled = true, extra = {} }) {
      const channelId = id || `ch_${kind}`;
      const now = new Date().toISOString();
      db.prepare(`
        INSERT INTO channels (id, kind, label, target, enabled, extra_json, updated_at)
        VALUES (?, ?, ?, ?, ?, ?, ?)
        ON CONFLICT(id) DO UPDATE SET
          kind = excluded.kind,
          label = excluded.label,
          target = excluded.target,
          enabled = excluded.enabled,
          extra_json = excluded.extra_json,
          updated_at = excluded.updated_at
      `).run(channelId, kind, label, target, enabled ? 1 : 0, JSON.stringify(extra), now);
      const row = db.prepare("SELECT * FROM channels WHERE id = ?").get(channelId);
      return mapChannelRow(row);
    },

    deleteChannel(id) {
      db.prepare("DELETE FROM channels WHERE id = ?").run(id);
    },

    recordDelivery({ eventId, channelId, channelKind, status, detail = "" }) {
      const id = `del_${crypto.randomBytes(5).toString("hex")}`;
      db.prepare(`
        INSERT INTO deliveries (id, event_id, channel_id, channel_kind, status, detail, created_at)
        VALUES (?, ?, ?, ?, ?, ?, ?)
      `).run(id, eventId, channelId, channelKind, status, String(detail).slice(0, 500), new Date().toISOString());
    },

    listRecentDeliveries(limit = 20) {
      return db
        .prepare("SELECT * FROM deliveries ORDER BY created_at DESC LIMIT ?")
        .all(Math.min(Number(limit) || 20, 100));
    },

    addWaitlist({ email, providers = [], mrrBand = "", source = "landing" }) {
      const cleanEmail = String(email || "").trim().toLowerCase();
      if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(cleanEmail)) {
        throw new Error("Please enter a valid email address.");
      }
      const existing = db.prepare("SELECT * FROM waitlist WHERE email = ?").get(cleanEmail);
      if (existing) {
        return { duplicate: true, entry: existing };
      }
      const id = `wl_${crypto.randomBytes(5).toString("hex")}`;
      const now = new Date().toISOString();
      const providersCsv = Array.isArray(providers) ? providers.join(",") : String(providers || "");
      db.prepare(`
        INSERT INTO waitlist (id, email, providers_csv, mrr_band, source, created_at)
        VALUES (?, ?, ?, ?, ?, ?)
      `).run(id, cleanEmail, providersCsv, String(mrrBand || "").slice(0, 60), String(source).slice(0, 40), now);
      return { duplicate: false, entry: db.prepare("SELECT * FROM waitlist WHERE id = ?").get(id) };
    },

    listWaitlist() {
      return db.prepare("SELECT * FROM waitlist ORDER BY created_at DESC").all();
    },

    countWaitlist() {
      return Number(db.prepare("SELECT COUNT(*) AS count FROM waitlist").get().count);
    },

    getSummary() {
      const events = this.listEvents({ limit: 200 });
      let newMrrCents = 0;
      let churnedMrrCents = 0;
      let failedAtRiskCents = 0;
      let recoveredCents = 0;
      let failedCount = 0;
      let newCount = 0;
      let cancelCount = 0;
      const byProvider = {};

      for (const ev of events) {
        const monthlyCents = ev.interval === "year" ? Math.round(ev.amountUsdCents / 12) : ev.amountUsdCents;
        if (!byProvider[ev.provider]) {
          byProvider[ev.provider] = {
            provider: ev.provider,
            newMrrCents: 0,
            churnedMrrCents: 0,
            failedAtRiskCents: 0,
            eventCount: 0
          };
        }
        byProvider[ev.provider].eventCount += 1;

        if (ev.eventType === "new_subscription" || ev.eventType === "upgrade" || ev.eventType === "renewal") {
          if (ev.eventType !== "renewal") {
            newMrrCents += monthlyCents;
            newCount += 1;
            byProvider[ev.provider].newMrrCents += monthlyCents;
          }
        } else if (ev.eventType === "subscription_cancelled") {
          churnedMrrCents += monthlyCents;
          cancelCount += 1;
          byProvider[ev.provider].churnedMrrCents += monthlyCents;
        } else if (ev.eventType === "payment_failed") {
          if (ev.recovered) {
            recoveredCents += ev.amountUsdCents;
          } else {
            failedAtRiskCents += ev.amountUsdCents;
            failedCount += 1;
            byProvider[ev.provider].failedAtRiskCents += ev.amountUsdCents;
          }
        }
      }

      // Baseline MRR keeps the demo rollup realistic for multi-product founders
      const baselineMrrCents = events.some((e) => e.isDemo) ? 584_000 : 0;
      const netMrrDeltaCents = newMrrCents - churnedMrrCents;

      return {
        totalMrrCents: Math.max(baselineMrrCents + netMrrDeltaCents, 0),
        netMrrDeltaCents,
        newMrrCents,
        churnedMrrCents,
        failedAtRiskCents,
        recoveredCents,
        newCount,
        cancelCount,
        failedCount,
        totalEvents: events.length,
        waitlistCount: this.countWaitlist(),
        byProvider: Object.values(byProvider)
      };
    }
  };
}
