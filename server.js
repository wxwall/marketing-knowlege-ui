import "./auth.js"; // 优先加载 .env
import express from "express";
import path from "path";
import { fileURLToPath } from "url";
import { DB_CONFIG, initDatabase } from "./db.js";
import {
  AUTH_CONFIG,
  parseCookies,
  verifySessionToken,
  isUserDisabled,
  getRequestUser,
  setSessionCookie,
  clearSessionCookie,
  getUserQuota,
  consumeUserQuota,
  resetUserQuota,
  verifyAdminPassword,
  setAdminPassCookie,
  clearAdminPassCookie,
  hasValidAdminPass,
} from "./auth.js";
import {
  getAdminSettings,
  updateAdminSettings,
  createAdminUser,
  findUserByInviteCode,
  regenerateUserInviteCode,
  deleteUserRecord,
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

// 登录态鉴权中间件（同时校验账号存在性与禁用状态）
async function requireAuth(req, res, next) {
  try {
    const cookies = parseCookies(req);
    const user = verifySessionToken(cookies.mkb_session);
    if (!user || !(await getUserRecord(user.userId))) {
      return res.status(401).json({ error: "请先输入邀请码登录" });
    }
    if (await isUserDisabled(user.userId)) {
      return res.status(403).json({ error: "当前账号已被管理员禁用，请联系管理员" });
    }
    req.user = user;
    next();
  } catch (err) {
    next(err);
  }
}

// 管理员鉴权中间件（独立固定密码登录态）
async function requireAdmin(req, res, next) {
  try {
    if (!hasValidAdminPass(req)) {
      return res.status(401).json({
        error: "请先输入后台管理密码登录",
        code: "ADMIN_PASSWORD_REQUIRED",
      });
    }
    req.user = (await getRequestUser(req)) || {
      userId: "admin",
      name: "管理员",
      role: "admin",
    };
    next();
  } catch (err) {
    next(err);
  }
}

// 后台管理页面
app.get(["/admin", "/admin/"], (_req, res) => {
  res.sendFile(path.join(__dirname, "public", "admin.html"));
});

app.get("/api/health", async (_req, res) => {
  const adminSettings = await getAdminSettings();
  res.json({
    ok: true,
    storage: "mysql",
    database: DB_CONFIG.database,
    kbDir: adminSettings.paths?.kbDir || CONFIG.kbDir,
    codegraphProjectRoot:
      adminSettings.codeControls?.allowedCodePaths?.[0] ||
      CONFIG.codegraphProjectRoot,
    dailyLimit: adminSettings.dailyLimit,
  });
});

// ================= 认证与配额接口 =================
app.get("/api/auth/me", async (req, res) => {
  const rawUser = await getRequestUser(req);
  const adminSettings = await getAdminSettings();
  const record = rawUser ? await getUserRecord(rawUser.userId) : null;
  const user = rawUser && record ? rawUser : null;
  if (rawUser && !record) {
    clearSessionCookie(res);
  }
  const adminFlag = Boolean(user && (await isUserAdmin(user.userId)));
  const role = record?.role || (adminFlag ? "admin" : "user");
  res.json({
    authenticated: Boolean(user),
    isAdmin: adminFlag,
    adminPassVerified: hasValidAdminPass(req),
    user: user
      ? {
          userId: user.userId,
          name: record?.name || user.name,
          avatar: user.avatar || "",
          provider: user.provider || "invite",
          role,
          isAdmin: adminFlag,
        }
      : null,
    quota: user ? await getUserQuota(user.userId) : null,
    dailyLimit: adminSettings.dailyLimit,
    contactInfo: adminSettings.contactInfo || "",
  });
});

// 邀请码登录（关闭自助注册，仅限管理员在后台创建的用户凭邀请码登录）
app.post("/api/auth/login", async (req, res) => {
  const { inviteCode } = req.body || {};
  const cleanCode = String(inviteCode || "").trim();
  if (!cleanCode) {
    return res.status(400).json({ error: "请输入邀请码" });
  }

  const matched = await findUserByInviteCode(cleanCode);
  if (!matched) {
    return res
      .status(403)
      .json({ error: "邀请码无效，请联系管理员获取专属邀请码" });
  }
  if (matched.enabled === false) {
    clearSessionCookie(res);
    return res
      .status(403)
      .json({ error: "当前账号已被管理员禁用，请联系管理员" });
  }

  const user = {
    userId: matched.userId,
    name: matched.name,
    avatar: matched.avatar || "",
    provider: "invite",
  };
  const record = await upsertUserRecord(user);
  setSessionCookie(res, user);
  const adminFlag = await isUserAdmin(user.userId);
  res.json({
    ok: true,
    isAdmin: adminFlag,
    user: {
      ...user,
      role: record?.role || (adminFlag ? "admin" : "user"),
      isAdmin: adminFlag,
    },
    quota: await getUserQuota(user.userId),
  });
});

app.post("/api/auth/logout", (_req, res) => {
  clearSessionCookie(res);
  res.json({ ok: true });
});

// 后台管理独立状态检查
app.get("/api/admin/auth/status", (req, res) => {
  res.json({ authenticated: hasValidAdminPass(req) });
});

// 后台管理独立固定密码登录接口（无需先登录前台）
app.post("/api/admin/auth/verify", (req, res) => {
  const { password } = req.body || {};
  if (!verifyAdminPassword(password)) {
    return res.status(403).json({ error: "后台管理密码错误" });
  }
  setAdminPassCookie(res, "admin");
  res.json({ ok: true });
});

// 后台管理退出登录
app.post("/api/admin/auth/logout", (_req, res) => {
  clearAdminPassCookie(res);
  res.json({ ok: true });
});

// 返回可选模型列表与思考等级配置（融合后台配置默认值）
app.get("/api/config", async (_req, res) => {
  const config = await getClientConfig();
  const adminSettings = await getAdminSettings();
  res.json({
    ...config,
    defaults: {
      model: adminSettings.defaultModel || config.defaults?.model || "",
      effort: adminSettings.defaultEffort || config.defaults?.effort || "low",
    },
  });
});

// ================= 后台管理接口（均需管理员权限） =================
app.get("/api/admin/overview", requireAdmin, async (_req, res) => {
  res.json(await getOverviewStats(getUserQuota));
});

app.get("/api/admin/settings", requireAdmin, async (_req, res) => {
  res.json({ settings: await getAdminSettings() });
});

app.put("/api/admin/settings", requireAdmin, async (req, res) => {
  const settings = await updateAdminSettings(req.body || {});
  res.json({ settings });
});

app.get("/api/admin/users", requireAdmin, async (_req, res) => {
  const rawUsers = await listUsers();
  const users = await Promise.all(
    rawUsers.map(async (u) => ({
      ...u,
      quota: await getUserQuota(u.userId),
    }))
  );
  res.json({ users });
});

app.post("/api/admin/users", requireAdmin, async (req, res) => {
  try {
    const { name, customDailyLimit, allowedMcps } = req.body || {};
    const created = await createAdminUser({ name, customDailyLimit, allowedMcps });
    res.status(201).json({
      user: {
        ...created,
        quota: await getUserQuota(created.userId),
      },
    });
  } catch (err) {
    res.status(400).json({ error: err?.message || "创建用户失败" });
  }
});

app.post("/api/admin/users/:userId/regenerate-invite", requireAdmin, async (req, res) => {
  const updated = await regenerateUserInviteCode(req.params.userId);
  if (!updated) {
    return res.status(404).json({ error: "用户不存在" });
  }
  res.json({
    ok: true,
    user: {
      ...updated,
      quota: await getUserQuota(updated.userId),
    },
  });
});

app.delete("/api/admin/users/:userId", requireAdmin, async (req, res) => {
  const ok = await deleteUserRecord(req.params.userId);
  if (!ok) {
    return res.status(404).json({ error: "用户不存在" });
  }
  res.json({ ok: true });
});

app.patch("/api/admin/users/:userId", requireAdmin, async (req, res) => {
  const { userId } = req.params;
  const { role, enabled, customDailyLimit, allowedMcps } = req.body || {};
  const patch = {};
  if (role !== undefined) patch.role = role;
  if (enabled !== undefined) patch.enabled = enabled;
  if (customDailyLimit !== undefined) patch.customDailyLimit = customDailyLimit;
  if (allowedMcps !== undefined) patch.allowedMcps = allowedMcps;

  const updated = await updateUserRecord(userId, patch);
  if (!updated) {
    return res.status(404).json({ error: "用户不存在" });
  }
  res.json({
    user: {
      ...updated,
      quota: await getUserQuota(updated.userId),
    },
  });
});

app.post("/api/admin/users/:userId/reset-quota", requireAdmin, async (req, res) => {
  const { userId } = req.params;
  if (!(await getUserRecord(userId))) {
    return res.status(404).json({ error: "用户不存在" });
  }
  await resetUserQuota(userId);
  res.json({ ok: true, quota: await getUserQuota(userId) });
});

app.get("/api/admin/qa-logs", requireAdmin, async (req, res) => {
  const { q, userId, status, published, limit, offset } = req.query || {};
  const result = await listQaLogs({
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

app.get("/api/admin/qa-logs/:id", requireAdmin, async (req, res) => {
  const item = await getQaLog(req.params.id);
  if (!item) {
    return res.status(404).json({ error: "问答记录不存在" });
  }
  res.json({ item });
});

app.post("/api/admin/qa-logs/:id/publish-wiki", requireAdmin, async (req, res) => {
  const item = await getQaLog(req.params.id);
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
    const info = await publishQaToWiki({
      title: cleanTitle,
      category: cleanCategory,
      tags: normalizedTags,
      content: cleanContent,
      qaLogId: item.id,
      author: req.user.name || req.user.userId,
    });
    await markQaLogPublished(item.id, info);
    res.json({ ok: true, published: info });
  } catch (err) {
    console.error("[publish-wiki error]", err);
    res.status(400).json({ error: err?.message || "写入 Wiki 失败" });
  }
});

// ================= 对话接口（均需登录 + 按用户隔离） =================
app.get("/api/conversations", requireAuth, async (req, res) => {
  res.json({ conversations: await listConversations(req.user.userId) });
});

app.post("/api/conversations", requireAuth, async (req, res) => {
  const { title, mode = "all", model = "", effort = "low" } = req.body || {};
  const conv = await createConversation({
    ownerId: req.user.userId,
    title,
    mode,
    model,
    effort,
  });
  res.status(201).json({ conversation: conv });
});

app.get("/api/conversations/:id", requireAuth, async (req, res) => {
  const conv = await getConversation(req.params.id, req.user.userId);
  if (!conv) {
    return res.status(404).json({ error: "对话不存在或无权访问" });
  }
  res.json({ conversation: conv });
});

app.patch("/api/conversations/:id", requireAuth, async (req, res) => {
  const { title, mode, model, effort } = req.body || {};
  const updated = await updateConversation(
    req.params.id,
    { title, mode, model, effort },
    req.user.userId
  );
  if (!updated) {
    return res.status(404).json({ error: "对话不存在或无权访问" });
  }
  res.json({ conversation: updated });
});

app.delete("/api/conversations/:id", requireAuth, async (req, res) => {
  const ok = await deleteConversation(req.params.id, req.user.userId);
  if (!ok) {
    return res.status(404).json({ error: "对话不存在或无权访问" });
  }
  res.json({ ok: true });
});

// 向指定对话发送消息（SSE 流式返回 + 每日限额校验 + 自动落盘 MySQL）
app.post("/api/conversations/:id/messages", requireAuth, async (req, res) => {
  const conv = await getConversation(req.params.id, req.user.userId);
  if (!conv) {
    return res.status(404).json({ error: "对话不存在或无权访问" });
  }

  const { question, model, effort } = req.body || {};
  if (!question || typeof question !== "string" || !question.trim()) {
    return res.status(400).json({ error: "question 不能为空" });
  }

  // 校验并扣减当日问答配额
  const quotaCheck = await consumeUserQuota(req.user.userId);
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

  const adminSettings = await getAdminSettings();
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
    await updateConversation(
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
  const { conversation: updatedConv } = await appendMessage(conv.id, {
    role: "user",
    content: cleanQuestion,
  });
  await incrementUserQuestions(req.user.userId);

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
      await updateConversation(
        conv.id,
        { sessionId: outcome.sessionId },
        req.user.userId
      );
    }

    await appendMessage(conv.id, {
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

    await recordQaLog({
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
      await updateConversation(
        conv.id,
        { sessionId: capturedSessionId },
        req.user.userId
      );
    }

    if (abortedByClient || err?.name === "AbortError") {
      await appendMessage(conv.id, {
        role: "assistant",
        content: partialAnswer || "",
        reasoning: partialReasoning,
        meta: {
          durationSec,
          costUsd: null,
          status: "stopped",
        },
      });
      await recordQaLog({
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
      await appendMessage(conv.id, {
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
      await recordQaLog({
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

// 全局错误处理中间件
app.use((err, _req, res, _next) => {
  console.error("[server error]", err);
  if (!res.headersSent) {
    res.status(500).json({ error: err?.message || "服务器内部错误" });
  }
});

async function startServer() {
  await initDatabase();
  const adminSettings = await getAdminSettings();

  app.listen(PORT, () => {
    console.log(`\n🚀 营销知识库 AI 问答系统已启动:`);
    console.log(`   本机访问: http://localhost:${PORT}`);
    console.log(`   后台管理: http://localhost:${PORT}/admin`);
    console.log(
      `   数据库:   MySQL ${DB_CONFIG.host}:${DB_CONFIG.port}/${DB_CONFIG.database}`
    );
    console.log(`   知识库目录: ${adminSettings.paths?.kbDir || CONFIG.kbDir}`);
    console.log(`   登录模式: 仅限后台生成邀请码登录（关闭自助注册）`);
    console.log(`   每日限额: 每人每天 ${adminSettings.dailyLimit} 次问答\n`);
  });
}

startServer().catch((err) => {
  console.error("[startup fatal] 数据库初始化或服务启动失败:", err);
  process.exit(1);
});
