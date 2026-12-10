import crypto from "crypto";
import { query } from "./db.js";

function getDefaultSettings() {
  const envAdmins = String(process.env.ADMIN_USER_IDS || "")
    .split(",")
    .map((s) => s.trim())
    .filter(Boolean);

  const rawDailyLimit = Number(process.env.DAILY_LIMIT || 10);
  const rawMaxTurns = Number(process.env.MAX_TURNS || 25);
  const rawMaxBudget = process.env.MAX_BUDGET_USD
    ? Number(process.env.MAX_BUDGET_USD)
    : null;

  return {
    dailyLimit:
      Number.isFinite(rawDailyLimit) && rawDailyLimit >= 0 ? rawDailyLimit : 10,
    defaultModel: "",
    defaultEffort: "low",
    maxTurns:
      Number.isFinite(rawMaxTurns) && rawMaxTurns >= 1 ? rawMaxTurns : 25,
    maxBudgetUsd:
      rawMaxBudget !== null && Number.isFinite(rawMaxBudget) && rawMaxBudget > 0
        ? rawMaxBudget
        : null,
    guardrailExtra: "",
    contactInfo:
      process.env.CONTACT_INFO ||
      "本系统仅限内部受邀成员使用，如需开通账号或获取专属邀请码，请联系管理员。",
    paths: {
      kbDir:
        process.env.KB_DIR ||
        "D:\\HuaweiMoveData\\Users\\pc\\Documents\\Obsidian Vault\\marketing-knowledge",
      claudeExe:
        process.env.CLAUDE_EXE ||
        "C:\\Users\\pc\\AppData\\Roaming\\npm\\node_modules\\@anthropic-ai\\claude-code\\bin\\claude.exe",
      codegraphJs:
        process.env.CODEGRAPH_JS ||
        "C:\\Users\\pc\\AppData\\Local\\codegraph\\current\\lib\\dist\\bin\\codegraph.js",
      kylinMcpJs:
        process.env.KYLIN_MCP_JS ||
        "D:\\projects\\claude\\kylin-mcp\\dist\\index.js",
    },
    mcpControls: {
      codegraph: { enabled: true },
      kylin: { enabled: true },
      disabledTools: [],
    },
    codeControls: {
      allowCodeRead: true,
      allowedCodePaths: [
        process.env.CODEGRAPH_PROJECT_ROOT || "C:/Users/pc/IdeaProjects/demo",
      ],
      blockedPathPatterns: [
        ".env",
        "secret",
        "password",
        "application-prod",
        "id_rsa",
      ],
    },
    adminUserIds: envAdmins,
  };
}

function normalizeStringArray(arr, fallback = []) {
  if (!Array.isArray(arr)) return [...fallback];
  return Array.from(
    new Set(
      arr
        .map((item) => String(item ?? "").trim())
        .filter(Boolean)
    )
  );
}

function safeParseJson(str, fallback) {
  if (!str) return fallback;
  try {
    return JSON.parse(str);
  } catch {
    return fallback;
  }
}

