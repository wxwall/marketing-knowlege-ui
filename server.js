import "./auth.js"; // 优先加载 .env
import express from "express";
import path from "path";
import { fileURLToPath } from "url";
import {
  AUTH_CONFIG,
  isWecomConfigured,
  getRequestUser,
  parseCookies,
  verifySessionToken,
  isUserDisabled,
  setSessionCookie,
  clearSessionCookie,
  buildWecomQrUrl,
  consumeOAuthState,
  exchangeWecomCodeForUser,
  getUserQuota,
  consumeUserQuota,
  resetUserQuota,
  verifyAdminPassword,
  setAdminPassCookie,
  hasValidAdminPass,
} from "./auth.js";
import {
  getAdminSettings,
  updateAdminSettings,
  upsertUserRecord,
  listUsers,
  getUserRecord,
  updateUserRecord,
  isUserAdmin,
  incrementUserQuestions,
  recordQaLog,
  listQaLogs,
  getQaLog,
  markQaLogPublished,
  getOverviewStats,
} from "./adminStore.js";
import { publishQaToWiki } from "./wikiPublisher.js";
import {
  listConversations,
  getConversation,
  createConversation,
  updateConversation,
  appendMessage,
  deleteConversation,
} from "./store.js";
import {
  CONFIG,
  getClientConfig,
  streamKnowledgeQuery,
} from "./claudeService.js";

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const PORT = Number(process.env.PORT || 3456);

const app = express();
app.set("trust proxy", true);
app.use(express.json({ limit: "2mb" }));
app.use(express.static(path.join(__dirname, "public")));

// 登录态鉴权中间件（同时校验账号禁用状态）
function requireAuth(req, res, next) {
  const cookies = parseCookies(req);
  const user = verifySessionToken(cookies.mkb_session);
  if (!user) {
    return res.status(401).json({ error: "请先通过企业微信扫码登录" });
  }
  if (isUserDisabled(user.userId)) {
    return res.status(403).json({ error: "当前账号已被管理员禁用，请联系管理员" });
  }
  req.user = user;
  next();
}

// 管理员鉴权中间件（同时校验管理员身份 + 固定后台管理密码）
function requireAdmin(req, res, next) {
  requireAuth(req, res, () => {
    if (!isUserAdmin(req.user.userId)) {
      return res.status(403).json({ error: "仅管理员可访问此功能" });
    }
    if (!hasValidAdminPass(req, req.user.userId)) {
      return res.status(403).json({
        error: "请先输入后台管理密码",
        code: "ADMIN_PASSWORD_REQUIRED",
      });
    }
    next();
  });
}

// 后台管理页面
app.get(["/admin", "/admin/"], (_req, res) => {
  res.sendFile(path.join(__dirname, "public", "admin.html"));
});

app.get("/api/health", (_req, res) => {
  const adminSettings = getAdminSettings();
  res.json({
    ok: true,
    kbDir: adminSettings.paths?.kbDir || CONFIG.kbDir,
    codegraphProjectRoot:
      adminSettings.codeControls?.allowedCodePaths?.[0] ||
      CONFIG.codegraphProjectRoot,
    wecomConfigured: isWecomConfigured(),
    dailyLimit: adminSettings.dailyLimit,
  });
});

// ================= 认证与配额接口 =================
app.get("/api/auth/me", (req, res) => {
  const user = getRequestUser(req);
  const adminSettings = getAdminSettings();
  let record = user ? getUserRecord(user.userId) : null;
  // 若浏览器保留了有效 Cookie 但本地 data/admin.json 为空，自动补录用户档案
  if (user && !record) {
    record = upsertUserRecord(user);
  }
  const adminFlag = Boolean(user && isUserAdmin(user.userId));
  const role = record?.role || (adminFlag ? "admin" : "user");
  res.json({
    authenticated: Boolean(user),
    isAdmin: adminFlag,
    adminPassVerified: Boolean(
      user && adminFlag && hasValidAdminPass(req, user.userId)
    ),
    user: user
      ? {
          userId: user.userId,
          name: user.name,
          avatar: user.avatar || "",
          provider: user.provider || "wecom",
          role,
          isAdmin: adminFlag,
        }
      : null,
    quota: user ? getUserQuota(user.userId) : null,
    wecomConfigured: isWecomConfigured(),
    allowDevMock: !isWecomConfigured() && AUTH_CONFIG.allowDevMock,
    dailyLimit: adminSettings.dailyLimit,
  });
});

