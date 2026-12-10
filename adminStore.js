import fs from "fs";
import path from "path";
import crypto from "crypto";
import { fileURLToPath } from "url";

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const DATA_DIR = path.join(__dirname, "data");
const ADMIN_FILE = path.join(DATA_DIR, "admin.json");
const QA_LOGS_FILE = path.join(DATA_DIR, "qa-logs.json");

function ensureDataDir() {
  if (!fs.existsSync(DATA_DIR)) {
    fs.mkdirSync(DATA_DIR, { recursive: true });
  }
}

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
    dailyLimit: Number.isFinite(rawDailyLimit) && rawDailyLimit >= 0 ? rawDailyLimit : 10,
    defaultModel: "",
    defaultEffort: "low",
    maxTurns: Number.isFinite(rawMaxTurns) && rawMaxTurns >= 1 ? rawMaxTurns : 25,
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

function mergeSettings(saved, defaults) {
  const s = saved && typeof saved === "object" ? saved : {};
  const pathsCfg = s.paths && typeof s.paths === "object" ? s.paths : {};
  const mcp = s.mcpControls && typeof s.mcpControls === "object" ? s.mcpControls : {};
  const code = s.codeControls && typeof s.codeControls === "object" ? s.codeControls : {};

  const dailyLimit =
    s.dailyLimit !== undefined && Number.isFinite(Number(s.dailyLimit)) && Number(s.dailyLimit) >= 0
      ? Number(s.dailyLimit)
      : defaults.dailyLimit;

  const maxTurns =
    s.maxTurns !== undefined && Number.isFinite(Number(s.maxTurns)) && Number(s.maxTurns) >= 1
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
    defaultModel: typeof s.defaultModel === "string" ? s.defaultModel.trim() : defaults.defaultModel,
    defaultEffort:
      typeof s.defaultEffort === "string" && s.defaultEffort.trim()
        ? s.defaultEffort.trim()
        : defaults.defaultEffort,
    maxTurns,
    maxBudgetUsd,
    guardrailExtra:
      typeof s.guardrailExtra === "string" ? s.guardrailExtra : defaults.guardrailExtra,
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
    adminUserIds: Array.isArray(s.adminUserIds)
      ? normalizeStringArray(s.adminUserIds)
      : [...defaults.adminUserIds],
  };
}

function readAdminData() {
  ensureDataDir();
  const defaults = getDefaultSettings();
  if (!fs.existsSync(ADMIN_FILE)) {
    const initial = { settings: defaults, users: {} };
    fs.writeFileSync(ADMIN_FILE, JSON.stringify(initial, null, 2), "utf-8");
    return initial;
  }
  try {
    const raw = fs.readFileSync(ADMIN_FILE, "utf-8");
    const parsed = JSON.parse(raw);
    const settings = mergeSettings(parsed?.settings, defaults);
    const users =
      parsed?.users && typeof parsed.users === "object" && !Array.isArray(parsed.users)
        ? parsed.users
        : {};
    return { settings, users };
  } catch (err) {
    console.error("[adminStore] 读取 admin.json 失败，使用默认配置:", err.message);
    return { settings: defaults, users: {} };
  }
}

function writeAdminData(data) {
  ensureDataDir();
  fs.writeFileSync(ADMIN_FILE, JSON.stringify(data, null, 2), "utf-8");
}

function readQaLogsData() {
  ensureDataDir();
  if (!fs.existsSync(QA_LOGS_FILE)) {
    fs.writeFileSync(QA_LOGS_FILE, JSON.stringify({ logs: [] }, null, 2), "utf-8");
    return [];
  }
  try {
    const raw = fs.readFileSync(QA_LOGS_FILE, "utf-8");
    const parsed = JSON.parse(raw);
    return Array.isArray(parsed?.logs) ? parsed.logs : [];
  } catch (err) {
    console.error("[adminStore] 读取 qa-logs.json 失败，使用空列表:", err.message);
    return [];
  }
}

function writeQaLogsData(logs) {
  ensureDataDir();
  fs.writeFileSync(QA_LOGS_FILE, JSON.stringify({ logs }, null, 2), "utf-8");
}

function getLocalDateKey(ts = Date.now()) {
  const d = new Date(ts);
  const y = d.getFullYear();
  const m = String(d.getMonth() + 1).padStart(2, "0");
  const day = String(d.getDate()).padStart(2, "0");
  return `${y}-${m}-${day}`;
}

// ================= Settings =================

export function getAdminSettings() {
  return readAdminData().settings;
}