function mergeSettings(saved, defaults) {
  const s = saved && typeof saved === "object" ? saved : {};
  const pathsCfg = s.paths && typeof s.paths === "object" ? s.paths : {};
  const mcp = s.mcpControls && typeof s.mcpControls === "object" ? s.mcpControls : {};
  const code = s.codeControls && typeof s.codeControls === "object" ? s.codeControls : {};

  const dailyLimit =
    s.dailyLimit !== undefined &&
    Number.isFinite(Number(s.dailyLimit)) &&
    Number(s.dailyLimit) >= 0
      ? Number(s.dailyLimit)
      : defaults.dailyLimit;

  const maxTurns =
    s.maxTurns !== undefined &&
    Number.isFinite(Number(s.maxTurns)) &&
    Number(s.maxTurns) >= 1
      ? Math.floor(Number(s.maxTurns))
      : defaults.maxTurns;

  let maxBudgetUsd = defaults.maxBudgetUsd;
  if (s.maxBudgetUsd === null || s.maxBudgetUsd === "") {
    maxBudgetUsd = null;
  } else if (
    s.maxBudgetUsd !== undefined &&
    Number.isFinite(Number(s.maxBudgetUsd)) &&
    Number(s.maxBudgetUsd) > 0
  ) {
    maxBudgetUsd = Number(s.maxBudgetUsd);
  }

  return {
    dailyLimit,
    defaultModel:
      typeof s.defaultModel === "string"
        ? s.defaultModel.trim()
        : defaults.defaultModel,
    defaultEffort:
      typeof s.defaultEffort === "string" && s.defaultEffort.trim()
        ? s.defaultEffort.trim()
        : defaults.defaultEffort,
    maxTurns,
    maxBudgetUsd,
    guardrailExtra:
      typeof s.guardrailExtra === "string"
        ? s.guardrailExtra
        : defaults.guardrailExtra,
    contactInfo:
      typeof s.contactInfo === "string" ? s.contactInfo : defaults.contactInfo,
    paths: {
      kbDir:
        typeof pathsCfg.kbDir === "string" && pathsCfg.kbDir.trim()
          ? pathsCfg.kbDir.trim()
          : defaults.paths.kbDir,
      claudeExe:
        typeof pathsCfg.claudeExe === "string"
          ? pathsCfg.claudeExe.trim()
          : defaults.paths.claudeExe,
      codegraphJs:
        typeof pathsCfg.codegraphJs === "string"
          ? pathsCfg.codegraphJs.trim()
          : defaults.paths.codegraphJs,
      kylinMcpJs:
        typeof pathsCfg.kylinMcpJs === "string"
          ? pathsCfg.kylinMcpJs.trim()
          : defaults.paths.kylinMcpJs,
    },
    mcpControls: {
      codegraph: {
        enabled:
          typeof mcp.codegraph?.enabled === "boolean"
            ? mcp.codegraph.enabled
            : defaults.mcpControls.codegraph.enabled,
      },
      kylin: {
        enabled:
          typeof mcp.kylin?.enabled === "boolean"
            ? mcp.kylin.enabled
            : defaults.mcpControls.kylin.enabled,
      },
      disabledTools: normalizeStringArray(
        mcp.disabledTools,
        defaults.mcpControls.disabledTools
      ),
    },
    codeControls: {
      allowCodeRead:
        typeof code.allowCodeRead === "boolean"
          ? code.allowCodeRead
          : defaults.codeControls.allowCodeRead,
      allowedCodePaths: Array.isArray(code.allowedCodePaths)
        ? normalizeStringArray(code.allowedCodePaths)
        : [...defaults.codeControls.allowedCodePaths],
      blockedPathPatterns: Array.isArray(code.blockedPathPatterns)
        ? normalizeStringArray(code.blockedPathPatterns)
        : [...defaults.codeControls.blockedPathPatterns],
    },
    adminUserIds: normalizeStringArray(s.adminUserIds, defaults.adminUserIds),
  };
}

function getLocalDateKey(ts = Date.now()) {
  const d = new Date(ts);
  const y = d.getFullYear();
  const m = String(d.getMonth() + 1).padStart(2, "0");
  const day = String(d.getDate()).padStart(2, "0");
  return `${y}-${m}-${day}`;
}

// ================= Settings =================

export async function getAdminSettings() {
  const defaults = getDefaultSettings();
  const rows = await query(
    "SELECT value_json FROM mkb_settings WHERE setting_key = 'global' LIMIT 1"
  );
  if (!rows.length) {
    const now = Date.now();
    await query(
      "INSERT IGNORE INTO mkb_settings (setting_key, value_json, updated_at) VALUES ('global', ?, ?)",
      [JSON.stringify(defaults), now]
    );
    return defaults;
  }
  const saved = safeParseJson(rows[0].value_json, {});
  return mergeSettings(saved, defaults);
}