// 获取企业微信扫码登录 URL
app.get("/api/auth/wecom/url", (req, res) => {
  if (!isWecomConfigured()) {
    return res.status(400).json({
      error: "尚未配置企业微信登录参数（WECOM_CORP_ID / WECOM_AGENT_ID / WECOM_SECRET）",
    });
  }
  const qr = buildWecomQrUrl(req);
  res.json(qr);
});

// 企业微信扫码回调
app.get("/api/auth/wecom/callback", async (req, res) => {
  const { code, state } = req.query || {};
  if (!code || !state || !consumeOAuthState(String(state))) {
    return res
      .status(400)
      .send("企业微信登录状态已过期或无效，请返回首页重新扫码。");
  }
  try {
    const user = await exchangeWecomCodeForUser(String(code));
    const record = upsertUserRecord(user);
    if (record && record.enabled === false) {
      clearSessionCookie(res);
      return res.status(403).send("当前账号已被管理员禁用，请联系管理员。");
    }
    setSessionCookie(res, user);
    res.redirect("/");
  } catch (err) {
    console.error("[wecom callback error]", err);
    res
      .status(500)
      .send(`企业微信登录失败：${err?.message || "未知错误"}`);
  }
});

// 本地开发模拟登录（仅在未配置企业微信参数且 AUTH_DEV_MOCK !== "false" 时启用）
app.post("/api/auth/dev-login", (req, res) => {
  if (isWecomConfigured() || !AUTH_CONFIG.allowDevMock) {
    return res.status(403).json({ error: "当前已启用企业微信正式扫码登录" });
  }
  const { userId, name } = req.body || {};
  const cleanId = String(userId || "").trim();
  const cleanName = String(name || cleanId).trim();
  if (!cleanId) {
    return res.status(400).json({ error: "请输入用户 ID" });
  }
  const user = {
    userId: cleanId,
    name: cleanName || cleanId,
    avatar: "",
    provider: "dev-mock",
  };
  const record = upsertUserRecord(user);
  if (record && record.enabled === false) {
    clearSessionCookie(res);
    return res.status(403).json({ error: "当前账号已被管理员禁用，请联系管理员" });
  }
  setSessionCookie(res, user);
  const adminFlag = isUserAdmin(user.userId);
  res.json({
    ok: true,
    isAdmin: adminFlag,
    user: {
      ...user,
      role: record?.role || (adminFlag ? "admin" : "user"),
      isAdmin: adminFlag,
    },
    quota: getUserQuota(user.userId),
  });
});

app.post("/api/auth/logout", (_req, res) => {
  clearSessionCookie(res);
  res.json({ ok: true });
});

// 后台管理固定密码校验接口（输入正确固定密码即可解锁后台并自动授予当前账号管理员权限）
app.post("/api/admin/auth/verify", requireAuth, (req, res) => {
  const { password } = req.body || {};
  if (!verifyAdminPassword(password)) {
    return res.status(403).json({ error: "后台管理密码错误" });
  }
  upsertUserRecord(req.user);
  if (!isUserAdmin(req.user.userId)) {
    updateUserRecord(req.user.userId, { role: "admin" });
  }
  setAdminPassCookie(res, req.user.userId);
  res.json({ ok: true, isAdmin: true });
});

// 返回可选模型列表与思考等级配置（融合后台配置默认值）
app.get("/api/config", (_req, res) => {
  const config = getClientConfig();
  const adminSettings = getAdminSettings();
  res.json({
    ...config,
    defaults: {
      model: adminSettings.defaultModel || config.defaults?.model || "",
      effort: adminSettings.defaultEffort || config.defaults?.effort || "low",
    },
  });
});

// ================= 后台管理接口（均需管理员权限） =================
app.get("/api/admin/overview", requireAdmin, (_req, res) => {
  res.json(getOverviewStats(getUserQuota));
});

app.get("/api/admin/settings", requireAdmin, (_req, res) => {
  res.json({ settings: getAdminSettings() });
});

app.put("/api/admin/settings", requireAdmin, (req, res) => {
  const settings = updateAdminSettings(req.body || {});
  res.json({ settings });
});

app.get("/api/admin/users", requireAdmin, (_req, res) => {
  const users = listUsers().map((u) => ({
    ...u,
    quota: getUserQuota(u.userId),
  }));
  res.json({ users });
});

