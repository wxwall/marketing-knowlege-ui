import crypto from "crypto";
import { loadDotEnv, query } from "./db.js";
import { getAdminSettings, getUserRecord } from "./adminStore.js";

loadDotEnv();

export const AUTH_CONFIG = {
  dailyLimit: Number(process.env.DAILY_LIMIT || 10),
  sessionSecret:
    process.env.SESSION_SECRET || "marketing-kb-session-secret-v1",
  adminPassword: process.env.ADMIN_PASSWORD || "wxw461092038",
};

// ================= Signed Cookie Session =================
const COOKIE_NAME = "mkb_session";
const ADMIN_PASS_COOKIE_NAME = "mkb_admin_pass";

function signPayload(base64Payload) {
  return crypto
    .createHmac("sha256", AUTH_CONFIG.sessionSecret)
    .update(base64Payload)
    .digest("base64url");
}

export function createSessionToken(user) {
  const payload = {
    userId: user.userId,
    name: user.name,
    avatar: user.avatar || "",
    provider: user.provider || "invite",
    isGuest: Boolean(user.isGuest),
    iat: Date.now(),
    exp: Date.now() + 7 * 24 * 60 * 60 * 1000, // 7 天有效
  };
  const b64 = Buffer.from(JSON.stringify(payload), "utf-8").toString("base64url");
  const sig = signPayload(b64);
  return `${b64}.${sig}`;
}

export function verifySessionToken(token) {
  if (!token || typeof token !== "string") return null;
  const parts = token.split(".");
  if (parts.length !== 2) return null;
  const [b64, sig] = parts;
  const expected = signPayload(b64);
  const sigBuf = Buffer.from(sig);
  const expBuf = Buffer.from(expected);
  if (sigBuf.length !== expBuf.length || !crypto.timingSafeEqual(sigBuf, expBuf)) {
    return null;
  }
  try {
    const payload = JSON.parse(Buffer.from(b64, "base64url").toString("utf-8"));
    if (!payload.userId || (payload.exp && Date.now() > payload.exp)) {
      return null;
    }
    return payload;
  } catch {
    return null;
  }
}

export function parseCookies(req) {
  const header = req.headers?.cookie || "";
  const map = {};
  for (const part of header.split(";")) {
    const idx = part.indexOf("=");
    if (idx === -1) continue;
    const k = part.slice(0, idx).trim();
    const v = part.slice(idx + 1).trim();
    if (k) map[k] = decodeURIComponent(v);
  }
  return map;
}

export async function isUserDisabled(userId) {
  if (!userId) return false;
  const record = await getUserRecord(userId);
  return Boolean(record && record.enabled === false);
}

export async function getRequestUser(req) {
  const cookies = parseCookies(req);
  const user = verifySessionToken(cookies[COOKIE_NAME]);
  if (!user) return null;
  if (user.isGuest) return user;
  if (await isUserDisabled(user.userId)) return null;
  return user;
}

// 分配临时体验账号（绝不写入 mkb_users 用户表）
export function createGuestUser() {
  return {
    userId: `guest_${crypto.randomBytes(4).toString("hex")}`,
    name: "体验用户",
    avatar: "",
    provider: "share-guest",
    isGuest: true,
  };
}

export function setSessionCookie(res, user) {
  const token = createSessionToken(user);
  const maxAge = 7 * 24 * 60 * 60;
  res.setHeader(
    "Set-Cookie",
    `${COOKIE_NAME}=${encodeURIComponent(token)}; Path=/; HttpOnly; SameSite=Lax; Max-Age=${maxAge}`
  );
}

export function clearSessionCookie(res) {
  res.setHeader("Set-Cookie", [
    `${COOKIE_NAME}=; Path=/; HttpOnly; SameSite=Lax; Max-Age=0`,
    `${ADMIN_PASS_COOKIE_NAME}=; Path=/; HttpOnly; SameSite=Lax; Max-Age=0`,
  ]);
}

export function verifyAdminPassword(input) {
  const candidate = String(input ?? "");
  const expected = String(AUTH_CONFIG.adminPassword || "");
  if (!expected) return false;
  const a = Buffer.from(candidate, "utf-8");
  const b = Buffer.from(expected, "utf-8");
  if (a.length !== b.length) return false;
  return crypto.timingSafeEqual(a, b);
}

export function clearAdminPassCookie(res) {
  res.append(
    "Set-Cookie",
    `${ADMIN_PASS_COOKIE_NAME}=; Path=/; HttpOnly; SameSite=Lax; Max-Age=0`
  );
}

export function setAdminPassCookie(res, userId = "admin") {
  const payload = {
    userId: userId || "admin",
    iat: Date.now(),
    exp: Date.now() + 24 * 60 * 60 * 1000, // 24 小时有效
  };
  const b64 = Buffer.from(JSON.stringify(payload), "utf-8").toString("base64url");
  const sig = signPayload(`admin:${b64}`);
  const token = `${b64}.${sig}`;
  res.append(
    "Set-Cookie",
    `${ADMIN_PASS_COOKIE_NAME}=${encodeURIComponent(token)}; Path=/; HttpOnly; SameSite=Lax; Max-Age=${24 * 60 * 60}`
  );
}

