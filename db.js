import fs from "fs";
import path from "path";
import crypto from "crypto";
import mysql from "mysql2/promise";
import { fileURLToPath } from "url";

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const ENV_FILE = path.join(__dirname, ".env");
const DATA_DIR = path.join(__dirname, "data");

export function loadDotEnv() {
  if (!fs.existsSync(ENV_FILE)) return;
  const content = fs.readFileSync(ENV_FILE, "utf-8");
  for (const rawLine of content.split(/\r?\n/)) {
    const line = rawLine.trim();
    if (!line || line.startsWith("#")) continue;
    const eqIdx = line.indexOf("=");
    if (eqIdx === -1) continue;
    const key = line.slice(0, eqIdx).trim();
    let val = line.slice(eqIdx + 1).trim();
    if (
      (val.startsWith('"') && val.endsWith('"')) ||
      (val.startsWith("'") && val.endsWith("'"))
    ) {
      val = val.slice(1, -1);
    }
    if (key && process.env[key] === undefined) {
      process.env[key] = val;
    }
  }
}

loadDotEnv();

export const DB_CONFIG = {
  host: process.env.DB_HOST || "127.0.0.1",
  port: Number(process.env.DB_PORT || 3306),
  user: process.env.DB_USER || "app",
  password: process.env.DB_PASSWORD || "",
  database: process.env.DB_NAME || "marketing-copilot",
};

let pool = null;

export function getPool() {
  if (!pool) {
    pool = mysql.createPool({
      host: DB_CONFIG.host,
      port: DB_CONFIG.port,
      user: DB_CONFIG.user,
      password: DB_CONFIG.password,
      database: DB_CONFIG.database,
      waitForConnections: true,
      connectionLimit: 10,
      queueLimit: 0,
      charset: "utf8mb4",
    });
  }
  return pool;
}

export async function query(sql, params = []) {
  const [rows] = await getPool().execute(sql, params);
  return rows;
}

const INVITE_ALPHABET = "23456789ABCDEFGHJKLMNPQRSTUVWXYZ";
function randomInviteCode(existing = new Set()) {
  for (let attempt = 0; attempt < 50; attempt++) {
    const pick = (len) => {
      const bytes = crypto.randomBytes(len);
      let out = "";
      for (let i = 0; i < len; i++) {
        out += INVITE_ALPHABET[bytes[i] % INVITE_ALPHABET.length];
      }
      return out;
    };
    const code = `MKB-${pick(4)}-${pick(4)}`;
    if (!existing.has(code)) {
      existing.add(code);
      return code;
    }
  }
  return `MKB-${crypto.randomBytes(4).toString("hex").toUpperCase()}`;
}

function readJsonIfExists(filePath) {
  if (!fs.existsSync(filePath)) return null;
  try {
    return JSON.parse(fs.readFileSync(filePath, "utf-8"));
  } catch (err) {
    console.warn(`[db] 读取迁移文件失败 (${filePath}):`, err.message);
    return null;
  }
}

