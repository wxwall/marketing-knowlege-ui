import fs from "fs";
import path from "path";
import crypto from "crypto";
import { fileURLToPath } from "url";
import { getAdminSettings, getUserRecord } from "./adminStore.js";

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const ENV_FILE = path.join(__dirname, ".env");
const DATA_DIR = path.join(__dirname, "data");
const QUOTA_FILE = path.join(DATA_DIR, "quota.json");

// 轻量加载项目根目录 .env（不覆盖已有系统环境变量）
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

export const AUTH_CONFIG = {
  corpId: process.env.WECOM_CORP_ID || "",
  agentId: process.env.WECOM_AGENT_ID || "",
  secret: process.env.WECOM_SECRET || "",
  redirectUri: process.env.WECOM_REDIRECT_URI || "",
  dailyLimit: Number(process.env.DAILY_LIMIT || 10),
  sessionSecret:
    process.env.SESSION_SECRET || "marketing-kb-wecom-session-secret-v1",
  adminPassword: process.env.ADMIN_PASSWORD || "wxw461092038",
  allowDevMock: process.env.AUTH_DEV_MOCK !== "false",
};

export function isWecomConfigured() {
  return Boolean(AUTH_CONFIG.corpId && AUTH_CONFIG.agentId && AUTH_CONFIG.secret);
}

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
    provider: user.provider || "wecom",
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

export function isUserDisabled(userId) {
  if (!userId) return false;
  const record = getUserRecord(userId);
  return Boolean(record && record.enabled === false);
}

