#!/usr/bin/env node

/**
 * Mailnesia Scraper
 * Baca inbox sementara Mailnesia: random, list, read, dan wait.
 *
 * Usage:
 *   node mailnesia.js random
 *   node mailnesia.js list <mailbox> [--limit 50] [--page 0]
 *   node mailnesia.js read <mailbox> [id]
 *   node mailnesia.js wait <mailbox> [--timeout 60] [--interval 3] [--since <id>]
 *
 * Output CLI default JSON; pakai --text untuk format manusiawi.
 * Module ESM: createMailbox, getMessages, getMessage, waitForMessage.
 *
 * Credit: rizzDeveloperz — https://github.com/rizzDeveloperz
 */

import path from "node:path";
import { fileURLToPath } from "node:url";

const API_BASE = "https://m.mailnesia.com/api";
const WEB_BASE = "https://mailnesia.com";
const DEFAULT_TIMEOUT_MS = 20000;
const DEFAULT_LIMIT = 50;
const PAGE_SIZE = 40;
const MAILBOX_PATTERN = /^[A-Za-z0-9][A-Za-z0-9._+-]{0,63}$/;
const USER_AGENT =
  "Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/131.0.0.0 Safari/537.36";

function sleep(ms) {
  return new Promise((resolve) => setTimeout(resolve, ms));
}

function decodeEntities(value) {
  return String(value || "")
    .replace(/&quot;/gi, '"')
    .replace(/&#39;|&apos;/gi, "'")
    .replace(/&lt;/gi, "<")
    .replace(/&gt;/gi, ">")
    .replace(/&#x([0-9a-f]+);/gi, (_, hex) => {
      try {
        return String.fromCodePoint(Number.parseInt(hex, 16));
      } catch {
        return "";
      }
    })
    .replace(/&#(\d+);/g, (_, decimal) => {
      try {
        return String.fromCodePoint(Number(decimal));
      } catch {
        return "";
      }
    })
    .replace(/&amp;/gi, "&");
}

function stripTags(value) {
  return decodeEntities(String(value || "").replace(/<[^>]*>/g, " "))
    .replace(/\s+/g, " ")
    .trim();
}

export function normalizeMailbox(input) {
  const value = String(input || "").trim();
  if (!value) throw new Error("Mailbox wajib diisi.");

  const at = value.lastIndexOf("@");
  const local = at >= 0 ? value.slice(0, at) : value;
  const domain = at >= 0 ? value.slice(at + 1) : "mailnesia.com";

  if (domain && domain.toLowerCase() !== "mailnesia.com" && !domain.toLowerCase().endsWith(".mailnesia.com")) {
    throw new Error("Domain bukan Mailnesia.");
  }

  if (!MAILBOX_PATTERN.test(local)) {
    throw new Error("Format mailbox tidak valid.");
  }

  return local.toLowerCase();
}

function normalizeMessage(item) {
  return {
    id: String(item.id ?? ""),
    date: item.date || "",
    from: decodeEntities(item.from || ""),
    to: decodeEntities(item.to || ""),
    subject: decodeEntities(item.subject || "")
  };
}

function formatMailbox(mailbox, source) {
  const normalized = normalizeMailbox(mailbox);
  return {
    mailbox: normalized,
    address: `${normalized}@mailnesia.com`,
    url: `${WEB_BASE}/mailbox/${encodeURIComponent(normalized)}`,
    source
  };
}