async function migrateFromLegacyJsonFiles() {
  const now = Date.now();
  const adminJson = readJsonIfExists(path.join(DATA_DIR, "admin.json"));
  const qaLogsJson = readJsonIfExists(path.join(DATA_DIR, "qa-logs.json"));
  const quotaJson = readJsonIfExists(path.join(DATA_DIR, "quota.json"));
  const convJson = readJsonIfExists(path.join(DATA_DIR, "conversations.json"));

  // 1. 迁移全局设置
  if (adminJson?.settings) {
    const [{ cnt }] = await query(
      "SELECT COUNT(*) AS cnt FROM mkb_settings WHERE setting_key = 'global'"
    );
    if (Number(cnt) === 0) {
      await query(
        "INSERT IGNORE INTO mkb_settings (setting_key, value_json, updated_at) VALUES (?, ?, ?)",
        ["global", JSON.stringify(adminJson.settings), now]
      );
      console.log("[db] 已迁移历史系统配置 -> mkb_settings");
    }
  }

  // 2. 迁移用户档案
  if (adminJson?.users && typeof adminJson.users === "object") {
    const [{ cnt }] = await query("SELECT COUNT(*) AS cnt FROM mkb_users");
    if (Number(cnt) === 0) {
      const users = Object.values(adminJson.users);
      const usedCodes = new Set(
        users
          .map((u) => String(u?.inviteCode || "").trim().toUpperCase())
          .filter(Boolean)
      );
      let migrated = 0;
      for (const u of users) {
        if (!u || !u.userId) continue;
        const inviteCode = u.inviteCode
          ? String(u.inviteCode).trim().toUpperCase()
          : randomInviteCode(usedCodes);
        await query(
          `INSERT IGNORE INTO mkb_users (
            user_id, name, avatar, provider, invite_code, role, enabled,
            custom_daily_limit, allowed_mcps_json, created_at, first_login_at,
            last_login_at, total_questions
          ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`,
          [
            String(u.userId),
            String(u.name || u.userId),
            String(u.avatar || ""),
            String(u.provider || "invite"),
            inviteCode,
            u.role === "admin" ? "admin" : "user",
            u.enabled === false ? 0 : 1,
            u.customDailyLimit !== null && u.customDailyLimit !== undefined
              ? Number(u.customDailyLimit)
              : null,
            u.allowedMcps !== null && u.allowedMcps !== undefined
              ? JSON.stringify(u.allowedMcps)
              : null,
            Number(u.createdAt || u.firstLoginAt || now),
            u.firstLoginAt ? Number(u.firstLoginAt) : null,
            u.lastLoginAt ? Number(u.lastLoginAt) : null,
            Number(u.totalQuestions || 0),
          ]
        );
        migrated += 1;
      }
      if (migrated > 0) {
        console.log(`[db] 已迁移 ${migrated} 条历史用户 -> mkb_users`);
      }
    }
  }

  // 3. 迁移每日配额
  if (quotaJson?.daily && typeof quotaJson.daily === "object") {
    const [{ cnt }] = await query("SELECT COUNT(*) AS cnt FROM mkb_daily_quota");
    if (Number(cnt) === 0) {
      let migrated = 0;
      for (const [dateKey, userMap] of Object.entries(quotaJson.daily)) {
        if (!userMap || typeof userMap !== "object") continue;
        for (const [uid, usedCount] of Object.entries(userMap)) {
          await query(
            "INSERT IGNORE INTO mkb_daily_quota (quota_date, user_id, used_count, updated_at) VALUES (?, ?, ?, ?)",
            [String(dateKey), String(uid), Number(usedCount || 0), now]
          );
          migrated += 1;
        }
      }
      if (migrated > 0) {
        console.log(`[db] 已迁移 ${migrated} 条每日配额 -> mkb_daily_quota`);
      }
    }
  }

  // 4. 迁移历史会话
  if (Array.isArray(convJson?.conversations)) {
    const [{ cnt }] = await query("SELECT COUNT(*) AS cnt FROM mkb_conversations");
    if (Number(cnt) === 0) {
      let migrated = 0;
      for (const c of convJson.conversations) {
        if (!c || !c.id) continue;
        const messages = Array.isArray(c.messages) ? c.messages : [];
        await query(
          `INSERT IGNORE INTO mkb_conversations (
            id, owner_id, title, mode, model, effort, session_id,
            messages_json, message_count, created_at, updated_at
          ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`,
          [
            String(c.id),
            c.ownerId ? String(c.ownerId) : null,
            String(c.title || "新对话").slice(0, 255),
            String(c.mode || "all"),
            String(c.model || ""),
            String(c.effort || "low"),
            c.sessionId ? String(c.sessionId) : null,
            JSON.stringify(messages),
            messages.length,
            Number(c.createdAt || now),
            Number(c.updatedAt || c.createdAt || now),
          ]
        );
        migrated += 1;
      }
      if (migrated > 0) {
        console.log(`[db] 已迁移 ${migrated} 条历史对话 -> mkb_conversations`);
      }
    }
  }

  // 5. 迁移问答审计日志
  if (Array.isArray(qaLogsJson?.logs)) {
    const [{ cnt }] = await query("SELECT COUNT(*) AS cnt FROM mkb_qa_logs");
    if (Number(cnt) === 0) {
      let migrated = 0;
      for (const l of qaLogsJson.logs) {
        if (!l || !l.id) continue;
        await query(
          `INSERT IGNORE INTO mkb_qa_logs (
            id, conversation_id, user_id, user_name, question, answer,
            reasoning_json, tools_used_json, model, effort, duration_sec,
            cost_usd, status, error_message, wiki_published_json, created_at
          ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`,
          [
            String(l.id),
            l.conversationId ? String(l.conversationId) : null,
            l.userId ? String(l.userId) : null,
            String(l.userName || l.userId || "匿名用户").slice(0, 128),
            String(l.question || ""),
            String(l.answer || ""),
            JSON.stringify(Array.isArray(l.reasoning) ? l.reasoning : []),
            JSON.stringify(Array.isArray(l.toolsUsed) ? l.toolsUsed : []),
            String(l.model || ""),
            String(l.effort || "low"),
            l.durationSec !== null && l.durationSec !== undefined
              ? Number(l.durationSec)
              : null,
            l.costUsd !== null && l.costUsd !== undefined
              ? Number(l.costUsd)
              : null,
            String(l.status || "done"),
            l.errorMessage ? String(l.errorMessage) : null,
            l.wikiPublished ? JSON.stringify(l.wikiPublished) : null,
            Number(l.createdAt || now),
          ]
        );
        migrated += 1;
      }
      if (migrated > 0) {
        console.log(`[db] 已迁移 ${migrated} 条问答日志 -> mkb_qa_logs`);
      }
    }
  }
}