export function getRequestUser(req) {
  const cookies = parseCookies(req);
  const user = verifySessionToken(cookies[COOKIE_NAME]);
  if (!user) return null;
  if (isUserDisabled(user.userId)) return null;
  return user;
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

// ================= WeCom OAuth2 QR Login =================
const pendingStates = new Map(); // state -> expireAt

export function createOAuthState() {
  const now = Date.now();
  // 清理过期 state
  for (const [k, exp] of pendingStates.entries()) {
    if (exp < now) pendingStates.delete(k);
  }
  const state = crypto.randomBytes(16).toString("hex");
  pendingStates.set(state, now + 10 * 60 * 1000); // 10 分钟有效
  return state;
}

export function consumeOAuthState(state) {
  if (!state) return false;
  const exp = pendingStates.get(state);
  pendingStates.delete(state);
  return Boolean(exp && exp >= Date.now());
}

export function buildWecomQrUrl(req) {
  const state = createOAuthState();
  const origin = `${req.protocol}://${req.get("host")}`;
  const redirectUri =
    AUTH_CONFIG.redirectUri || `${origin}/api/auth/wecom/callback`;

  const params = new URLSearchParams({
    login_type: "CorpApp",
    appid: AUTH_CONFIG.corpId,
    agentid: AUTH_CONFIG.agentId,
    redirect_uri: redirectUri,
    state,
  });

  return {
    state,
    redirectUri,
    url: `https://login.work.weixin.qq.com/wwlogin/sso/login?${params.toString()}`,
  };
}

let cachedAccessToken = null;
let cachedAccessTokenExp = 0;

async function getWecomAccessToken() {
  if (cachedAccessToken && Date.now() < cachedAccessTokenExp) {
    return cachedAccessToken;
  }
  const url = `https://qyapi.weixin.qq.com/cgi-bin/gettoken?corpid=${encodeURIComponent(
    AUTH_CONFIG.corpId
  )}&corpsecret=${encodeURIComponent(AUTH_CONFIG.secret)}`;

  const res = await fetch(url);
  const data = await res.json();
  if (data.errcode !== 0 || !data.access_token) {
    throw new Error(`获取企微 access_token 失败: ${data.errmsg || data.errcode}`);
  }
  cachedAccessToken = data.access_token;
  cachedAccessTokenExp = Date.now() + Math.max((data.expires_in || 7200) - 200, 60) * 1000;
  return cachedAccessToken;
}

export async function exchangeWecomCodeForUser(code) {
  const accessToken = await getWecomAccessToken();

  // 1. 用 code 换取 userid
  const infoRes = await fetch(
    `https://qyapi.weixin.qq.com/cgi-bin/auth/getuserinfo?access_token=${encodeURIComponent(
      accessToken
    )}&code=${encodeURIComponent(code)}`
  );
  const info = await infoRes.json();
  if (info.errcode !== 0) {
    throw new Error(`企微鉴权失败: ${info.errmsg || info.errcode}`);
  }
  const userId = info.userid || info.UserId;
  if (!userId) {
    throw new Error("未获取到企业成员 UserId（非本企业成员无法登录）");
  }

  // 2. 用 userid 获取姓名与头像
  let name = userId;
  let avatar = "";
  try {
    const detailRes = await fetch(
      `https://qyapi.weixin.qq.com/cgi-bin/user/get?access_token=${encodeURIComponent(
        accessToken
      )}&userid=${encodeURIComponent(userId)}`
    );
    const detail = await detailRes.json();
    if (detail.errcode === 0) {
      name = detail.name || userId;
      avatar = detail.avatar || detail.thumb_avatar || "";
    }
  } catch (err) {
    console.warn("[wecom] 获取成员详情失败，回退使用 userId:", err.message);
  }

  return {
    userId,
    name,
    avatar,
    provider: "wecom",
  };
}

// ================= Daily Quota (10/day per userId) =================
function ensureQuotaFile() {
  if (!fs.existsSync(DATA_DIR)) {
    fs.mkdirSync(DATA_DIR, { recursive: true });
  }
  if (!fs.existsSync(QUOTA_FILE)) {
    fs.writeFileSync(QUOTA_FILE, JSON.stringify({ daily: {} }, null, 2), "utf-8");
  }
}

function readQuotaData() {
  ensureQuotaFile();
  try {
    const parsed = JSON.parse(fs.readFileSync(QUOTA_FILE, "utf-8"));
    return parsed && typeof parsed.daily === "object" ? parsed : { daily: {} };
  } catch {
    return { daily: {} };
  }
}

function writeQuotaData(data) {
  ensureQuotaFile();
  fs.writeFileSync(QUOTA_FILE, JSON.stringify(data, null, 2), "utf-8");
}

export function getTodayKey() {
  const now = new Date();
  const y = now.getFullYear();
  const m = String(now.getMonth() + 1).padStart(2, "0");
  const d = String(now.getDate()).padStart(2, "0");
  return `${y}-${m}-${d}`;
}

function getEffectiveDailyLimit(userId) {
  const settings = getAdminSettings();
  const userRecord = userId ? getUserRecord(userId) : null;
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

export function getUserQuota(userId) {
  const today = getTodayKey();
  const data = readQuotaData();
  const used = Number(data.daily?.[today]?.[userId] || 0);
  const limit = getEffectiveDailyLimit(userId);
  return {
    date: today,
    used,
    limit,
    remaining: Math.max(0, limit - used),
  };
}

export function consumeUserQuota(userId) {
  const today = getTodayKey();
  const data = readQuotaData();
  if (!data.daily[today]) {
    data.daily[today] = {};
  }
  const current = Number(data.daily[today][userId] || 0);
  const limit = getEffectiveDailyLimit(userId);

  if (isUserDisabled(userId)) {
    return {
      allowed: false,
      disabled: true,
      reason: "该账号已被管理员禁用",
      quota: {
        date: today,
        used: current,
        limit,
        remaining: Math.max(0, limit - current),
      },
    };
  }

  if (current >= limit) {
    return {
      allowed: false,
      quota: { date: today, used: current, limit, remaining: 0 },
    };
  }
  const next = current + 1;
  data.daily[today][userId] = next;
  writeQuotaData(data);
  return {
    allowed: true,
    quota: {
      date: today,
      used: next,
      limit,
      remaining: Math.max(0, limit - next),
    },
  };
}

export function resetUserQuota(userId) {
  const today = getTodayKey();
  const data = readQuotaData();
  if (
    data.daily[today] &&
    Object.prototype.hasOwnProperty.call(data.daily[today], userId)
  ) {
    delete data.daily[today][userId];
    writeQuotaData(data);
  }
  return getUserQuota(userId);
}