export async function updateAdminSettings(patch = {}) {
  const current = await getAdminSettings();
  const mergedPatch = {
    ...current,
    ...(patch.dailyLimit !== undefined ? { dailyLimit: patch.dailyLimit } : {}),
    ...(patch.defaultModel !== undefined
      ? { defaultModel: patch.defaultModel }
      : {}),
    ...(patch.defaultEffort !== undefined
      ? { defaultEffort: patch.defaultEffort }
      : {}),
    ...(patch.maxTurns !== undefined ? { maxTurns: patch.maxTurns } : {}),
    ...(patch.maxBudgetUsd !== undefined
      ? { maxBudgetUsd: patch.maxBudgetUsd }
      : {}),
    ...(patch.guardrailExtra !== undefined
      ? { guardrailExtra: patch.guardrailExtra }
      : {}),
    ...(patch.contactInfo !== undefined
      ? { contactInfo: String(patch.contactInfo) }
      : {}),
    ...(patch.adminUserIds !== undefined
      ? { adminUserIds: patch.adminUserIds }
      : {}),
    paths: {
      kbDir:
        patch.paths?.kbDir !== undefined
          ? String(patch.paths.kbDir).trim()
          : current.paths.kbDir,
      claudeExe:
        patch.paths?.claudeExe !== undefined
          ? String(patch.paths.claudeExe).trim()
          : current.paths.claudeExe,
      codegraphJs:
        patch.paths?.codegraphJs !== undefined
          ? String(patch.paths.codegraphJs).trim()
          : current.paths.codegraphJs,
      kylinMcpJs:
        patch.paths?.kylinMcpJs !== undefined
          ? String(patch.paths.kylinMcpJs).trim()
          : current.paths.kylinMcpJs,
    },
    mcpControls: {
      codegraph: {
        enabled:
          patch.mcpControls?.codegraph?.enabled !== undefined
            ? Boolean(patch.mcpControls.codegraph.enabled)
            : current.mcpControls.codegraph.enabled,
      },
      kylin: {
        enabled:
          patch.mcpControls?.kylin?.enabled !== undefined
            ? Boolean(patch.mcpControls.kylin.enabled)
            : current.mcpControls.kylin.enabled,
      },
      disabledTools:
        patch.mcpControls?.disabledTools !== undefined
          ? patch.mcpControls.disabledTools
          : current.mcpControls.disabledTools,
    },
    codeControls: {
      allowCodeRead:
        patch.codeControls?.allowCodeRead !== undefined
          ? Boolean(patch.codeControls.allowCodeRead)
          : current.codeControls.allowCodeRead,
      allowedCodePaths:
        patch.codeControls?.allowedCodePaths !== undefined
          ? patch.codeControls.allowedCodePaths
          : current.codeControls.allowedCodePaths,
      blockedPathPatterns:
        patch.codeControls?.blockedPathPatterns !== undefined
          ? patch.codeControls.blockedPathPatterns
          : current.codeControls.blockedPathPatterns,
    },
  };

  const nextSettings = mergeSettings(mergedPatch, getDefaultSettings());
  const now = Date.now();
  await query(
    `INSERT INTO mkb_settings (setting_key, value_json, updated_at)
     VALUES ('global', ?, ?)
     ON DUPLICATE KEY UPDATE value_json = VALUES(value_json), updated_at = VALUES(updated_at)`,
    [JSON.stringify(nextSettings), now]
  );

  if (patch.adminUserIds !== undefined) {
    const adminIds = nextSettings.adminUserIds;
    if (adminIds.length > 0) {
      const placeholders = adminIds.map(() => "?").join(",");
      await query(
        `UPDATE mkb_users SET role = CASE WHEN user_id IN (${placeholders}) THEN 'admin' ELSE 'user' END`,
        adminIds
      );
    } else {
      await query("UPDATE mkb_users SET role = 'user'");
    }
  }

  return nextSettings;
}

// ================= Users & Invite Codes =================

const INVITE_ALPHABET = "23456789ABCDEFGHJKLMNPQRSTUVWXYZ";

export function generateInviteCode(existingCodes = new Set()) {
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
    if (!existingCodes.has(code)) return code;
  }
  return `MKB-${crypto.randomBytes(4).toString("hex").toUpperCase()}`;
}

function normalizeInviteCode(code) {
  return String(code || "")
    .trim()
    .toUpperCase();
}