export async function initDatabase() {
  // 验证连通性
  await query("SELECT 1");

  // MySQL 5.6 兼容表结构（VARCHAR 索引 <= 191，JSON 使用 LONGTEXT）
  await query(`
    CREATE TABLE IF NOT EXISTS mkb_settings (
      setting_key VARCHAR(64) NOT NULL,
      value_json LONGTEXT NOT NULL,
      updated_at BIGINT NOT NULL,
      PRIMARY KEY (setting_key)
    ) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci
  `);

  await query(`
    CREATE TABLE IF NOT EXISTS mkb_users (
      user_id VARCHAR(64) NOT NULL,
      name VARCHAR(128) NOT NULL,
      avatar VARCHAR(512) NOT NULL DEFAULT '',
      provider VARCHAR(32) NOT NULL DEFAULT 'invite',
      invite_code VARCHAR(64) NOT NULL,
      role VARCHAR(32) NOT NULL DEFAULT 'user',
      enabled TINYINT(1) NOT NULL DEFAULT 1,
      custom_daily_limit INT NULL,
      allowed_mcps_json LONGTEXT NULL,
      created_at BIGINT NOT NULL,
      first_login_at BIGINT NULL,
      last_login_at BIGINT NULL,
      total_questions INT NOT NULL DEFAULT 0,
      PRIMARY KEY (user_id),
      UNIQUE KEY uk_invite_code (invite_code)
    ) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci
  `);

  await query(`
    CREATE TABLE IF NOT EXISTS mkb_daily_quota (
      quota_date VARCHAR(16) NOT NULL,
      user_id VARCHAR(64) NOT NULL,
      used_count INT NOT NULL DEFAULT 0,
      updated_at BIGINT NOT NULL,
      PRIMARY KEY (quota_date, user_id)
    ) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci
  `);

  await query(`
    CREATE TABLE IF NOT EXISTS mkb_conversations (
      id VARCHAR(64) NOT NULL,
      owner_id VARCHAR(64) NULL,
      title VARCHAR(255) NOT NULL DEFAULT '新对话',
      mode VARCHAR(32) NOT NULL DEFAULT 'all',
      model VARCHAR(128) NOT NULL DEFAULT '',
      effort VARCHAR(32) NOT NULL DEFAULT 'low',
      session_id VARCHAR(128) NULL,
      messages_json LONGTEXT NOT NULL,
      message_count INT NOT NULL DEFAULT 0,
      created_at BIGINT NOT NULL,
      updated_at BIGINT NOT NULL,
      PRIMARY KEY (id),
      KEY idx_owner_updated (owner_id, updated_at)
    ) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci
  `);

  await query(`
    CREATE TABLE IF NOT EXISTS mkb_qa_logs (
      id VARCHAR(64) NOT NULL,
      conversation_id VARCHAR(64) NULL,
      user_id VARCHAR(64) NULL,
      user_name VARCHAR(128) NOT NULL DEFAULT '',
      question LONGTEXT NOT NULL,
      answer LONGTEXT NOT NULL,
      reasoning_json LONGTEXT NULL,
      tools_used_json LONGTEXT NULL,
      model VARCHAR(128) NOT NULL DEFAULT '',
      effort VARCHAR(32) NOT NULL DEFAULT '',
      duration_sec DECIMAL(10, 2) NULL,
      cost_usd DECIMAL(12, 6) NULL,
      status VARCHAR(32) NOT NULL DEFAULT 'done',
      error_message TEXT NULL,
      wiki_published_json LONGTEXT NULL,
      created_at BIGINT NOT NULL,
      PRIMARY KEY (id),
      KEY idx_created_at (created_at),
      KEY idx_user_created (user_id, created_at)
    ) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci
  `);

  await query(`
    CREATE TABLE IF NOT EXISTS mkb_shares (
      id VARCHAR(64) NOT NULL,
      conversation_id VARCHAR(64) NULL,
      message_id VARCHAR(64) NULL,
      creator_user_id VARCHAR(64) NULL,
      creator_name VARCHAR(128) NOT NULL DEFAULT '',
      question LONGTEXT NOT NULL,
      answer LONGTEXT NOT NULL,
      reasoning_json LONGTEXT NULL,
      meta_json LONGTEXT NULL,
      view_count INT NOT NULL DEFAULT 0,
      created_at BIGINT NOT NULL,
      PRIMARY KEY (id),
      KEY idx_created_at (created_at)
    ) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci
  `);

  await migrateFromLegacyJsonFiles();
}