export function hasValidAdminPass(req) {
  const cookies = parseCookies(req);
  const token = cookies[ADMIN_PASS_COOKIE_NAME];
  if (!token || typeof token !== "string") return false;
  const parts = token.split(".");
  if (parts.length !== 2) return false;
  const [b64, sig] = parts;
  const expectedSig = signPayload(`admin:${b64}`);
  const sigBuf = Buffer.from(sig);
  const expBuf = Buffer.from(expectedSig);
  if (sigBuf.length !== expBuf.length || !crypto.timingSafeEqual(sigBuf, expBuf)) {
    return false;
  }
  try {
    const payload = JSON.parse(Buffer.from(b64, "base64url").toString("utf-8"));
    if (payload.exp && Date.now() > payload.exp) return false;
    return true;
  } catch {
    return false;
  }
}

// ================= Daily Quota (MySQL) =================

export function getTodayKey() {
  const now = new Date();
  const y = now.getFullYear();
  const m = String(now.getMonth() + 1).padStart(2, "0");
  const d = String(now.getDate()).padStart(2, "0");
  return `${y}-${m}-${d}`;
}

async function getEffectiveDailyLimit(userId) {
  const settings = await getAdminSettings();
  const userRecord = userId ? await getUserRecord(userId) : null;
  if (
    userRecord &&
    userRecord.customDailyLimit !== null &&
    userRecord.customDailyLimit !== undefined
  ) {
    return Number(userRecord.customDailyLimit);
  }
  const globalLimit = Number(settings?.dailyLimit);
  return Number.isFinite(globalLimit) && globalLimit >= 0
    ? globalLimit
    : AUTH_CONFIG.dailyLimit;
}

export async function getUserQuota(userId) {
  const today = getTodayKey();
  const rows = await query(
    "SELECT used_count FROM mkb_daily_quota WHERE quota_date = ? AND user_id = ? LIMIT 1",
    [today, String(userId)]
  );
  const used = Number(rows[0]?.used_count || 0);
  const limit = await getEffectiveDailyLimit(userId);
  return {
    date: today,
    used,
    limit,
    remaining: Math.max(0, limit - used),
  };
}

export async function consumeUserQuota(userId) {
  const today = getTodayKey();
  const uid = String(userId);
  const limit = await getEffectiveDailyLimit(uid);
  const quotaBefore = await getUserQuota(uid);

  if (await isUserDisabled(uid)) {
    return {
      allowed: false,
      disabled: true,
      reason: "该账号已被管理员禁用",
      quota: quotaBefore,
    };
  }

  if (quotaBefore.used >= limit) {
    return {
      allowed: false,
      quota: { date: today, used: quotaBefore.used, limit, remaining: 0 },
    };
  }

  const now = Date.now();
  await query(
    `INSERT INTO mkb_daily_quota (quota_date, user_id, used_count, updated_at)
     VALUES (?, ?, 1, ?)
     ON DUPLICATE KEY UPDATE used_count = used_count + 1, updated_at = VALUES(updated_at)`,
    [today, uid, now]
  );

  const nextUsed = quotaBefore.used + 1;
  return {
    allowed: true,
    quota: {
      date: today,
      used: nextUsed,
      limit,
      remaining: Math.max(0, limit - nextUsed),
    },
  };
}

export async function resetUserQuota(userId) {
  const today = getTodayKey();
  await query(
    "DELETE FROM mkb_daily_quota WHERE quota_date = ? AND user_id = ?",
    [today, String(userId)]
  );
  return getUserQuota(userId);
}

// ================= Guest Trial Quota (1 free question, not in mkb_users) =================

const TRIAL_QUOTA_KEY = "TRIAL";

export async function getGuestTrialQuota(guestUserId) {
  const rows = await query(
    "SELECT used_count FROM mkb_daily_quota WHERE quota_date = ? AND user_id = ? LIMIT 1",
    [TRIAL_QUOTA_KEY, String(guestUserId)]
  );
  const used = Number(rows[0]?.used_count || 0);
  const limit = 1;
  return {
    date: TRIAL_QUOTA_KEY,
    used,
    limit,
    remaining: Math.max(0, limit - used),
    isTrial: true,
  };
}

export async function consumeGuestTrialQuota(guestUserId) {
  const uid = String(guestUserId);
  const before = await getGuestTrialQuota(uid);
  if (before.used >= before.limit) {
    return {
      allowed: false,
      isTrialExhausted: true,
      quota: {
        date: TRIAL_QUOTA_KEY,
        used: before.used,
        limit: before.limit,
        remaining: 0,
        isTrial: true,
      },
    };
  }

  const now = Date.now();
  await query(
    `INSERT INTO mkb_daily_quota (quota_date, user_id, used_count, updated_at)
     VALUES (?, ?, 1, ?)
     ON DUPLICATE KEY UPDATE used_count = used_count + 1, updated_at = VALUES(updated_at)`,
    [TRIAL_QUOTA_KEY, uid, now]
  );

  const nextUsed = before.used + 1;
  return {
    allowed: true,
    quota: {
      date: TRIAL_QUOTA_KEY,
      used: nextUsed,
      limit: before.limit,
      remaining: Math.max(0, before.limit - nextUsed),
      isTrial: true,
    },
  };
}