function mapUserRow(row, adminSet = new Set()) {
  if (!row) return null;
  const isAdmin = adminSet.has(row.user_id) || row.role === "admin";
  return {
    userId: row.user_id,
    name: row.name,
    avatar: row.avatar || "",
    provider: row.provider || "invite",
    inviteCode: row.invite_code,
    role: isAdmin ? "admin" : "user",
    enabled: Boolean(row.enabled),
    customDailyLimit:
      row.custom_daily_limit !== null && row.custom_daily_limit !== undefined
        ? Number(row.custom_daily_limit)
        : null,
    allowedMcps: safeParseJson(row.allowed_mcps_json, null),
    createdAt: row.created_at ? Number(row.created_at) : null,
    firstLoginAt: row.first_login_at ? Number(row.first_login_at) : null,
    lastLoginAt: row.last_login_at ? Number(row.last_login_at) : null,
    totalQuestions: Number(row.total_questions || 0),
  };
}

async function getExistingInviteCodeSet() {
  const rows = await query("SELECT invite_code FROM mkb_users");
  return new Set(
    rows.map((r) => normalizeInviteCode(r.invite_code)).filter(Boolean)
  );
}

export async function createAdminUser({
  name,
  customDailyLimit = null,
  allowedMcps = null,
} = {}) {
  const cleanName = String(name || "").trim();
  if (!cleanName) {
    throw new Error("用户名不能为空");
  }
  if (cleanName.length > 32) {
    throw new Error("用户名长度不能超过 32 个字符");
  }

  const existingCodes = await getExistingInviteCodeSet();
  let userId = "";
  for (let i = 0; i < 20; i++) {
    const candidate = `u_${crypto.randomBytes(4).toString("hex")}`;
    const found = await query(
      "SELECT user_id FROM mkb_users WHERE user_id = ? LIMIT 1",
      [candidate]
    );
    if (!found.length) {
      userId = candidate;
      break;
    }
  }
  if (!userId) {
    userId = `u_${Date.now().toString(36)}`;
  }

  const inviteCode = generateInviteCode(existingCodes);
  const now = Date.now();
  const parsedLimit =
    customDailyLimit === null ||
    customDailyLimit === "" ||
    customDailyLimit === undefined
      ? null
      : Math.max(0, Math.floor(Number(customDailyLimit)));

  const finalLimit =
    parsedLimit !== null && Number.isFinite(parsedLimit) ? parsedLimit : null;
  const finalMcps =
    allowedMcps && typeof allowedMcps === "object" ? allowedMcps : null;

  await query(
    `INSERT INTO mkb_users (
      user_id, name, avatar, provider, invite_code, role, enabled,
      custom_daily_limit, allowed_mcps_json, created_at, first_login_at,
      last_login_at, total_questions
    ) VALUES (?, ?, '', 'invite', ?, 'user', 1, ?, ?, ?, NULL, NULL, 0)`,
    [
      userId,
      cleanName,
      inviteCode,
      finalLimit,
      finalMcps ? JSON.stringify(finalMcps) : null,
      now,
    ]
  );

  return getUserRecord(userId);
}

export async function findUserByInviteCode(code) {
  const norm = normalizeInviteCode(code);
  if (!norm) return null;
  const rows = await query(
    "SELECT * FROM mkb_users WHERE UPPER(invite_code) = ? LIMIT 1",
    [norm]
  );
  if (!rows.length) return null;
  const settings = await getAdminSettings();
  return mapUserRow(rows[0], new Set(settings.adminUserIds));
}

export async function regenerateUserInviteCode(userId) {
  if (!userId) return null;
  const existing = await getUserRecord(userId);
  if (!existing) return null;

  const existingCodes = await getExistingInviteCodeSet();
  const nextCode = generateInviteCode(existingCodes);
  await query("UPDATE mkb_users SET invite_code = ? WHERE user_id = ?", [
    nextCode,
    String(userId),
  ]);
  return getUserRecord(userId);
}

export async function deleteUserRecord(userId) {
  if (!userId) return false;
  const uid = String(userId);
  const result = await query("DELETE FROM mkb_users WHERE user_id = ?", [uid]);
  if (!result?.affectedRows) return false;

  const settings = await getAdminSettings();
  if (settings.adminUserIds.includes(uid)) {
    await updateAdminSettings({
      adminUserIds: settings.adminUserIds.filter((id) => id !== uid),
    });
  }
  return true;
}