app.patch("/api/admin/users/:userId", requireAdmin, (req, res) => {
  const { userId } = req.params;
  const { role, enabled, customDailyLimit, allowedMcps } = req.body || {};
  const patch = {};
  if (role !== undefined) patch.role = role;
  if (enabled !== undefined) patch.enabled = enabled;
  if (customDailyLimit !== undefined) patch.customDailyLimit = customDailyLimit;
  if (allowedMcps !== undefined) patch.allowedMcps = allowedMcps;

  const updated = updateUserRecord(userId, patch);
  if (!updated) {
    return res.status(404).json({ error: "用户不存在" });
  }
  res.json({
    user: {
      ...updated,
      quota: getUserQuota(updated.userId),
    },
  });
});

app.post("/api/admin/users/:userId/reset-quota", requireAdmin, (req, res) => {
  const { userId } = req.params;
  if (!getUserRecord(userId)) {
    return res.status(404).json({ error: "用户不存在" });
  }
  resetUserQuota(userId);
  res.json({ ok: true, quota: getUserQuota(userId) });
});

app.get("/api/admin/qa-logs", requireAdmin, (req, res) => {
  const { q, userId, status, published, limit, offset } = req.query || {};
  const result = listQaLogs({
    q: q ? String(q) : "",
    userId: userId ? String(userId) : "",
    status: status ? String(status) : "",
    published:
      published !== undefined && published !== "" ? String(published) : undefined,
    limit: limit !== undefined ? Number(limit) : 50,
    offset: offset !== undefined ? Number(offset) : 0,
  });
  res.json(result);
});

app.get("/api/admin/qa-logs/:id", requireAdmin, (req, res) => {
  const item = getQaLog(req.params.id);
  if (!item) {
    return res.status(404).json({ error: "问答记录不存在" });
  }
  res.json({ item });
});

app.post("/api/admin/qa-logs/:id/publish-wiki", requireAdmin, (req, res) => {
  const item = getQaLog(req.params.id);
  if (!item) {
    return res.status(404).json({ error: "问答记录不存在" });
  }

  const { title, category, tags, content } = req.body || {};
  const cleanTitle = String(title || "").trim();
  const cleanCategory = String(category || "").trim();
  const cleanContent = String(content || "").trim();

  if (!cleanTitle) {
    return res.status(400).json({ error: "标题不能为空" });
  }
  if (!["traces", "concepts", "synthesis", "entities"].includes(cleanCategory)) {
    return res.status(400).json({
      error: "无效的知识库分类，仅支持 traces / concepts / synthesis / entities",
    });
  }
  if (!cleanContent) {
    return res.status(400).json({ error: "内容不能为空" });
  }

  const normalizedTags = Array.isArray(tags)
    ? tags.map((t) => String(t).trim()).filter(Boolean)
    : typeof tags === "string"
    ? tags
        .split(/[,，]/)
        .map((t) => t.trim())
        .filter(Boolean)
    : [];

  try {
    const info = publishQaToWiki({
      title: cleanTitle,
      category: cleanCategory,
      tags: normalizedTags,
      content: cleanContent,
      qaLogId: item.id,
      author: req.user.name || req.user.userId,
    });
    markQaLogPublished(item.id, info);
    res.json({ ok: true, published: info });
  } catch (err) {
    console.error("[publish-wiki error]", err);
    res.status(400).json({ error: err?.message || "写入 Wiki 失败" });
  }
});

// ================= 对话接口（均需登录 + 按用户隔离） =================
app.get("/api/conversations", requireAuth, (req, res) => {
  res.json({ conversations: listConversations(req.user.userId) });
});

app.post("/api/conversations", requireAuth, (req, res) => {
  const { title, mode = "all", model = "", effort = "low" } = req.body || {};
  const conv = createConversation({
    ownerId: req.user.userId,
    title,
    mode,
    model,
    effort,
  });
  res.status(201).json({ conversation: conv });
});

app.get("/api/conversations/:id", requireAuth, (req, res) => {
  const conv = getConversation(req.params.id, req.user.userId);
  if (!conv) {
    return res.status(404).json({ error: "对话不存在或无权访问" });
  }
  res.json({ conversation: conv });
});

app.patch("/api/conversations/:id", requireAuth, (req, res) => {
  const { title, mode, model, effort } = req.body || {};
  const updated = updateConversation(
    req.params.id,
    { title, mode, model, effort },
    req.user.userId
  );
  if (!updated) {
    return res.status(404).json({ error: "对话不存在或无权访问" });
  }
  res.json({ conversation: updated });
});

