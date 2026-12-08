import fs from "fs";
import path from "path";
import crypto from "crypto";
import { fileURLToPath } from "url";

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const DATA_DIR = path.join(__dirname, "data");
const STORE_FILE = path.join(DATA_DIR, "conversations.json");

function ensureStore() {
  if (!fs.existsSync(DATA_DIR)) {
    fs.mkdirSync(DATA_DIR, { recursive: true });
  }
  if (!fs.existsSync(STORE_FILE)) {
    fs.writeFileSync(STORE_FILE, JSON.stringify({ conversations: [] }, null, 2), "utf-8");
  }
}

function readAll() {
  ensureStore();
  try {
    const raw = fs.readFileSync(STORE_FILE, "utf-8");
    const parsed = JSON.parse(raw);
    if (Array.isArray(parsed.conversations)) {
      return parsed.conversations;
    }
  } catch (err) {
    console.error("[store] 读取会话文件失败，使用空列表:", err.message);
  }
  return [];
}

function writeAll(conversations) {
  ensureStore();
  fs.writeFileSync(
    STORE_FILE,
    JSON.stringify({ conversations }, null, 2),
    "utf-8"
  );
}

export function listConversations(ownerId) {
  const all = readAll();
  return all
    .filter((c) => !ownerId || c.ownerId === ownerId)
    .map((c) => ({
      id: c.id,
      ownerId: c.ownerId || null,
      title: c.title,
      mode: c.mode || "all",
      model: c.model || "",
      effort: c.effort || "low",
      sessionId: c.sessionId || null,
      messageCount: Array.isArray(c.messages) ? c.messages.length : 0,
      createdAt: c.createdAt,
      updatedAt: c.updatedAt,
    }))
    .sort((a, b) => (b.updatedAt || 0) - (a.updatedAt || 0));
}

export function getConversation(id, ownerId) {
  const all = readAll();
  const conv = all.find((c) => c.id === id) || null;
  if (!conv) return null;
  if (ownerId && conv.ownerId && conv.ownerId !== ownerId) return null;
  return conv;
}

export function createConversation({
  ownerId = null,
  title = "新对话",
  mode = "all",
  model = "",
  effort = "low",
} = {}) {
  const all = readAll();
  const now = Date.now();
  const conv = {
    id: crypto.randomUUID(),
    ownerId,
    title,
    mode,
    model,
    effort,
    sessionId: null,
    createdAt: now,
    updatedAt: now,
    messages: [],
  };
  all.unshift(conv);
  writeAll(all);
  return conv;
}

export function updateConversation(id, patch, ownerId) {
  const all = readAll();
  const idx = all.findIndex((c) => c.id === id);
  if (idx === -1) return null;
  const current = all[idx];
  if (ownerId && current.ownerId && current.ownerId !== ownerId) return null;
  const updated = {
    ...current,
    ...(patch.title !== undefined
      ? { title: String(patch.title).trim() || current.title }
      : {}),
    ...(patch.mode !== undefined ? { mode: patch.mode } : {}),
    ...(patch.model !== undefined ? { model: patch.model } : {}),
    ...(patch.effort !== undefined ? { effort: patch.effort } : {}),
    ...(patch.sessionId !== undefined ? { sessionId: patch.sessionId } : {}),
    updatedAt: Date.now(),
  };
  all[idx] = updated;
  writeAll(all);
  return updated;
}

export function appendMessage(conversationId, message) {
  const all = readAll();
  const idx = all.findIndex((c) => c.id === conversationId);
  if (idx === -1) return null;
  const conv = all[idx];
  const msg = {
    id: crypto.randomUUID(),
    createdAt: Date.now(),
    ...message,
  };
  conv.messages.push(msg);

  // 如果是第一条用户消息且标题仍是默认，自动截断生成会话标题
  if (
    msg.role === "user" &&
    (conv.title === "新对话" || !conv.title) &&
    typeof msg.content === "string"
  ) {
    const clean = msg.content.replace(/\s+/g, " ").trim();
    conv.title = clean.length > 26 ? clean.slice(0, 26) + "…" : clean || "新对话";
  }

  conv.updatedAt = Date.now();
  all[idx] = conv;
  writeAll(all);
  return { conversation: conv, message: msg };
}

export function deleteConversation(id, ownerId) {
  const all = readAll();
  const target = all.find((c) => c.id === id);
  if (!target) return false;
  if (ownerId && target.ownerId && target.ownerId !== ownerId) return false;
  const next = all.filter((c) => c.id !== id);
  writeAll(next);
  return true;
}