export async function upsertUserRecord(user) {
  if (!user || !user.userId) return null;
  const userId = String(user.userId).trim();
  if (!userId) return null;

  const now = Date.now();
  const existing = await getUserRecord(userId);
  if (existing) {
    await query(
      `UPDATE mkb_users
       SET name = ?, avatar = ?, first_login_at = COALESCE(first_login_at, ?), last_login_at = ?
       WHERE user_id = ?`,
      [
        String(user.name || existing.name || userId).trim(),
        user.avatar !== undefined
          ? String(user.avatar || "")
          : existing.avatar || "",
        now,
        now,
        userId,
      ]
    );
    return getUserRecord(userId);
  }

  const existingCodes = await getExistingInviteCodeSet();
  const inviteCode = generateInviteCode(existingCodes);
  await query(
    `INSERT INTO mkb_users (
      user_id, name, avatar, provider, invite_code, role, enabled,
      custom_daily_limit, allowed_mcps_json, created_at, first_login_at,
      last_login_at, total_questions
    ) VALUES (?, ?, ?, ?, ?, 'user', 1, NULL, NULL, ?, ?, ?, 0)`,
    [
      userId,
      String(user.name || userId).trim(),
      String(user.avatar || ""),
      String(user.provider || "invite"),
      inviteCode,
      now,
      now,
      now,
    ]
  );
  return getUserRecord(userId);
}

export async function listUsers() {
  const settings = await getAdminSettings();
  const adminSet = new Set(settings.adminUserIds);
  const rows = await query(
    "SELECT * FROM mkb_users ORDER BY COALESCE(last_login_at, created_at, 0) DESC"
  );
  return rows.map((r) => mapUserRow(r, adminSet));
}

export async function getUserRecord(userId) {
  if (!userId) return null;
  const rows = await query(
    "SELECT * FROM mkb_users WHERE user_id = ? LIMIT 1",
    [String(userId)]
  );
  if (!rows.length) return null;
  const settings = await getAdminSettings();
  return mapUserRow(rows[0], new Set(settings.adminUserIds));
}

export async function updateUserRecord(userId, patch = {}) {
  if (!userId) return null;
  const key = String(userId);
  const existing = await getUserRecord(key);
  if (!existing) return null;

  const settings = await getAdminSettings();
  let nextRole = existing.role;
  let nextAdminIds = [...settings.adminUserIds];
  let adminIdsChanged = false;

  if (patch.role === "admin" || patch.role === "user") {
    nextRole = patch.role;
    if (patch.role === "admin") {
      if (!nextAdminIds.includes(key)) {
        nextAdminIds.push(key);
        adminIdsChanged = true;
      }
    } else if (nextAdminIds.includes(key)) {
      nextAdminIds = nextAdminIds.filter((id) => id !== key);
      adminIdsChanged = true;
    }
  }

  const nextEnabled =
    patch.enabled !== undefined ? Boolean(patch.enabled) : existing.enabled;

  let nextLimit = existing.customDailyLimit;
  if (patch.customDailyLimit !== undefined) {
    if (patch.customDailyLimit === null || patch.customDailyLimit === "") {
      nextLimit = null;
    } else {
      const n = Number(patch.customDailyLimit);
      if (Number.isFinite(n) && n >= 0) {
        nextLimit = Math.floor(n);
      }
    }
  }

  let nextMcps = existing.allowedMcps;
  if (patch.allowedMcps !== undefined) {
    if (patch.allowedMcps === null) {
      nextMcps = null;
    } else if (Array.isArray(patch.allowedMcps)) {
      nextMcps = normalizeStringArray(patch.allowedMcps);
    } else if (typeof patch.allowedMcps === "object") {
      nextMcps = {
        ...(patch.allowedMcps.codegraph !== undefined
          ? { codegraph: Boolean(patch.allowedMcps.codegraph) }
          : {}),
        ...(patch.allowedMcps.kylin !== undefined
          ? { kylin: Boolean(patch.allowedMcps.kylin) }
          : {}),
      };
    }
  }

  await query(
    `UPDATE mkb_users
     SET role = ?, enabled = ?, custom_daily_limit = ?, allowed_mcps_json = ?
     WHERE user_id = ?`,
    [
      nextRole,
      nextEnabled ? 1 : 0,
      nextLimit,
      nextMcps !== null && nextMcps !== undefined ? JSON.stringify(nextMcps) : null,
      key,
    ]
  );

  if (adminIdsChanged) {
    await updateAdminSettings({ adminUserIds: nextAdminIds });
  }

  return getUserRecord(key);
}