async function fetchJson(url, { timeoutMs = DEFAULT_TIMEOUT_MS, retries = 2 } = {}) {
  let lastError;

  for (let attempt = 0; attempt <= retries; attempt += 1) {
    const controller = new AbortController();
    const timer = setTimeout(() => controller.abort(), timeoutMs);

    try {
      const response = await fetch(url, {
        headers: {
          accept: "application/json, text/plain;q=0.9",
          "user-agent": USER_AGENT,
          "accept-language": "en-US,en;q=0.9,id;q=0.8",
          "cache-control": "no-cache"
        },
        signal: controller.signal
      });

      if (response.status === 204) return null;

      if (!response.ok) {
        const body = await response.text().catch(() => "");
        const detail = body ? `: ${body.slice(0, 200)}` : "";
        throw new Error(`Mailnesia API HTTP ${response.status}${detail}`);
      }

      const text = await response.text();
      try {
        return JSON.parse(text);
      } catch {
        throw new Error("Respons Mailnesia bukan JSON valid.");
      }
    } catch (error) {
      lastError = error;
      const retryable =
        error.name === "AbortError" || /HTTP (5\d\d|429)/.test(error.message);
      if (attempt < retries && retryable) {
        await sleep(500 * (attempt + 1));
        continue;
      }
      throw error;
    } finally {
      clearTimeout(timer);
    }
  }

  throw lastError;
}

export async function createMailbox({ timeoutMs = DEFAULT_TIMEOUT_MS } = {}) {
  try {
    const controller = new AbortController();
    const timer = setTimeout(() => controller.abort(), timeoutMs);

    try {
      const response = await fetch(`${WEB_BASE}/random/`, {
        redirect: "follow",
        headers: {
          "user-agent": USER_AGENT,
          accept: "text/html,application/xhtml+xml,application/xml;q=0.9,*/*;q=0.8",
          "accept-language": "en-US,en;q=0.9,id;q=0.8"
        },
        signal: controller.signal
      });

      if (!response.ok) throw new Error(`HTTP ${response.status}`);

      const finalUrl = new URL(response.url);
      const match = finalUrl.pathname.match(/^\/mailbox\/([^/]+)/);
      if (match) return formatMailbox(decodeURIComponent(match[1]), "random");

      const html = await response.text();
      const htmlMatch = html.match(/Mail for <a[^>]*>([^<]+)</i);
      if (htmlMatch) return formatMailbox(htmlMatch[1], "random");

      throw new Error("Tidak bisa membaca mailbox dari /random/.");
    } finally {
      clearTimeout(timer);
    }
  } catch (error) {
    const mailbox = `mailnesia${Date.now().toString(36)}${Math.random().toString(36).slice(2, 8)}`;
    return formatMailbox(mailbox, "generated");
  }
}

export async function getMessages(
  mailbox,
  { limit = DEFAULT_LIMIT, page = 0, newerthan, timeoutMs = DEFAULT_TIMEOUT_MS } = {}
) {
  const normalized = normalizeMailbox(mailbox);
  const all = [];
  const maxPages = 200;
  let currentPage = Math.max(0, Number(page) || 0);

  while (limit <= 0 || all.length < limit) {
    const params = new URLSearchParams({ page: String(currentPage) });
    if (newerthan) params.set("newerthan", String(newerthan));

    const batch = await fetchJson(
      `${API_BASE}/mailbox/${encodeURIComponent(normalized)}?${params.toString()}`,
      { timeoutMs }
    );

    if (!Array.isArray(batch) || batch.length === 0) break;

    all.push(...batch.map(normalizeMessage));
    if (batch.length < PAGE_SIZE) break;
    currentPage += 1;
    if (currentPage > maxPages) break;
  }

  return limit > 0 ? all.slice(0, limit) : all;
}

