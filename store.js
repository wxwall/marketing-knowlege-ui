import crypto from "crypto";
import { query } from "./db.js";

function safeParseMessages(str) {
  if (!str) return [];
  try {
    const parsed = JSON.parse(str);
    return Array.isArray(parsed) ? parsed : [];
  } catch {
    return [];
  }
}

function mapConversationSummary(row) {
  return {
    id: row.id,
    ownerId: row.owner_id || null,
    title: row.title || "新对话",
    mode: row.mode || "all",
    model: row.model || "",
    effort: row.effort || "low",
    sessionId: row.session_id || null,
    messageCount: Number(row.message_count || 0),
    createdAt: Number(row.created_at || 0),
    updatedAt: Number(row.updated_at || 0),
  };
}

function mapConversationFull(row) {
  if (!row) return null;
  const messages = safeParseMessages(row.messages_json);
  return {
    id: row.id,
    ownerId: row.owner_id || null,
    title: row.title || "新对话",
    mode: row.mode || "all",
    model: row.model || "",
    effort: row.effort || "low",
    sessionId: row.session_id || null,
    createdAt: Number(row.created_at || 0),
    updatedAt: Number(row.updated_at || 0),
    messages,
  };
}

export async function listConversations(ownerId) {
  const rows = ownerId
    ? await query(
        `SELECT id, owner_id, title, mode, model, effort, session_id, message_count, created_at, updated_at
         FROM mkb_conversations WHERE owner_id = ? ORDER BY updated_at DESC`,
        [String(ownerId)]
      )
    : await query(
        `SELECT id, owner_id, title, mode, model, effort, session_id, message_count, created_at, updated_at
         FROM mkb_conversations ORDER BY updated_at DESC`
      );
  return rows.map(mapConversationSummary);
}

export async function getConversation(id, ownerId) {
  if (!id) return null;
  const rows = await query(
    "SELECT * FROM mkb_conversations WHERE id = ? LIMIT 1",
    [String(id)]
  );
  if (!rows.length) return null;
  const conv = mapConversationFull(rows[0]);
  if (ownerId && conv.ownerId && conv.ownerId !== ownerId) return null;
  return conv;
}

export async function createConversation({
  ownerId = null,
  title = "新对话",
  mode = "all",
  model = "",
  effort = "low",
} = {}) {
  const id = crypto.randomUUID();
  const now = Date.now();
  const cleanTitle = String(title || "新对话").slice(0, 255);

  await query(
    `INSERT INTO mkb_conversations (
      id, owner_id, title, mode, model, effort, session_id,
      messages_json, message_count, created_at, updated_at
    ) VALUES (?, ?, ?, ?, ?, ?, NULL, '[]', 0, ?, ?)`,
    [
      id,
      ownerId ? String(ownerId) : null,
      cleanTitle,
      String(mode || "all"),
      String(model || ""),
      String(effort || "low"),
      now,
      now,
    ]
  );

  return getConversation(id);
}

export async function updateConversation(id, patch = {}, ownerId) {
  const current = await getConversation(id, ownerId);
  if (!current) return null;

  const nextTitle =
    patch.title !== undefined
      ? (String(patch.title).trim() || current.title).slice(0, 255)
      : current.title;
  const nextMode = patch.mode !== undefined ? String(patch.mode) : current.mode;
  const nextModel =
    patch.model !== undefined ? String(patch.model) : current.model;
  const nextEffort =
    patch.effort !== undefined ? String(patch.effort) : current.effort;
  const nextSessionId =
    patch.sessionId !== undefined ? patch.sessionId : current.sessionId;
  const now = Date.now();

  await query(
    `UPDATE mkb_conversations
     SET title = ?, mode = ?, model = ?, effort = ?, session_id = ?, updated_at = ?
     WHERE id = ?`,
    [nextTitle, nextMode, nextModel, nextEffort, nextSessionId, now, current.id]
  );

  return getConversation(current.id);
}

export async function appendMessage(conversationId, message) {
  const conv = await getConversation(conversationId);
  if (!conv) return null;

  const msg = {
    id: crypto.randomUUID(),
    createdAt: Date.now(),
    ...message,
  };
  conv.messages.push(msg);

  let nextTitle = conv.title;
  if (
    msg.role === "user" &&
    (conv.title === "新对话" || !conv.title) &&
    typeof msg.content === "string"
  ) {
    const clean = msg.content.replace(/\s+/g, " ").trim();
    nextTitle = (clean.length > 26 ? clean.slice(0, 26) + "…" : clean || "新对话").slice(
      0,
      255
    );
  }

  const now = Date.now();
  await query(
    `UPDATE mkb_conversations
     SET title = ?, messages_json = ?, message_count = ?, updated_at = ?
     WHERE id = ?`,
    [nextTitle, JSON.stringify(conv.messages), conv.messages.length, now, conv.id]
  );

  conv.title = nextTitle;
  conv.updatedAt = now;
  return { conversation: conv, message: msg };
}

export async function deleteConversation(id, ownerId) {
  const current = await getConversation(id, ownerId);
  if (!current) return false;
  const res = await query("DELETE FROM mkb_conversations WHERE id = ?", [
    current.id,
  ]);
  return Boolean(res?.affectedRows);
}