export async function isUserAdmin(userId) {
  if (!userId) return false;
  const key = String(userId);
  const settings = await getAdminSettings();
  if (settings.adminUserIds.includes(key)) return true;
  const rows = await query(
    "SELECT role FROM mkb_users WHERE user_id = ? LIMIT 1",
    [key]
  );
  return rows.length > 0 && rows[0].role === "admin";
}

export async function incrementUserQuestions(userId) {
  if (!userId) return null;
  const key = String(userId);
  const now = Date.now();
  await query(
    `UPDATE mkb_users
     SET total_questions = total_questions + 1, last_login_at = ?
     WHERE user_id = ?`,
    [now, key]
  );
  return getUserRecord(key);
}

// ================= QA Logs =================

function mapQaLogRow(row) {
  if (!row) return null;
  return {
    id: row.id,
    conversationId: row.conversation_id || null,
    userId: row.user_id || null,
    userName: row.user_name || row.user_id || "匿名用户",
    question: row.question || "",
    answer: row.answer || "",
    reasoning: safeParseJson(row.reasoning_json, []),
    toolsUsed: safeParseJson(row.tools_used_json, []),
    model: row.model || "",
    effort: row.effort || "low",
    durationSec:
      row.duration_sec !== null && row.duration_sec !== undefined
        ? Number(row.duration_sec)
        : null,
    costUsd:
      row.cost_usd !== null && row.cost_usd !== undefined
        ? Number(row.cost_usd)
        : null,
    status: row.status || "done",
    errorMessage: row.error_message || null,
    wikiPublished: safeParseJson(row.wiki_published_json, null),
    createdAt: Number(row.created_at || 0),
  };
}

export async function recordQaLog(entry = {}) {
  const id = entry.id || crypto.randomUUID();
  const reasoning = Array.isArray(entry.reasoning) ? entry.reasoning : [];
  const toolsUsed = Array.isArray(entry.toolsUsed)
    ? Array.from(new Set(entry.toolsUsed.map(String)))
    : [];
  const durationSec =
    entry.durationSec !== undefined && entry.durationSec !== null
      ? Number(entry.durationSec)
      : null;
  const costUsd =
    entry.costUsd !== undefined && entry.costUsd !== null
      ? Number(entry.costUsd)
      : null;
  const createdAt = entry.createdAt || Date.now();
  const wikiPublished = entry.wikiPublished ?? null;

  await query(
    `INSERT INTO mkb_qa_logs (
      id, conversation_id, user_id, user_name, question, answer,
      reasoning_json, tools_used_json, model, effort, duration_sec,
      cost_usd, status, error_message, wiki_published_json, created_at
    ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`,
    [
      id,
      entry.conversationId || null,
      entry.userId || null,
      String(entry.userName || entry.userId || "匿名用户").slice(0, 128),
      String(entry.question || ""),
      String(entry.answer || ""),
      JSON.stringify(reasoning),
      JSON.stringify(toolsUsed),
      String(entry.model || ""),
      String(entry.effort || "low"),
      durationSec,
      costUsd,
      String(entry.status || "done"),
      entry.errorMessage ? String(entry.errorMessage) : null,
      wikiPublished ? JSON.stringify(wikiPublished) : null,
      createdAt,
    ]
  );

  return getQaLog(id);
}

