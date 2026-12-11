import crypto from "crypto";
import { query } from "./db.js";

function safeParseJson(str, fallback) {
  if (!str) return fallback;
  try {
    return JSON.parse(str);
  } catch {
    return fallback;
  }
}

function mapShareRow(row) {
  if (!row) return null;
  return {
    id: row.id,
    conversationId: row.conversation_id || null,
    messageId: row.message_id || null,
    creatorUserId: row.creator_user_id || null,
    creatorName: row.creator_name || "匿名成员",
    question: row.question || "",
    answer: row.answer || "",
    reasoning: safeParseJson(row.reasoning_json, []),
    meta: safeParseJson(row.meta_json, null),
    viewCount: Number(row.view_count || 0),
    createdAt: Number(row.created_at || 0),
  };
}

export async function createShareSnapshot({
  conversationId = null,
  messageId = null,
  creatorUserId = null,
  creatorName = "",
  question = "",
  answer = "",
  reasoning = [],
  meta = null,
} = {}) {
  const cleanAnswer = String(answer || "").trim();
  if (!cleanAnswer) {
    throw new Error("答案内容为空，无法生成分享链接");
  }

  const id = crypto.randomBytes(6).toString("hex");
  const now = Date.now();

  await query(
    `INSERT INTO mkb_shares (
      id, conversation_id, message_id, creator_user_id, creator_name,
      question, answer, reasoning_json, meta_json, view_count, created_at
    ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, 0, ?)`,
    [
      id,
      conversationId ? String(conversationId) : null,
      messageId ? String(messageId) : null,
      creatorUserId ? String(creatorUserId) : null,
      String(creatorName || "匿名成员").slice(0, 128),
      String(question || ""),
      cleanAnswer,
      JSON.stringify(Array.isArray(reasoning) ? reasoning : []),
      meta ? JSON.stringify(meta) : null,
      now,
    ]
  );

  return getShareSnapshot(id, { incrementView: false });
}

export async function getShareSnapshot(id, { incrementView = true } = {}) {
  if (!id) return null;
  const cleanId = String(id).trim();
  const rows = await query("SELECT * FROM mkb_shares WHERE id = ? LIMIT 1", [
    cleanId,
  ]);
  if (!rows.length) return null;

  if (incrementView) {
    await query(
      "UPDATE mkb_shares SET view_count = view_count + 1 WHERE id = ?",
      [cleanId]
    );
    rows[0].view_count = Number(rows[0].view_count || 0) + 1;
  }

  return mapShareRow(rows[0]);
}