app.delete("/api/conversations/:id", requireAuth, (req, res) => {
  const ok = deleteConversation(req.params.id, req.user.userId);
  if (!ok) {
    return res.status(404).json({ error: "对话不存在或无权访问" });
  }
  res.json({ ok: true });
});

// 向指定对话发送消息（SSE 流式返回 + 每日 10 次配额校验 + 自动落盘）
app.post("/api/conversations/:id/messages", requireAuth, async (req, res) => {
  const conv = getConversation(req.params.id, req.user.userId);
  if (!conv) {
    return res.status(404).json({ error: "对话不存在或无权访问" });
  }

  const { question, mode, model, effort } = req.body || {};
  if (!question || typeof question !== "string" || !question.trim()) {
    return res.status(400).json({ error: "question 不能为空" });
  }

  // 校验并扣减当日问答配额
  const quotaCheck = consumeUserQuota(req.user.userId);
  if (quotaCheck.disabled) {
    return res.status(403).json({
      error: quotaCheck.reason || "当前账号已被管理员禁用，请联系管理员",
    });
  }
  if (!quotaCheck.allowed) {
    return res.status(429).json({
      error: `今日问答次数已达上限（${quotaCheck.quota.used}/${quotaCheck.quota.limit}），请明天再试`,
      quota: quotaCheck.quota,
    });
  }

  const adminSettings = getAdminSettings();
  const effectiveMode = "all";
  const effectiveModel =
    model !== undefined ? model : conv.model || adminSettings.defaultModel || "";
  const effectiveEffort =
    effort !== undefined ? effort : conv.effort || adminSettings.defaultEffort || "low";
  if (
    effectiveMode !== conv.mode ||
    effectiveModel !== (conv.model || "") ||
    effectiveEffort !== (conv.effort || "")
  ) {
    updateConversation(
      conv.id,
      {
        mode: effectiveMode,
        model: effectiveModel,
        effort: effectiveEffort,
      },
      req.user.userId
    );
  }

  // 1. 先持久化用户提问（自动生成标题）并累计用户提问计数
  const cleanQuestion = question.trim();
  const { conversation: updatedConv } = appendMessage(conv.id, {
    role: "user",
    content: cleanQuestion,
  });
  incrementUserQuestions(req.user.userId);

  // SSE 响应头
  res.setHeader("Content-Type", "text/event-stream; charset=utf-8");
  res.setHeader("Cache-Control", "no-cache, no-transform");
  res.setHeader("Connection", "keep-alive");
  res.flushHeaders?.();

  const sendEvent = (event, data) => {
    if (!res.writableEnded) {
      res.write(`event: ${event}\ndata: ${JSON.stringify(data)}\n\n`);
    }
  };

  // 同步推送最新配额和会话元信息
  sendEvent("quota", quotaCheck.quota);
  sendEvent("conversation", {
    id: updatedConv.id,
    title: updatedConv.title,
    mode: effectiveMode,
    updatedAt: updatedConv.updatedAt,
  });

  const abortController = new AbortController();
  let abortedByClient = false;
  res.on("close", () => {
    if (!res.writableEnded) {
      abortedByClient = true;
      abortController.abort();
    }
  });

  const startedAt = Date.now();
  const partialReasoning = [];
  const partialToolMap = new Map();
  let partialThinking = null;
  let partialAnswer = "";
  let capturedSessionId = updatedConv.sessionId || null;

  const trackedEmit = (event, data) => {
    if (event === "session" && data?.sessionId) {
      capturedSessionId = data.sessionId;
    } else if (event === "thinking_delta" && data?.text) {
      if (!partialThinking) {
        partialThinking = { type: "thinking", text: "" };
        partialReasoning.push(partialThinking);
      }
      partialThinking.text += data.text;
    } else if (event === "thinking_replace" && data?.text) {
      if (!partialThinking) {
        partialThinking = { type: "thinking", text: data.text };
        partialReasoning.push(partialThinking);
      } else {
        partialThinking.text = data.text;
      }
      partialThinking = null;
    } else if (event === "promote_to_thinking") {
      const moved = (data?.text || partialAnswer || "").trim();
      if (moved) {
        partialReasoning.push({ type: "thinking", text: moved });
      }
      partialThinking = null;
      partialAnswer = "";
    } else if (event === "reset_answer") {
      partialAnswer = "";
    } else if (event === "answer_delta" && data?.text) {
      partialThinking = null;
      partialAnswer += data.text;
    } else if (event === "tool" && data) {
      partialThinking = null;
      const item = {
        type: "tool",
        id: data.id,
        name: data.name,
        summary: data.summary || "",
      };
      if (data.id) partialToolMap.set(data.id, item);
      partialReasoning.push(item);
    } else if (event === "tool_update" && data?.id) {
      const item = partialToolMap.get(data.id);
      if (item && data.summary) item.summary = data.summary;
    }
    sendEvent(event, data);
  };

  const extractToolsUsed = (reasoningList) =>
    Array.from(
      new Set(
        (reasoningList || [])
          .filter((r) => r && r.type === "tool" && r.name)
          .map((r) => String(r.name))
      )
    );

  try {
    const outcome = await streamKnowledgeQuery({
      question: cleanQuestion,
      userId: req.user.userId,
      sessionId: updatedConv.sessionId || undefined,
      mode: effectiveMode,
      model: effectiveModel,
      effort: effectiveEffort,
      abortController,
      emit: trackedEmit,
    });

    const durationSec = Number(((Date.now() - startedAt) / 1000).toFixed(1));
    if (outcome.sessionId) {
      updateConversation(conv.id, { sessionId: outcome.sessionId }, req.user.userId);
    }

    appendMessage(conv.id, {
      role: "assistant",
      content: outcome.content || "",
      reasoning: outcome.reasoning || [],
      meta: {
        durationSec,
        costUsd: outcome.costUsd ?? null,
        status: outcome.status,
        errorMessage: outcome.errorMessage || null,
      },
    });

    recordQaLog({
      conversationId: conv.id,
      userId: req.user.userId,
      userName: req.user.name,
      question: cleanQuestion,
      answer: outcome.content || "",
      reasoning: outcome.reasoning || [],
      toolsUsed: Array.isArray(outcome.toolsUsed)
        ? outcome.toolsUsed
        : extractToolsUsed(outcome.reasoning),
      model: effectiveModel,
      effort: effectiveEffort,
      durationSec,
      costUsd: outcome.costUsd ?? null,
      status: outcome.status || "done",
      errorMessage: outcome.errorMessage || null,
    });
  } catch (err) {
    const durationSec = Number(((Date.now() - startedAt) / 1000).toFixed(1));
    if (capturedSessionId) {
      updateConversation(conv.id, { sessionId: capturedSessionId }, req.user.userId);
    }

    if (abortedByClient || err?.name === "AbortError") {
      appendMessage(conv.id, {
        role: "assistant",
        content: partialAnswer || "",
        reasoning: partialReasoning,
        meta: {
          durationSec,
          costUsd: null,
          status: "stopped",
        },
      });
      recordQaLog({
        conversationId: conv.id,
        userId: req.user.userId,
        userName: req.user.name,
        question: cleanQuestion,
        answer: partialAnswer || "",
        reasoning: partialReasoning,
        toolsUsed: extractToolsUsed(partialReasoning),
        model: effectiveModel,
        effort: effectiveEffort,
        durationSec,
        costUsd: null,
        status: "stopped",
        errorMessage: null,
      });
    } else {
      console.error("[/api/conversations/:id/messages error]", err);
      const errMsg = err?.message || String(err);
      sendEvent("error", { message: errMsg });
      appendMessage(conv.id, {
        role: "assistant",
        content: "",
        reasoning: partialReasoning,
        meta: {
          durationSec,
          costUsd: null,
          status: "error",
          errorMessage: errMsg,
        },
      });
      recordQaLog({
        conversationId: conv.id,
        userId: req.user.userId,
        userName: req.user.name,
        question: cleanQuestion,
        answer: partialAnswer || "",
        reasoning: partialReasoning,
        toolsUsed: extractToolsUsed(partialReasoning),
        model: effectiveModel,
        effort: effectiveEffort,
        durationSec,
        costUsd: null,
        status: "error",
        errorMessage: errMsg,
      });
    }
  } finally {
    if (!res.writableEnded) {
      res.end();
    }
  }
});

app.listen(PORT, () => {
  const adminSettings = getAdminSettings();
  console.log(`\n🚀 营销知识库 AI 问答系统已启动:`);
  console.log(`   本机访问: http://localhost:${PORT}`);
  console.log(`   后台管理: http://localhost:${PORT}/admin`);
  console.log(`   知识库目录: ${CONFIG.kbDir}`);
  console.log(
    `   登录模式: ${
      isWecomConfigured()
        ? "企业微信正式扫码登录"
        : "待配置企微参数（已开启本地模拟登录）"
    }`
  );
  console.log(`   每日限额: 每人每天 ${adminSettings.dailyLimit} 次问答\n`);
});