export async function listQaLogs({
  q = "",
  userId = "",
  status = "",
  published,
  limit = 50,
  offset = 0,
} = {}) {
  const where = [];
  const params = [];

  const cleanUserId = String(userId || "").trim();
  const cleanStatus = String(status || "").trim();
  const cleanQ = String(q || "").trim();

  if (cleanUserId) {
    where.push("user_id = ?");
    params.push(cleanUserId);
  }
  if (cleanStatus) {
    where.push("status = ?");
    params.push(cleanStatus);
  }
  if (published === true || published === "true") {
    where.push("wiki_published_json IS NOT NULL");
  } else if (published === false || published === "false") {
    where.push("wiki_published_json IS NULL");
  }
  if (cleanQ) {
    where.push(
      "(LOWER(question) LIKE ? OR LOWER(answer) LIKE ? OR LOWER(user_name) LIKE ? OR LOWER(user_id) LIKE ? OR LOWER(tools_used_json) LIKE ?)"
    );
    const like = `%${cleanQ.toLowerCase()}%`;
    params.push(like, like, like, like, like);
  }

  const whereSql = where.length ? `WHERE ${where.join(" AND ")}` : "";
  const countRows = await query(
    `SELECT COUNT(*) AS cnt FROM mkb_qa_logs ${whereSql}`,
    params
  );
  const total = Number(countRows[0]?.cnt || 0);

  const safeOffset = Math.max(0, Math.floor(Number(offset) || 0));
  const safeLimit = Math.min(200, Math.max(1, Math.floor(Number(limit) || 50)));

  const rows = await query(
    `SELECT * FROM mkb_qa_logs ${whereSql} ORDER BY created_at DESC LIMIT ${safeLimit} OFFSET ${safeOffset}`,
    params
  );

  return {
    total,
    limit: safeLimit,
    offset: safeOffset,
    items: rows.map(mapQaLogRow),
  };
}

export async function getQaLog(id) {
  if (!id) return null;
  const rows = await query("SELECT * FROM mkb_qa_logs WHERE id = ? LIMIT 1", [
    String(id),
  ]);
  return rows.length ? mapQaLogRow(rows[0]) : null;
}

export async function markQaLogPublished(id, publishInfo = {}) {
  if (!id) return null;
  const existing = await getQaLog(id);
  if (!existing) return null;

  const payload = {
    ...publishInfo,
    publishedAt: publishInfo.publishedAt || Date.now(),
  };

  await query("UPDATE mkb_qa_logs SET wiki_published_json = ? WHERE id = ?", [
    JSON.stringify(payload),
    String(id),
  ]);

  return getQaLog(id);
}

// ================= Overview Stats =================

export async function getOverviewStats(getUserQuotaFn) {
  const settings = await getAdminSettings();
  const users = await listUsers();

  const startOfToday = new Date();
  startOfToday.setHours(0, 0, 0, 0);
  const todayStartMs = startOfToday.getTime();

  const [{ totalLogs, todayLogs, publishedCount }] = await query(`
    SELECT
      COUNT(*) AS totalLogs,
      SUM(CASE WHEN created_at >= ? THEN 1 ELSE 0 END) AS todayLogs,
      SUM(CASE WHEN wiki_published_json IS NOT NULL THEN 1 ELSE 0 END) AS publishedCount
    FROM mkb_qa_logs
  `, [todayStartMs]);

  let quotaTodaySum = 0;
  if (typeof getUserQuotaFn === "function") {
    for (const u of users) {
      try {
        const q = await getUserQuotaFn(u.userId);
        quotaTodaySum += Number(q?.used || 0);
      } catch {
        // ignore
      }
    }
  }

  const userTotalSum = users.reduce(
    (acc, u) => acc + Number(u.totalQuestions || 0),
    0
  );

  const recentRows = await query(
    "SELECT * FROM mkb_qa_logs ORDER BY created_at DESC LIMIT 10"
  );
  const recentQa = recentRows.map(mapQaLogRow).map((l) => ({
    id: l.id,
    conversationId: l.conversationId,
    userId: l.userId,
    userName: l.userName,
    question: l.question,
    status: l.status,
    durationSec: l.durationSec,
    costUsd: l.costUsd,
    toolsUsed: l.toolsUsed || [],
    createdAt: l.createdAt,
    wikiPublished: l.wikiPublished || null,
  }));

  return {
    totalUsers: users.length,
    todayQuestions: Math.max(Number(todayLogs || 0), quotaTodaySum),
    totalQuestions: Math.max(Number(totalLogs || 0), userTotalSum),
    publishedWikiCount: Number(publishedCount || 0),
    activeMcpSummary: {
      codegraph: Boolean(settings.mcpControls?.codegraph?.enabled),
      kylin: Boolean(settings.mcpControls?.kylin?.enabled),
      disabledToolsCount: (settings.mcpControls?.disabledTools || []).length,
      allowCodeRead: Boolean(settings.codeControls?.allowCodeRead),
    },
    recentQa,
  };
}