export async function getMessage(mailbox, id, { timeoutMs = DEFAULT_TIMEOUT_MS } = {}) {
  const normalized = normalizeMailbox(mailbox);
  const messageId = String(id || "").trim();

  if (!/^\d+$/.test(messageId)) {
    throw new Error("ID message harus berupa angka.");
  }

  const list = await getMessages(normalized, { limit: 100, timeoutMs });
  const meta = list.find((message) => message.id === messageId) || {};

  const detail = await fetchJson(
    `${API_BASE}/mailbox/${encodeURIComponent(normalized)}/${messageId}`,
    { timeoutMs }
  );

  if (!detail || typeof detail !== "object") {
    throw new Error("Message tidak ditemukan.");
  }

  const textPlain = detail.textPlain || detail.text_plain || "";
  const textHtml = detail.textHtml || detail.text_html || "";

  return {
    id: messageId,
    from: meta.from || decodeEntities(detail.from || detail.fromAddress || ""),
    to: meta.to || decodeEntities(detail.to || detail.toAddress || ""),
    subject: meta.subject || decodeEntities(detail.subject || ""),
    date: meta.date || detail.date || "",
    text: stripTags(textPlain || textHtml || ""),
    html: textHtml || textPlain || "",
    textPlain,
    textHtml
  };
}

export async function waitForMessage(
  mailbox,
  {
    timeoutMs = 60000,
    intervalMs = 3000,
    sinceId,
    timeoutMessage,
    apiTimeoutMs = Math.min(timeoutMs, 10000)
  } = {}
) {
  const normalized = normalizeMailbox(mailbox);
  const startedAt = Date.now();
  let cursor = sinceId ? String(sinceId) : null;

  if (!cursor) {
    const initial = await getMessages(normalized, {
      limit: 1,
      timeoutMs: apiTimeoutMs
    });

    if (initial[0]) {
      return getMessage(normalized, initial[0].id, { timeoutMs: apiTimeoutMs });
    }

    cursor = "0";
  }

  while (Date.now() - startedAt < timeoutMs) {
    const messages = await getMessages(normalized, {
      limit: 10,
      newerthan: cursor,
      timeoutMs: apiTimeoutMs
    });

    if (messages.length > 0) {
      return getMessage(normalized, messages[0].id, { timeoutMs: apiTimeoutMs });
    }

    await sleep(intervalMs);
  }

  throw new Error(
    timeoutMessage || `Timeout: tidak ada email baru dalam ${Math.round(timeoutMs / 1000)} detik.`
  );
}

function printHelp() {
  console.log(`
Usage:
  node mailnesia.js random
  node mailnesia.js list <mailbox> [--limit 50] [--page 0]
  node mailnesia.js read <mailbox> [id]
  node mailnesia.js wait <mailbox> [--timeout 60] [--interval 3] [--since <id>]

Output CLI default adalah JSON. Pakai --text untuk output manusiawi.
--json masih diterima sebagai kompatibilitas.

Examples:
  node mailnesia.js random
  node mailnesia.js list hermesxjvkx1ixd@mailnesia.com
  node mailnesia.js read hermesxjvkx1ixd@mailnesia.com 1322298775
  node mailnesia.js wait hermesxjvkx1ixd@mailnesia.com --timeout 60
  node mailnesia.js list hermesxjvkx1ixd@mailnesia.com --text

As ESM:
  import { createMailbox, getMessages, getMessage, waitForMessage } from './mailnesia.js'
  const inbox = await createMailbox()
  const messages = await getMessages(inbox.mailbox)
  const mail = await getMessage(inbox.mailbox, messages[0].id)

Mailnesia is receive-only. This tool reads messages; it does not send email.
`);
}

function printMailbox(info) {
  console.log(`Mailbox : ${info.address}`);
  console.log(`URL     : ${info.url}`);
  console.log(`Sumber  : ${info.source}`);
}

function printMessages(messages) {
  if (messages.length === 0) {
    console.log("Tidak ada email.");
    return;
  }

  for (const message of messages) {
    console.log(`ID      : ${message.id}`);
    console.log(`From    : ${message.from || "-"}`);
    console.log(`To      : ${message.to || "-"}`);
    console.log(`Subject : ${message.subject || "-"}`);
    console.log(`Date    : ${message.date || "-"}`);
    console.log("-".repeat(60));
  }
}