export function updateAdminSettings(patch = {}) {
  const data = readAdminData();
  const current = data.settings;

  const mergedPatch = {
    ...current,
    ...(patch.dailyLimit !== undefined ? { dailyLimit: patch.dailyLimit } : {}),
    ...(patch.defaultModel !== undefined ? { defaultModel: patch.defaultModel } : {}),
    ...(patch.defaultEffort !== undefined ? { defaultEffort: patch.defaultEffort } : {}),
    ...(patch.maxTurns !== undefined ? { maxTurns: patch.maxTurns } : {}),
    ...(patch.maxBudgetUsd !== undefined ? { maxBudgetUsd: patch.maxBudgetUsd } : {}),
    ...(patch.guardrailExtra !== undefined ? { guardrailExtra: patch.guardrailExtra } : {}),
    ...(patch.contactInfo !== undefined ? { contactInfo: String(patch.contactInfo) } : {}),
    ...(patch.adminUserIds !== undefined ? { adminUserIds: patch.adminUserIds } : {}),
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

  data.settings = mergeSettings(mergedPatch, getDefaultSettings());

  // Sync user roles if adminUserIds was explicitly updated
  if (patch.adminUserIds !== undefined) {
    const adminSet = new Set(data.settings.adminUserIds);
    for (const uid of Object.keys(data.users)) {
      if (adminSet.has(uid)) {
        data.users[uid].role = "admin";
      } else if (data.users[uid].role === "admin") {
        data.users[uid].role = "user";
      }
    }
  }

  writeAdminData(data);
  return data.settings;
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

export function createAdminUser({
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

  const data = readAdminData();
  const existingCodes = new Set(
    Object.values(data.users)
      .map((u) => normalizeInviteCode(u?.inviteCode))
      .filter(Boolean)
  );

  let userId = "";
  for (let i = 0; i < 20; i++) {
    const candidate = `u_${crypto.randomBytes(4).toString("hex")}`;
    if (!data.users[candidate]) {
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
    customDailyLimit === null || customDailyLimit === "" || customDailyLimit === undefined
      ? null
      : Math.max(0, Math.floor(Number(customDailyLimit)));

  const record = {
    userId,
    name: cleanName,
    avatar: "",
    provider: "invite",
    inviteCode,
    role: "user",
    enabled: true,
    customDailyLimit:
      parsedLimit !== null && Number.isFinite(parsedLimit) ? parsedLimit : null,
    allowedMcps: allowedMcps && typeof allowedMcps === "object" ? allowedMcps : null,
    createdAt: now,
    firstLoginAt: null,
    lastLoginAt: null,
    totalQuestions: 0,
  };

  data.users[userId] = record;
  writeAdminData(data);
  return record;
}

export function findUserByInviteCode(code) {
  const norm = normalizeInviteCode(code);
  if (!norm) return null;
  const data = readAdminData();
  const found = Object.values(data.users).find(
    (u) => u && normalizeInviteCode(u.inviteCode) === norm
  );
  if (!found) return null;
  const isAdmin =
    data.settings.adminUserIds.includes(found.userId) || found.role === "admin";
  return {
    ...found,
    role: isAdmin ? "admin" : "user",
  };
}

export function regenerateUserInviteCode(userId) {
  if (!userId) return null;
  const data = readAdminData();
  const existing = data.users[String(userId)];
  if (!existing) return null;

  const existingCodes = new Set(
    Object.values(data.users)
      .map((u) => normalizeInviteCode(u?.inviteCode))
      .filter(Boolean)
  );
  existing.inviteCode = generateInviteCode(existingCodes);
  data.users[String(userId)] = existing;
  writeAdminData(data);
  return existing;
}

export function deleteUserRecord(userId) {
  if (!userId) return false;
  const uid = String(userId);
  const data = readAdminData();
  if (!data.users[uid]) return false;
  delete data.users[uid];
  data.settings.adminUserIds = data.settings.adminUserIds.filter((id) => id !== uid);
  writeAdminData(data);
  return true;
}

export function upsertUserRecord(user) {
  if (!user || !user.userId) return null;
  const userId = String(user.userId).trim();
  if (!userId) return null;

  const data = readAdminData();
  const now = Date.now();
  const existing = data.users[userId];

  const existingCodes = new Set(
    Object.values(data.users)
      .map((u) => normalizeInviteCode(u?.inviteCode))
      .filter(Boolean)
  );

  const record = {
    userId,
    name: String(user.name || existing?.name || userId).trim(),
    avatar:
      user.avatar !== undefined ? String(user.avatar || "") : existing?.avatar || "",
    provider: String(user.provider || existing?.provider || "invite"),
    inviteCode: existing?.inviteCode || generateInviteCode(existingCodes),
    role: existing?.role || "user",
    enabled: existing?.enabled !== undefined ? Boolean(existing.enabled) : true,
    customDailyLimit:
      existing?.customDailyLimit !== undefined ? existing.customDailyLimit : null,
    allowedMcps: existing?.allowedMcps !== undefined ? existing.allowedMcps : null,
    createdAt: existing?.createdAt || existing?.firstLoginAt || now,
    firstLoginAt: existing?.firstLoginAt || now,
    lastLoginAt: now,
    totalQuestions: Number(existing?.totalQuestions || 0),
  };

  data.users[userId] = record;
  writeAdminData(data);
  return record;
}

export function listUsers() {
  const data = readAdminData();
  const adminSet = new Set(data.settings.adminUserIds);
  const existingCodes = new Set(
    Object.values(data.users)
      .map((u) => normalizeInviteCode(u?.inviteCode))
      .filter(Boolean)
  );
  let mutated = false;
  for (const u of Object.values(data.users)) {
    if (u && !u.inviteCode) {
      u.inviteCode = generateInviteCode(existingCodes);
      existingCodes.add(u.inviteCode);
      mutated = true;
    }
  }
  if (mutated) {
    writeAdminData(data);
  }
  return Object.values(data.users)
    .map((u) => ({
      ...u,
      role: adminSet.has(u.userId) || u.role === "admin" ? "admin" : "user",
    }))
    .sort((a, b) => (b.lastLoginAt || b.createdAt || 0) - (a.lastLoginAt || a.createdAt || 0));
}

export function getUserRecord(userId) {
  if (!userId) return null;
  const data = readAdminData();
  const record = data.users[String(userId)];
  if (!record) return null;
  const isAdmin =
    data.settings.adminUserIds.includes(record.userId) || record.role === "admin";
  return {
    ...record,
    role: isAdmin ? "admin" : "user",
  };
}

export function updateUserRecord(userId, patch = {}) {
  if (!userId) return null;
  const key = String(userId);
  const data = readAdminData();
  const existing = data.users[key];
  if (!existing) return null;

  const updated = { ...existing };

  if (patch.role === "admin" || patch.role === "user") {
    updated.role = patch.role;
    if (patch.role === "admin") {
      if (!data.settings.adminUserIds.includes(key)) {
        data.settings.adminUserIds.push(key);
      }
    } else {
      data.settings.adminUserIds = data.settings.adminUserIds.filter((id) => id !== key);
    }
  }

  if (patch.enabled !== undefined) {
    updated.enabled = Boolean(patch.enabled);
  }

  if (patch.customDailyLimit !== undefined) {
    if (patch.customDailyLimit === null || patch.customDailyLimit === "") {
      updated.customDailyLimit = null;
    } else {
      const n = Number(patch.customDailyLimit);
      if (Number.isFinite(n) && n >= 0) {
        updated.customDailyLimit = Math.floor(n);
      }
    }
  }

  if (patch.allowedMcps !== undefined) {
    if (patch.allowedMcps === null) {
      updated.allowedMcps = null;
    } else if (Array.isArray(patch.allowedMcps)) {
      updated.allowedMcps = normalizeStringArray(patch.allowedMcps);
    } else if (typeof patch.allowedMcps === "object") {
      updated.allowedMcps = {
        ...(patch.allowedMcps.codegraph !== undefined
          ? { codegraph: Boolean(patch.allowedMcps.codegraph) }
          : {}),
        ...(patch.allowedMcps.kylin !== undefined
          ? { kylin: Boolean(patch.allowedMcps.kylin) }
          : {}),
      };
    }
  }

  data.users[key] = updated;
  writeAdminData(data);
  return updated;
}

export function isUserAdmin(userId) {
  if (!userId) return false;
  const key = String(userId);
  const data = readAdminData();
  return (
    data.settings.adminUserIds.includes(key) || data.users[key]?.role === "admin"
  );
}

export function incrementUserQuestions(userId) {
  if (!userId) return null;
  const key = String(userId);
  const data = readAdminData();
  const now = Date.now();
  if (!data.users[key]) {
    data.users[key] = {
      userId: key,
      name: key,
      avatar: "",
      provider: "wecom",
      role: data.settings.adminUserIds.includes(key) ? "admin" : "user",
      enabled: true,
      customDailyLimit: null,
      allowedMcps: null,
      firstLoginAt: now,
      lastLoginAt: now,
      totalQuestions: 1,
    };
  } else {
    data.users[key].totalQuestions = Number(data.users[key].totalQuestions || 0) + 1;
    data.users[key].lastLoginAt = now;
  }
  writeAdminData(data);
  return data.users[key];
}

// ================= QA Logs =================

export function recordQaLog(entry = {}) {
  const logs = readQaLogsData();
  const record = {
    id: entry.id || crypto.randomUUID(),
    conversationId: entry.conversationId || null,
    userId: entry.userId || null,
    userName: entry.userName || entry.userId || "匿名用户",
    question: String(entry.question || ""),
    answer: String(entry.answer || ""),
    reasoning: Array.isArray(entry.reasoning) ? entry.reasoning : [],
    toolsUsed: Array.isArray(entry.toolsUsed)
      ? Array.from(new Set(entry.toolsUsed.map(String)))
      : [],
    model: entry.model || "",
    effort: entry.effort || "low",
    durationSec:
      entry.durationSec !== undefined && entry.durationSec !== null
        ? Number(entry.durationSec)
        : null,
    costUsd:
      entry.costUsd !== undefined && entry.costUsd !== null
        ? Number(entry.costUsd)
        : null,
    status: entry.status || "done",
    errorMessage: entry.errorMessage || null,
    createdAt: entry.createdAt || Date.now(),
    wikiPublished: entry.wikiPublished ?? null,
  };
  logs.unshift(record);
  writeQaLogsData(logs);
  return record;
}

export function listQaLogs({
  q = "",
  userId = "",
  status = "",
  published,
  limit = 50,
  offset = 0,
} = {}) {
  let logs = readQaLogsData();

  const cleanQ = String(q || "").trim().toLowerCase();
  const cleanUserId = String(userId || "").trim();
  const cleanStatus = String(status || "").trim();

  if (cleanUserId) {
    logs = logs.filter((l) => l.userId === cleanUserId);
  }
  if (cleanStatus) {
    logs = logs.filter((l) => l.status === cleanStatus);
  }
  if (published === true || published === "true") {
    logs = logs.filter((l) => Boolean(l.wikiPublished));
  } else if (published === false || published === "false") {
    logs = logs.filter((l) => !l.wikiPublished);
  }
  if (cleanQ) {
    logs = logs.filter((l) => {
      const hay = [
        l.question,
        l.answer,
        l.userName,
        l.userId,
        Array.isArray(l.toolsUsed) ? l.toolsUsed.join(" ") : "",
      ]
        .join("\n")
        .toLowerCase();
      return hay.includes(cleanQ);
    });
  }

  logs.sort((a, b) => (b.createdAt || 0) - (a.createdAt || 0));

  const total = logs.length;
  const safeOffset = Math.max(0, Number(offset) || 0);
  const safeLimit = Math.min(200, Math.max(1, Number(limit) || 50));
  const items = logs.slice(safeOffset, safeOffset + safeLimit);

  return {
    total,
    limit: safeLimit,
    offset: safeOffset,
    items,
  };
}

export function getQaLog(id) {
  if (!id) return null;
  const logs = readQaLogsData();
  return logs.find((l) => l.id === String(id)) || null;
}

export function markQaLogPublished(id, publishInfo = {}) {
  if (!id) return null;
  const logs = readQaLogsData();
  const idx = logs.findIndex((l) => l.id === String(id));
  if (idx === -1) return null;

  logs[idx] = {
    ...logs[idx],
    wikiPublished: {
      ...publishInfo,
      publishedAt: publishInfo.publishedAt || Date.now(),
    },
  };
  writeQaLogsData(logs);
  return logs[idx];
}

// ================= Overview Stats =================

export function getOverviewStats(getUserQuotaFn) {
  const data = readAdminData();
  const logs = readQaLogsData();
  const users = Object.values(data.users);
  const todayKey = getLocalDateKey();

  const todayLogsCount = logs.filter(
    (l) => l.createdAt && getLocalDateKey(l.createdAt) === todayKey
  ).length;

  let quotaTodaySum = 0;
  if (typeof getUserQuotaFn === "function") {
    for (const u of users) {
      try {
        const q = getUserQuotaFn(u.userId);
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

  const publishedWikiCount = logs.filter((l) => Boolean(l.wikiPublished)).length;

  const recentQa = [...logs]
    .sort((a, b) => (b.createdAt || 0) - (a.createdAt || 0))
    .slice(0, 10)
    .map((l) => ({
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
    todayQuestions: Math.max(todayLogsCount, quotaTodaySum),
    totalQuestions: Math.max(logs.length, userTotalSum),
    publishedWikiCount,
    activeMcpSummary: {
      codegraph: Boolean(data.settings.mcpControls?.codegraph?.enabled),
      kylin: Boolean(data.settings.mcpControls?.kylin?.enabled),
      disabledToolsCount: (data.settings.mcpControls?.disabledTools || []).length,
      allowCodeRead: Boolean(data.settings.codeControls?.allowCodeRead),
    },
    recentQa,
  };
}