function printMessage(message) {
  console.log(`ID      : ${message.id}`);
  console.log(`From    : ${message.from || "-"}`);
  console.log(`To      : ${message.to || "-"}`);
  console.log(`Subject : ${message.subject || "-"}`);
  console.log(`Date    : ${message.date || "-"}`);
  console.log("-".repeat(60));
  console.log(message.text || "(tidak ada isi teks)");
}

function parseOptions(argv) {
  const options = {
    command: null,
    mailbox: null,
    id: null,
    json: !argv.includes("--text"),
    limit: DEFAULT_LIMIT,
    page: 0,
    timeoutMs: 60000,
    intervalMs: 3000,
    sinceId: null
  };

  for (let index = 0; index < argv.length; index += 1) {
    const arg = argv[index];

    if (arg === "--json") {
      options.json = true;
    } else if (arg === "--text") {
      options.json = false;
    } else if (arg === "--limit") {
      const value = Number(argv[index + 1]);
      options.limit = Number.isFinite(value) ? Math.max(0, Math.floor(value)) : DEFAULT_LIMIT;
      index += 1;
    } else if (arg === "--page") {
      options.page = Math.max(0, Number(argv[index + 1]) || 0);
      index += 1;
    } else if (arg === "--timeout") {
      options.timeoutMs = Math.max(1000, Number(argv[index + 1]) * 1000 || 60000);
      index += 1;
    } else if (arg === "--interval") {
      options.intervalMs = Math.max(500, Number(argv[index + 1]) * 1000 || 3000);
      index += 1;
    } else if (arg === "--since") {
      options.sinceId = String(argv[index + 1] || "");
      index += 1;
    } else if (!arg.startsWith("--")) {
      if (!options.command) options.command = arg;
      else if (!options.mailbox) options.mailbox = arg;
      else if (!options.id) options.id = arg;
    }
  }

  return options;
}

async function main() {
  const options = parseOptions(process.argv.slice(2));

  if (process.argv.slice(2).includes("--help") || process.argv.slice(2).includes("-h")) {
    printHelp();
    return;
  }

  if (!options.command) {
    printHelp();
    process.exitCode = 1;
    return;
  }

  try {
    if (options.command === "random" || options.command === "new") {
      const info = await createMailbox();
      if (options.json) console.log(JSON.stringify(info, null, 2));
      else printMailbox(info);
      return;
    }

    if (!options.mailbox) {
      throw new Error("Mailbox wajib diisi. Contoh: list <alamat-mailbox>");
    }

    if (options.command === "list") {
      const messages = await getMessages(options.mailbox, {
        limit: options.limit,
        page: options.page
      });
      if (options.json) console.log(JSON.stringify(messages, null, 2));
      else printMessages(messages);
      return;
    }

    if (options.command === "read") {
      let id = options.id;
      if (!id) {
        const latest = await getMessages(options.mailbox, { limit: 1 });
        id = latest[0]?.id;
        if (!id) throw new Error("Mailbox masih kosong.");
      }

      const message = await getMessage(options.mailbox, id);
      if (options.json) console.log(JSON.stringify(message, null, 2));
      else printMessage(message);
      return;
    }

    if (options.command === "wait") {
      const message = await waitForMessage(options.mailbox, {
        timeoutMs: options.timeoutMs,
        intervalMs: options.intervalMs,
        sinceId: options.sinceId
      });
      if (options.json) console.log(JSON.stringify(message, null, 2));
      else printMessage(message);
      return;
    }

    throw new Error(`Perintah tidak dikenal: ${options.command}`);
  } catch (error) {
    if (options.json) {
      console.error(JSON.stringify({ error: error.message }, null, 2));
    } else {
      console.error(`Error: ${error.message}`);
    }
    process.exitCode = 1;
  }
}

const invokedDirectly =
  process.argv[1] && path.resolve(process.argv[1]) === fileURLToPath(import.meta.url);

if (invokedDirectly) {
  main().catch((error) => {
    console.error(`Error: ${error?.message || String(error)}`);
    process.exitCode = 1;
  });
}