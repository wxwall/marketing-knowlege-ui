(() => {
  const loginScreenEl = document.getElementById("loginScreen");
  const loginSubtitleEl = document.getElementById("loginSubtitle");
  const loginForm = document.getElementById("loginForm");
  const loginInviteCodeInput = document.getElementById("loginInviteCodeInput");
  const loginContactBoxEl = document.getElementById("loginContactBox");
  const loginErrorEl = document.getElementById("loginError");

  const appEl = document.getElementById("app");
  const userAvatarEl = document.getElementById("userAvatar");
  const userNameEl = document.getElementById("userName");
  const userIdTextEl = document.getElementById("userIdText");
  const logoutBtn = document.getElementById("logoutBtn");
  const quotaLabelEl = document.getElementById("quotaLabel");
  const quotaTextEl = document.getElementById("quotaText");
  const quotaFillEl = document.getElementById("quotaFill");
  const upgradeAccountBtn = document.getElementById("upgradeAccountBtn");
  const upgradeModalEl = document.getElementById("upgradeModal");
  const upgradeModalDescEl = document.getElementById("upgradeModalDesc");
  const upgradeForm = document.getElementById("upgradeForm");
  const upgradeInviteInput = document.getElementById("upgradeInviteInput");
  const upgradeErrorEl = document.getElementById("upgradeError");
  const closeUpgradeModalBtn = document.getElementById("closeUpgradeModalBtn");
  const collapseSidebarBtn = document.getElementById("collapseSidebarBtn");
  const openSidebarBtn = document.getElementById("openSidebarBtn");
  const newChatBtn = document.getElementById("newChatBtn");
  const searchInput = document.getElementById("searchInput");
  const convListEl = document.getElementById("convList");
  const activeTitleEl = document.getElementById("activeTitle");
  const adminConsoleLinkEl = document.getElementById("adminConsoleLink");
  const modelSelect = document.getElementById("modelSelect");
  const effortSelect = document.getElementById("effortSelect");
  const messagesScrollEl = document.getElementById("messagesScroll");
  const messagesInnerEl = document.getElementById("messagesInner");
  const promptInput = document.getElementById("promptInput");
  const sendBtn = document.getElementById("sendBtn");

  const SUGGESTIONS = [
    {
      title: "知识库全景概览",
      desc: "梳理当前营销知识库包含的核心业务域与文档结构",
      prompt: "这个知识库目前包含哪些核心业务模块？请按业务域做个简要梳理。",
    },
    {
      title: "优惠券业务流程",
      desc: "产品视角了解电子券从创建、发放到核销的完整链路",
      prompt: "帮我介绍一下电子券的核心业务流程和关键规则。",
    },
    {
      title: "优惠叠加与算价规则",
      desc: "查询多活动、多券场景下的叠加互斥和算价逻辑",
      prompt: "优惠叠加和算价的核心规则是什么？有哪些常见限制？",
    },
    {
      title: "招商提报与活动管理",
      desc: "了解招商报名、提报审核与活动管理中心的核心逻辑",
      prompt: "招商提报域的核心业务流程是什么？",
    },
  ];

  let currentUser = null;
  let currentQuota = null;
  let isCurrentUserAdmin = false;
  let conversations = [];
  let activeConversationId = null;

  /**
   * 按 conversationId 维护后台正在流式运行的会话，支持自由切换会话不中断、切回无缝继续流式渲染
   * Map<string, {
   *   conversationId: string,
   *   abortController: AbortController,
   *   startTime: number,
   *   reasoning: Array<{type: 'thinking'|'tool', text?: string, id?: string, name?: string, summary?: string}>,
   *   activeThinkingItem: object | null,
   *   toolMap: Map<string, object>,
   *   answerText: string,
   *   statusHint: string,
   *   dom: object | null,
   *   domToolMap: Map<string, HTMLElement>,
   *   domActiveThinkingEl: HTMLElement | null
   * }>
   */
  const activeRuns = new Map();

  // ================= Markdown & Utilities =================
  function escapeHtml(str) {
    return String(str ?? "")
      .replace(/&/g, "&amp;")
      .replace(/</g, "&lt;")
      .replace(/>/g, "&gt;")
      .replace(/"/g, "&quot;");
  }

  function stripThinking(raw) {
    if (!raw) return "";
    const closeIdx = raw.lastIndexOf("</think>");
    if (closeIdx !== -1) {
      return raw.slice(closeIdx + "</think>".length).trimStart();
    }
    return raw.replace(/^<think>[\s\S]*$/i, "").trimStart();
  }

  function renderMarkdown(md) {
    md = stripThinking(md);
    if (!md) return "";
    const codeBlocks = [];
    let text = md.replace(/```(\w*)\n([\s\S]*?)```/g, (_, _lang, code) => {
      const idx = codeBlocks.length;
      codeBlocks.push(`<pre><code>${escapeHtml(code.trimEnd())}</code></pre>`);
      return `@@CODEBLOCK_${idx}@@`;
    });

    text = escapeHtml(text);

    text = text.replace(
      /(^\|.+\|\n\|[-:| ]+\|\n(?:\|.+\|\n?)*)/gm,
      (tableBlock) => {
        const lines = tableBlock.trim().split("\n");
        const parseRow = (line) =>
          line
            .replace(/^\||\|$/g, "")
            .split("|")
            .map((c) => c.trim());
        const headers = parseRow(lines[0])
          .map((h) => `<th>${h}</th>`)
          .join("");
        const rows = lines
          .slice(2)
          .map(
            (l) =>
              `<tr>${parseRow(l)
                .map((c) => `<td>${c}</td>`)
                .join("")}</tr>`
          )
          .join("");
        return `<table><thead><tr>${headers}</tr></thead><tbody>${rows}</tbody></table>`;
      }
    );

    text = text.replace(/^---$/gm, "<hr>");
    text = text.replace(/^#### (.+)$/gm, "<h4>$1</h4>");
    text = text.replace(/^### (.+)$/gm, "<h3>$1</h3>");
    text = text.replace(/^## (.+)$/gm, "<h2>$1</h2>");
    text = text.replace(/^# (.+)$/gm, "<h1>$1</h1>");
    text = text.replace(/^&gt; (.+)$/gm, "<blockquote>$1</blockquote>");

    text = text.replace(/(^(?:- |\* ).+(?:\n(?:- |\* ).+)*)/gm, (block) => {
      const items = block
        .split("\n")
        .map((l) => `<li>${l.replace(/^(?:- |\* )/, "")}</li>`)
        .join("");
      return `<ul>${items}</ul>`;
    });

    text = text.replace(/(^\d+\. .+(?:\n\d+\. .+)*)/gm, (block) => {
      const items = block
        .split("\n")
        .map((l) => `<li>${l.replace(/^\d+\. /, "")}</li>`)
        .join("");
      return `<ol>${items}</ol>`;
    });

    text = text.replace(/`([^`]+)`/g, "<code>$1</code>");
    text = text.replace(/\*\*([^*]+)\*\*/g, "<strong>$1</strong>");
    text = text.replace(/\*([^*]+)\*/g, "<em>$1</em>");

    text = text
      .split(/\n{2,}/)
      .map((chunk) => {
        const trimmed = chunk.trim();
        if (!trimmed) return "";
        if (
          /^<(h[1-4]|ul|ol|table|blockquote|pre|hr)|^@@CODEBLOCK_/.test(trimmed)
        ) {
          return trimmed;
        }
        return `<p>${trimmed.replace(/\n/g, "<br>")}</p>`;
      })
      .join("\n");

    codeBlocks.forEach((html, idx) => {
      text = text.replace(`@@CODEBLOCK_${idx}@@`, html);
    });

    return text;
  }

  function getTimeGroup(ts) {
    const now = new Date();
    const startOfToday = new Date(
      now.getFullYear(),
      now.getMonth(),
      now.getDate()
    ).getTime();
    const dayMs = 24 * 60 * 60 * 1000;
    if (ts >= startOfToday) return "今天";
    if (ts >= startOfToday - dayMs) return "昨天";
    if (ts >= startOfToday - 7 * dayMs) return "7 天内";
    return "更早";
  }

  function scrollToBottom() {
    messagesScrollEl.scrollTop = messagesScrollEl.scrollHeight;
  }

  function syncSendButton() {
    const currentRun = activeConversationId
      ? activeRuns.get(activeConversationId)
      : null;
    if (currentRun) {
      sendBtn.textContent = "暂停";
      sendBtn.classList.add("stopping");
      sendBtn.title = "暂停当前会话的生成";
    } else {
      sendBtn.textContent = "发送";
      sendBtn.classList.remove("stopping");
      sendBtn.title = "发送";
    }
  }

  function detachAllRunDoms() {
    for (const run of activeRuns.values()) {
      run.dom = null;
      run.domToolMap.clear();
      run.domActiveThinkingEl = null;
    }
  }

  function renderUserAndQuota() {
    if (!currentUser) return;
    if (adminConsoleLinkEl) {
      adminConsoleLinkEl.style.display = isCurrentUserAdmin
        ? "inline-flex"
        : "none";
    }
    const isGuest = Boolean(currentUser.isGuest);
    userNameEl.textContent = currentUser.name || currentUser.userId;
    userIdTextEl.textContent = isGuest
      ? `体验账号 · ${currentUser.userId}`
      : `ID: ${currentUser.userId}`;
    if (currentUser.avatar) {
      userAvatarEl.innerHTML = `<img src="${escapeHtml(currentUser.avatar)}" alt="" />`;
    } else {
      userAvatarEl.textContent = (
        currentUser.name ||
        currentUser.userId ||
        "U"
      )
        .slice(0, 1)
        .toUpperCase();
    }

    if (upgradeAccountBtn) {
      upgradeAccountBtn.style.display = isGuest ? "block" : "none";
    }
    if (quotaLabelEl) {
      quotaLabelEl.textContent = isGuest ? "体验问答额度" : "今日问答额度";
    }

    if (currentQuota) {
      const { used, limit } = currentQuota;
      quotaTextEl.textContent = `${used} / ${limit} 次`;
      const pct = Math.min(100, Math.round((used / Math.max(1, limit)) * 100));
      quotaFillEl.style.width = `${pct}%`;
      quotaFillEl.classList.toggle("full", used >= limit);
      if (used >= limit) {
        promptInput.placeholder = isGuest
          ? "体验次数已用完，请企业微信联系管理员：吴小威 获取邀请码"
          : `今日问答次数已达上限（${used}/${limit}），请明天再试`;
      } else {
        promptInput.placeholder =
          "向营销知识库提问（Enter 发送，Shift+Enter 换行）...";
      }
    }
  }

  function openUpgradeModal(customMsg) {
    if (!upgradeModalEl) return;
    upgradeErrorEl.style.display = "none";
    upgradeModalDescEl.innerHTML = customMsg
      ? escapeHtml(customMsg)
      : "您的体验次数已用完，请企业微信联系管理员：<strong>吴小威</strong>，获取专属邀请码后即可继续问答。";
    upgradeModalEl.style.display = "flex";
    setTimeout(() => upgradeInviteInput?.focus(), 50);
  }

  function closeUpgradeModal() {
    if (upgradeModalEl) upgradeModalEl.style.display = "none";
  }

  function showLoginScreen(authInfo) {
    currentUser = null;
    currentQuota = null;
    isCurrentUserAdmin = false;
    if (adminConsoleLinkEl) adminConsoleLinkEl.style.display = "none";
    appEl.style.display = "none";
    loginScreenEl.style.display = "flex";
    loginErrorEl.style.display = "none";
    const limit = authInfo?.dailyLimit || 10;
    loginSubtitleEl.textContent = `请输入管理员分配的专属邀请码 · 每人每日 ${limit} 次问答额度`;

    const contactText = String(authInfo?.contactInfo || "").trim();
    if (loginContactBoxEl) {
      if (contactText) {
        loginContactBoxEl.textContent = contactText;
        loginContactBoxEl.style.display = "block";
      } else {
        loginContactBoxEl.style.display = "none";
      }
    }
    setTimeout(() => loginInviteCodeInput?.focus(), 50);
  }

  async function enterChatApp() {
    loginScreenEl.style.display = "none";
    appEl.style.display = "flex";
    renderUserAndQuota();

    const [cfg, list] = await Promise.all([
      apiGetConfig().catch(() => null),
      apiListConversations(),
    ]);
    if (cfg) {
      populateSelect(modelSelect, cfg.models);
      populateSelect(effortSelect, cfg.efforts);
      effortSelect.value = cfg.defaults?.effort || "low";
    }
    conversations = list;
    renderSidebar();
    renderWelcome();
  }

  // ================= API Helpers =================
  async function apiGetAuthMe() {
    const res = await fetch("/api/auth/me");
    return res.json();
  }

  async function apiListConversations() {
    const res = await fetch("/api/conversations");
    if (res.status === 401) return [];
    const data = await res.json();
    return data.conversations || [];
  }

  async function apiGetConversation(id) {
    const res = await fetch(`/api/conversations/${encodeURIComponent(id)}`);
    if (!res.ok) return null;
    const data = await res.json();
    return data.conversation || null;
  }

  async function apiGetConfig() {
    const res = await fetch("/api/config");
    if (!res.ok) return null;
    return res.json();
  }

  async function apiCreateConversation({ mode, model, effort }) {
    const res = await fetch("/api/conversations", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ title: "新对话", mode, model, effort }),
    });
    const data = await res.json();
    return data.conversation;
  }

  async function apiPatchConversation(id, patch) {
    const res = await fetch(`/api/conversations/${encodeURIComponent(id)}`, {
      method: "PATCH",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify(patch),
    });
    if (!res.ok) return null;
    const data = await res.json();
    return data.conversation;
  }

  async function apiDeleteConversation(id) {
    const res = await fetch(`/api/conversations/${encodeURIComponent(id)}`, {
      method: "DELETE",
    });
    return res.ok;
  }

  // ================= Sidebar Rendering =================
  function renderSidebar() {
    const keyword = searchInput.value.trim().toLowerCase();
    const filtered = keyword
      ? conversations.filter((c) =>
          (c.title || "").toLowerCase().includes(keyword)
        )
      : conversations;

    convListEl.innerHTML = "";
    if (!filtered.length) {
      convListEl.innerHTML = `<div class="conv-empty">${
        keyword ? "未找到匹配的对话" : "还没有历史对话，开始提问吧"
      }</div>`;
      return;
    }

    const groups = new Map();
    for (const conv of filtered) {
      const label = getTimeGroup(conv.updatedAt || conv.createdAt || Date.now());
      if (!groups.has(label)) groups.set(label, []);
      groups.get(label).push(conv);
    }

    for (const [label, items] of groups.entries()) {
      const groupLabel = document.createElement("div");
      groupLabel.className = "conv-group-label";
      groupLabel.textContent = label;
      convListEl.appendChild(groupLabel);

      for (const conv of items) {
        const item = document.createElement("div");
        item.className =
          "conv-item" + (conv.id === activeConversationId ? " active" : "");

        if (activeRuns.has(conv.id)) {
          const runningDot = document.createElement("span");
          runningDot.className = "conv-running-dot";
          runningDot.title = "正在推理中...";
          item.appendChild(runningDot);
        }

        const titleSpan = document.createElement("span");
        titleSpan.className = "conv-title";
        titleSpan.textContent = conv.title || "新对话";
        titleSpan.title = conv.title || "新对话";

        const actions = document.createElement("div");
        actions.className = "conv-item-actions";

        const renameBtn = document.createElement("button");
        renameBtn.className = "conv-mini-btn";
        renameBtn.title = "重命名";
        renameBtn.innerHTML = `<svg width="13" height="13" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2"><path d="M12 20h9"/><path d="M16.5 3.5a2.121 2.121 0 0 1 3 3L7 19l-4 1 1-4L16.5 3.5z"/></svg>`;
        renameBtn.addEventListener("click", async (e) => {
          e.stopPropagation();
          const nextTitle = window.prompt("重命名对话", conv.title || "");
          if (nextTitle && nextTitle.trim()) {
            const updated = await apiPatchConversation(conv.id, {
              title: nextTitle.trim(),
            });
            if (updated) {
              conv.title = updated.title;
              if (conv.id === activeConversationId) {
                activeTitleEl.textContent = updated.title;
              }
              renderSidebar();
            }
          }
        });

        const delBtn = document.createElement("button");
        delBtn.className = "conv-mini-btn del";
        delBtn.title = "删除对话";
        delBtn.innerHTML = `<svg width="13" height="13" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2"><polyline points="3 6 5 6 21 6"/><path d="M19 6l-1 14a2 2 0 0 1-2 2H8a2 2 0 0 1-2-2L5 6"/><path d="M10 11v6"/><path d="M14 11v6"/></svg>`;
        delBtn.addEventListener("click", async (e) => {
          e.stopPropagation();
          if (!window.confirm(`确定删除对话「${conv.title}」吗？`)) return;
          // 如果该对话正在运行，删除时中止它
          const running = activeRuns.get(conv.id);
          if (running) {
            running.abortController.abort();
            activeRuns.delete(conv.id);
          }
          const ok = await apiDeleteConversation(conv.id);
          if (ok) {
            conversations = conversations.filter((c) => c.id !== conv.id);
            if (activeConversationId === conv.id) {
              activeConversationId = null;
              renderWelcome();
            }
            syncSendButton();
            renderSidebar();
          }
        });

        actions.appendChild(renameBtn);
        actions.appendChild(delBtn);

        item.appendChild(titleSpan);
        item.appendChild(actions);

        item.addEventListener("click", () => selectConversation(conv.id));
        convListEl.appendChild(item);
      }
    }
  }

  // ================= Main View Rendering =================
  function renderWelcome() {
    detachAllRunDoms();
    activeTitleEl.textContent = "新对话";
    messagesInnerEl.innerHTML = "";

    const wrap = document.createElement("div");
    wrap.className = "welcome";
    wrap.innerHTML = `
      <div class="welcome-logo">M</div>
      <h1>你好，想了解哪块营销业务？</h1>
      <p>兴盛优选营销知识库智能AI，可以咨询营销任何业务，帮助排查线上问题。</p>
      <div class="prompt-grid" id="promptGrid"></div>
    `;

    const grid = wrap.querySelector("#promptGrid");
    for (const s of SUGGESTIONS) {
      const card = document.createElement("div");
      card.className = "prompt-card";
      card.innerHTML = `
        <div class="prompt-card-title">${escapeHtml(s.title)}</div>
        <div class="prompt-card-desc">${escapeHtml(s.desc)}</div>
      `;
      card.addEventListener("click", () => handleSend(s.prompt));
      grid.appendChild(card);
    }

    messagesInnerEl.appendChild(wrap);
    syncSendButton();
  }

  function appendUserBubble(text) {
    const welcome = messagesInnerEl.querySelector(".welcome");
    if (welcome) welcome.remove();

    const row = document.createElement("div");
    row.className = "msg-row user";
    const bubble = document.createElement("div");
    bubble.className = "user-bubble";
    bubble.textContent = text;
    row.appendChild(bubble);
    messagesInnerEl.appendChild(row);
    scrollToBottom();
  }

  function buildAssistantDom(initialLoading = false) {
    const welcome = messagesInnerEl.querySelector(".welcome");
    if (welcome) welcome.remove();

    const row = document.createElement("div");
    row.className = "msg-row assistant";

    const avatar = document.createElement("div");
    avatar.className = "ai-avatar";
    avatar.textContent = "AI";

    const body = document.createElement("div");
    body.className = "ai-body";

    const reasoningBox = document.createElement("details");
    reasoningBox.className = "reasoning-box";
    reasoningBox.style.display = "none";

    const reasoningSummary = document.createElement("summary");
    reasoningSummary.textContent = "推理与排查过程";

    const reasoningBody = document.createElement("div");
    reasoningBody.className = "reasoning-body";

    reasoningBox.appendChild(reasoningSummary);
    reasoningBox.appendChild(reasoningBody);

    const content = document.createElement("div");
    content.className = "md";
    if (initialLoading) {
      content.innerHTML = `<span class="typing"><span class="dot"></span><span class="dot"></span><span class="dot"></span> 正在思考并检索知识库...</span>`;
    }

    const footer = document.createElement("div");
    footer.className = "ai-footer";

    body.appendChild(reasoningBox);
    body.appendChild(content);
    body.appendChild(footer);

    row.appendChild(avatar);
    row.appendChild(body);
    messagesInnerEl.appendChild(row);

    return { reasoningBox, reasoningSummary, reasoningBody, content, footer };
  }

  function renderFooterActions(footerEl, rawText, meta, shareCtx = null) {
    footerEl.innerHTML = "";
    if (rawText) {
      const copyBtn = document.createElement("button");
      copyBtn.className = "copy-btn";
      copyBtn.textContent = "复制回答";
      copyBtn.addEventListener("click", async () => {
        try {
          await navigator.clipboard.writeText(rawText);
          copyBtn.textContent = "已复制 ✓";
          setTimeout(() => (copyBtn.textContent = "复制回答"), 1600);
        } catch {
          copyBtn.textContent = "复制失败";
        }
      });
      footerEl.appendChild(copyBtn);

      if (shareCtx) {
        const shareBtn = document.createElement("button");
        shareBtn.className = "copy-btn";
        shareBtn.textContent = "分享回答";
        shareBtn.addEventListener("click", async () => {
          if (shareBtn.dataset.busy === "1") return;
          shareBtn.dataset.busy = "1";
          shareBtn.textContent = "生成链接...";
          try {
            const res = await fetch("/api/shares", {
              method: "POST",
              headers: { "Content-Type": "application/json" },
              body: JSON.stringify({
                conversationId: shareCtx.conversationId || null,
                messageId: shareCtx.messageId || null,
                question: shareCtx.question || "",
                answer: rawText,
                reasoning: shareCtx.reasoning || [],
                meta: meta || null,
              }),
            });
            const data = await res.json();
            if (!res.ok || !data.url) {
              throw new Error(data.error || "生成分享链接失败");
            }
            const shareUrl = `${window.location.origin}${data.url}`;
            try {
              await navigator.clipboard.writeText(shareUrl);
              shareBtn.textContent = "已复制分享链接 ✓";
            } catch {
              window.prompt("复制下方分享链接发给同事：", shareUrl);
              shareBtn.textContent = "分享链接已生成 ✓";
            }
            setTimeout(() => {
              shareBtn.textContent = "分享回答";
            }, 2500);
          } catch (err) {
            window.alert(`分享失败：${err.message}`);
            shareBtn.textContent = "分享回答";
          } finally {
            delete shareBtn.dataset.busy;
          }
        });
        footerEl.appendChild(shareBtn);
      }
    }

    if (meta) {
      const parts = [];
      if (meta.status === "stopped") parts.push("已暂停");
      else if (meta.status === "error") parts.push("异常");
      else parts.push("完成");
      if (meta.durationSec != null) parts.push(`耗时 ${meta.durationSec}s`);
      if (meta.costUsd != null) parts.push(`$${Number(meta.costUsd).toFixed(4)}`);
      const info = document.createElement("span");
      info.textContent = parts.join(" · ");
      footerEl.appendChild(info);
    }
  }

  function formatReasoningSummary(reasoning, finished, statusHint) {
    const toolCount = reasoning.filter((r) => r.type === "tool").length;
    const thinkCount = reasoning.filter((r) => r.type === "thinking").length;
    const parts = [];
    if (toolCount > 0) parts.push(`调用 ${toolCount} 次工具`);
    if (thinkCount > 0) parts.push(`${thinkCount} 段推导`);
    const detail = parts.length ? ` · ${parts.join("，")}` : "";
    return finished
      ? `推理与排查过程${detail}（点击展开）`
      : `推理与排查过程（${statusHint || "进行中"}${detail}）`;
  }

  // 把一个正在运行的 run 挂载到当前页面的 DOM 上（用于新建或切回会话时无缝续接流式显示）
  function attachRunToView(run) {
    const dom = buildAssistantDom(!run.answerText);
    run.dom = dom;
    run.domToolMap.clear();
    run.domActiveThinkingEl = null;

    if (run.reasoning.length > 0) {
      dom.reasoningBox.style.display = "block";
      for (const item of run.reasoning) {
        if (item.type === "thinking") {
          const div = document.createElement("div");
          div.className = "reasoning-text";
          div.textContent = item.text || "";
          dom.reasoningBody.appendChild(div);
          if (item === run.activeThinkingItem) {
            run.domActiveThinkingEl = div;
          }
        } else if (item.type === "tool") {
          const step = document.createElement("div");
          step.className = "tool-step";
          step.innerHTML = `<span>🔍 调用工具</span><code>${escapeHtml(
            item.name
          )}</code><span class="tool-summary">${escapeHtml(
            item.summary || ""
          )}</span>`;
          dom.reasoningBody.appendChild(step);
          if (item.id) run.domToolMap.set(item.id, step);
        }
      }
      dom.reasoningSummary.textContent = formatReasoningSummary(
        run.reasoning,
        false,
        run.statusHint
      );
      dom.reasoningBody.scrollTop = dom.reasoningBody.scrollHeight;
    }

    if (run.answerText) {
      dom.content.innerHTML = renderMarkdown(run.answerText);
    }
    scrollToBottom();
  }

  function renderStoredAssistantMessage(msg, convId = null, prevQuestion = "") {
    const dom = buildAssistantDom(false);
    const reasoning = Array.isArray(msg.reasoning) ? msg.reasoning : [];

    if (reasoning.length > 0) {
      dom.reasoningBox.style.display = "block";
      for (const item of reasoning) {
        if (item.type === "thinking" && item.text) {
          const div = document.createElement("div");
          div.className = "reasoning-text";
          div.textContent = item.text;
          dom.reasoningBody.appendChild(div);
        } else if (item.type === "tool") {
          const step = document.createElement("div");
          step.className = "tool-step";
          step.innerHTML = `<span>🔍 调用工具</span><code>${escapeHtml(
            item.name
          )}</code><span class="tool-summary">${escapeHtml(
            item.summary || ""
          )}</span>`;
          dom.reasoningBody.appendChild(step);
        }
      }
      dom.reasoningSummary.textContent = formatReasoningSummary(
        reasoning,
        true
      );
    }

    if (msg.meta?.status === "error" && msg.meta?.errorMessage) {
      dom.content.innerHTML = `<div class="error-box">查询失败：${escapeHtml(
        msg.meta.errorMessage
      )}</div>`;
    } else if (msg.content) {
      dom.content.innerHTML = renderMarkdown(msg.content);
    } else if (msg.meta?.status === "stopped") {
      dom.content.innerHTML = `<span style="color:var(--muted);">已暂停本次查询。</span>`;
    } else {
      dom.content.innerHTML = `<span style="color:var(--muted);">（无返回内容）</span>`;
    }

    renderFooterActions(dom.footer, msg.content, msg.meta, {
      conversationId: convId,
      messageId: msg.id,
      question: prevQuestion,
      reasoning,
    });
  }

  async function selectConversation(id) {
    // 切换会话绝不中断后台正在推理的会话，仅解绑旧 DOM 引用
    detachAllRunDoms();

    const conv = await apiGetConversation(id);
    if (!conv) return;

    activeConversationId = conv.id;
    activeTitleEl.textContent = conv.title || "新对话";
    modelSelect.value = conv.model || "";
    effortSelect.value = conv.effort || "low";

    messagesInnerEl.innerHTML = "";
    const running = activeRuns.get(conv.id);

    const hasMessages = Array.isArray(conv.messages) && conv.messages.length > 0;
    if (!hasMessages && !running) {
      renderWelcome();
      activeTitleEl.textContent = conv.title || "新对话";
    } else {
      if (hasMessages) {
        let lastUserQuestion = "";
        for (const msg of conv.messages) {
          if (msg.role === "user") {
            lastUserQuestion = msg.content || "";
            appendUserBubble(msg.content);
          } else {
            renderStoredAssistantMessage(msg, conv.id, lastUserQuestion);
          }
        }
      }
      // 如果这个会话正好在后台运行，无缝把实时推导与流式正文挂上来继续渲染
      if (running) {
        attachRunToView(running);
      }
      scrollToBottom();
    }

    syncSendButton();
    renderSidebar();
  }

  function startNewChat() {
    // 点新建对话同样不中断其他正在运行的会话
    activeConversationId = null;
    renderWelcome();
    renderSidebar();
    promptInput.focus();
  }

  // ================= Send & Background-Safe Stream =================
  async function handleSend(presetText) {
    const question = (presetText ?? promptInput.value).trim();
    if (!question) return;

    // 当前对话正在生成时，不允许重复提交
    if (activeConversationId && activeRuns.has(activeConversationId)) return;

    // 前端预提示配额已满
    if (currentQuota && currentQuota.remaining <= 0) {
      if (currentUser?.isGuest) {
        openUpgradeModal(
          "您的体验次数已用完，请企业微信联系管理员：吴小威，获取专属邀请码后即可继续问答。"
        );
      } else {
        window.alert(
          `今日问答次数已达上限（${currentQuota.used}/${currentQuota.limit}），请明天再试。`
        );
      }
      return;
    }

    promptInput.value = "";
    promptInput.style.height = "auto";

    let targetConvId = activeConversationId;
    if (!targetConvId) {
      const created = await apiCreateConversation({
        mode: "all",
        model: modelSelect.value,
        effort: effortSelect.value || "low",
      });
      targetConvId = created.id;
      activeConversationId = created.id;
      conversations.unshift({
        id: created.id,
        title: created.title,
        mode: created.mode,
        model: created.model,
        effort: created.effort,
        createdAt: created.createdAt,
        updatedAt: created.updatedAt,
      });
    }

    appendUserBubble(question);

    const run = {
      conversationId: targetConvId,
      abortController: new AbortController(),
      startTime: Date.now(),
      reasoning: [],
      activeThinkingItem: null,
      toolMap: new Map(),
      answerText: "",
      statusHint: "正在思考",
      dom: null,
      domToolMap: new Map(),
      domActiveThinkingEl: null,
    };

    activeRuns.set(targetConvId, run);
    attachRunToView(run);
    syncSendButton();
    renderSidebar();

    const syncDomSummary = (finished) => {
      if (!run.dom) return;
      run.dom.reasoningSummary.textContent = formatReasoningSummary(
        run.reasoning,
        finished,
        run.statusHint
      );
    };

    const pushThinkingDelta = (delta) => {
      if (!delta) return;
      run.statusHint = "正在推导";
      if (!run.activeThinkingItem) {
        run.activeThinkingItem = { type: "thinking", text: "" };
        run.reasoning.push(run.activeThinkingItem);
        if (run.dom) {
          run.dom.reasoningBox.style.display = "block";
          const div = document.createElement("div");
          div.className = "reasoning-text";
          run.dom.reasoningBody.appendChild(div);
          run.domActiveThinkingEl = div;
        }
      }
      run.activeThinkingItem.text += delta;
      if (run.dom && run.domActiveThinkingEl) {
        run.domActiveThinkingEl.textContent += delta;
        run.dom.reasoningBody.scrollTop = run.dom.reasoningBody.scrollHeight;
        syncDomSummary(false);
        scrollToBottom();
      }
    };

    const setThinkingBlock = (text) => {
      const clean = (text || "").trim();
      if (!clean) return;
      run.statusHint = "正在推导";
      if (!run.activeThinkingItem) {
        const item = { type: "thinking", text: clean };
        run.reasoning.push(item);
        if (run.dom) {
          run.dom.reasoningBox.style.display = "block";
          const div = document.createElement("div");
          div.className = "reasoning-text";
          div.textContent = clean;
          run.dom.reasoningBody.appendChild(div);
        }
      } else {
        run.activeThinkingItem.text = clean;
        if (run.dom && run.domActiveThinkingEl) {
          run.domActiveThinkingEl.textContent = clean;
        }
      }
      run.activeThinkingItem = null;
      run.domActiveThinkingEl = null;
      if (run.dom) {
        run.dom.reasoningBody.scrollTop = run.dom.reasoningBody.scrollHeight;
        syncDomSummary(false);
        scrollToBottom();
      }
    };

    const renderRunAnswer = () => {
      if (!run.dom) return;
      if (run.answerText) {
        run.dom.content.innerHTML = renderMarkdown(run.answerText);
      } else {
        run.dom.content.innerHTML = `<span class="typing"><span class="dot"></span><span class="dot"></span><span class="dot"></span> 正在思考并检索知识库...</span>`;
      }
      scrollToBottom();
    };

    let gotResult = false;

    try {
      const res = await fetch(
        `/api/conversations/${encodeURIComponent(targetConvId)}/messages`,
        {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          signal: run.abortController.signal,
          body: JSON.stringify({
            question,
            mode: "all",
            model: modelSelect.value,
            effort: effortSelect.value || "low",
          }),
        }
      );

      if (!res.ok) {
        let errText = `HTTP ${res.status}`;
        let errCode = "";
        try {
          const errJson = await res.json();
          errText = errJson.error || errText;
          errCode = errJson.code || "";
          if (errJson.quota) {
            currentQuota = errJson.quota;
            renderUserAndQuota();
          }
        } catch {
          errText = (await res.text()) || errText;
        }
        if (res.status === 401) {
          const authInfo = await apiGetAuthMe();
          showLoginScreen(authInfo);
          return;
        }
        if (errCode === "GUEST_TRIAL_EXHAUSTED") {
          openUpgradeModal(errText);
        }
        throw new Error(errText);
      }

      const reader = res.body.getReader();
      const decoder = new TextDecoder("utf-8");
      let buffer = "";

      while (true) {
        const { value, done } = await reader.read();
        if (done) break;
        buffer += decoder.decode(value, { stream: true });

        const events = buffer.split("\n\n");
        buffer = events.pop() || "";

        for (const rawEvent of events) {
          const lines = rawEvent.split("\n");
          let eventName = "message";
          let dataStr = "";
          for (const line of lines) {
            if (line.startsWith("event:")) eventName = line.slice(6).trim();
            if (line.startsWith("data:")) dataStr += line.slice(5).trim();
          }
          if (!dataStr) continue;

          let payload;
          try {
            payload = JSON.parse(dataStr);
          } catch {
            continue;
          }

          if (eventName === "quota" && payload) {
            currentQuota = payload;
            renderUserAndQuota();
          } else if (eventName === "conversation" && payload.id) {
            const existing = conversations.find((c) => c.id === payload.id);
            if (existing) {
              existing.title = payload.title;
              existing.mode = payload.mode;
              existing.updatedAt = payload.updatedAt;
            }
            conversations.sort((a, b) => (b.updatedAt || 0) - (a.updatedAt || 0));
            if (activeConversationId === payload.id) {
              activeTitleEl.textContent = payload.title;
            }
            renderSidebar();
          } else if (eventName === "thinking_delta") {
            pushThinkingDelta(payload.text);
          } else if (eventName === "thinking_replace") {
            setThinkingBlock(payload.text);
          } else if (eventName === "reset_answer") {
            run.answerText = "";
            renderRunAnswer();
          } else if (eventName === "promote_to_thinking") {
            const moved = (payload.text || run.answerText || "").trim();
            if (moved) setThinkingBlock(moved);
            run.answerText = "";
            renderRunAnswer();
          } else if (eventName === "answer_delta") {
            run.activeThinkingItem = null;
            run.domActiveThinkingEl = null;
            run.answerText += payload.text || "";
            renderRunAnswer();
          } else if (eventName === "tool") {
            run.activeThinkingItem = null;
            run.domActiveThinkingEl = null;
            run.statusHint = `正在调用 ${payload.name}`;
            const item = {
              type: "tool",
              id: payload.id,
              name: payload.name,
              summary: payload.summary || "",
            };
            run.reasoning.push(item);
            if (payload.id) run.toolMap.set(payload.id, item);

            if (run.dom) {
              run.dom.reasoningBox.style.display = "block";
              const step = document.createElement("div");
              step.className = "tool-step";
              step.innerHTML = `<span>🔍 调用工具</span><code>${escapeHtml(
                payload.name
              )}</code><span class="tool-summary">${escapeHtml(
                payload.summary || ""
              )}</span>`;
              run.dom.reasoningBody.appendChild(step);
              if (payload.id) run.domToolMap.set(payload.id, step);
              run.dom.reasoningBody.scrollTop =
                run.dom.reasoningBody.scrollHeight;
              syncDomSummary(false);
              scrollToBottom();
            }
          } else if (eventName === "tool_update") {
            const item = payload.id ? run.toolMap.get(payload.id) : null;
            if (item && payload.summary) item.summary = payload.summary;
            const step = payload.id ? run.domToolMap.get(payload.id) : null;
            if (step && payload.summary) {
              const sumEl = step.querySelector(".tool-summary");
              if (sumEl) sumEl.textContent = payload.summary;
            }
          } else if (eventName === "result") {
            gotResult = true;
            if (
              payload.thinking &&
              !run.reasoning.some((r) => r.type === "thinking")
            ) {
              setThinkingBlock(payload.thinking);
            }
            if (payload.text) run.answerText = payload.text;
            const durationSec = Number(
              ((Date.now() - run.startTime) / 1000).toFixed(1)
            );
            if (run.dom) {
              if (run.dom.reasoningBox.style.display !== "none") {
                syncDomSummary(true);
              }
              run.dom.content.innerHTML = renderMarkdown(
                run.answerText || "（无返回内容）"
              );
              renderFooterActions(
                run.dom.footer,
                run.answerText,
                {
                  status: "done",
                  durationSec,
                  costUsd: payload.costUsd ?? null,
                },
                {
                  conversationId: targetConvId,
                  question,
                  reasoning: run.reasoning,
                }
              );
              scrollToBottom();
            }
          } else if (eventName === "error") {
            gotResult = true;
            const durationSec = Number(
              ((Date.now() - run.startTime) / 1000).toFixed(1)
            );
            if (run.dom) {
              if (run.dom.reasoningBox.style.display !== "none") {
                syncDomSummary(true);
              }
              run.dom.content.innerHTML = `<div class="error-box">查询失败：${escapeHtml(
                payload.message || "未知错误"
              )}</div>`;
              renderFooterActions(run.dom.footer, "", {
                status: "error",
                durationSec,
              });
              scrollToBottom();
            }
          }
        }
      }
    } catch (err) {
      const durationSec = Number(
        ((Date.now() - run.startTime) / 1000).toFixed(1)
      );
      if (err.name === "AbortError") {
        if (!gotResult && run.dom) {
          if (run.dom.reasoningBox.style.display !== "none") {
            syncDomSummary(true);
          }
          if (!run.answerText) {
            run.dom.content.innerHTML = `<span style="color:var(--muted);">已暂停本次查询。</span>`;
          }
          renderFooterActions(run.dom.footer, run.answerText, {
            status: "stopped",
            durationSec,
          });
        }
      } else if (run.dom) {
        run.dom.content.innerHTML = `<div class="error-box">请求异常：${escapeHtml(
          err.message
        )}</div>`;
      }
    } finally {
      activeRuns.delete(targetConvId);
      syncSendButton();
      renderSidebar();
      if (activeConversationId === targetConvId) {
        promptInput.focus();
      }
    }
  }

  // ================= Events & Init =================
  collapseSidebarBtn.addEventListener("click", () => {
    appEl.classList.add("sidebar-collapsed");
  });

  openSidebarBtn.addEventListener("click", () => {
    appEl.classList.remove("sidebar-collapsed");
  });

  newChatBtn.addEventListener("click", startNewChat);
  searchInput.addEventListener("input", renderSidebar);

  modelSelect.addEventListener("change", () => {
    if (activeConversationId) {
      apiPatchConversation(activeConversationId, { model: modelSelect.value });
    }
  });

  effortSelect.addEventListener("change", () => {
    if (activeConversationId) {
      apiPatchConversation(activeConversationId, {
        effort: effortSelect.value,
      });
    }
  });

  sendBtn.addEventListener("click", () => {
    const currentRun = activeConversationId
      ? activeRuns.get(activeConversationId)
      : null;
    if (currentRun) {
      currentRun.abortController.abort();
    } else {
      handleSend();
    }
  });

  promptInput.addEventListener("keydown", (e) => {
    if (e.key === "Enter" && !e.shiftKey) {
      e.preventDefault();
      const currentRun = activeConversationId
        ? activeRuns.get(activeConversationId)
        : null;
      if (!currentRun) handleSend();
    }
  });

  promptInput.addEventListener("input", () => {
    promptInput.style.height = "auto";
    promptInput.style.height = Math.min(promptInput.scrollHeight, 180) + "px";
  });

  function populateSelect(selectEl, items) {
    if (!Array.isArray(items) || !items.length) return;
    selectEl.innerHTML = "";
    for (const item of items) {
      const opt = document.createElement("option");
      opt.value = item.value;
      opt.textContent = item.label;
      selectEl.appendChild(opt);
    }
  }

  loginForm.addEventListener("submit", async (e) => {
    e.preventDefault();
    loginErrorEl.style.display = "none";
    const inviteCode = loginInviteCodeInput.value.trim();
    if (!inviteCode) return;
    try {
      const res = await fetch("/api/auth/login", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ inviteCode }),
      });
      const data = await res.json();
      if (!res.ok) throw new Error(data.error || "登录失败");
      currentUser = data.user;
      currentQuota = data.quota;
      isCurrentUserAdmin = Boolean(
        data.isAdmin || data.user?.role === "admin"
      );
      loginInviteCodeInput.value = "";
      await enterChatApp();
    } catch (err) {
      loginErrorEl.textContent = err.message;
      loginErrorEl.style.display = "block";
    }
  });

  upgradeAccountBtn?.addEventListener("click", () => openUpgradeModal());
  closeUpgradeModalBtn?.addEventListener("click", closeUpgradeModal);
  upgradeModalEl?.addEventListener("click", (e) => {
    if (e.target === upgradeModalEl) closeUpgradeModal();
  });

  upgradeForm?.addEventListener("submit", async (e) => {
    e.preventDefault();
    upgradeErrorEl.style.display = "none";
    const inviteCode = upgradeInviteInput.value.trim();
    if (!inviteCode) return;
    try {
      const res = await fetch("/api/auth/login", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ inviteCode }),
      });
      const data = await res.json();
      if (!res.ok) throw new Error(data.error || "邀请码无效");
      currentUser = data.user;
      currentQuota = data.quota;
      isCurrentUserAdmin = Boolean(
        data.isAdmin || data.user?.role === "admin"
      );
      upgradeInviteInput.value = "";
      closeUpgradeModal();
      await enterChatApp();
    } catch (err) {
      upgradeErrorEl.textContent = err.message;
      upgradeErrorEl.style.display = "block";
    }
  });

  logoutBtn.addEventListener("click", async () => {
    for (const run of activeRuns.values()) {
      run.abortController.abort();
    }
    activeRuns.clear();
    await fetch("/api/auth/logout", { method: "POST" });
    activeConversationId = null;
    conversations = [];
    const authInfo = await apiGetAuthMe();
    showLoginScreen(authInfo);
  });

  async function init() {
    const authInfo = await apiGetAuthMe();
    if (authInfo?.authenticated && authInfo.user) {
      currentUser = authInfo.user;
      currentQuota = authInfo.quota;
      isCurrentUserAdmin = Boolean(
        authInfo.isAdmin || authInfo.user?.role === "admin"
      );
      await enterChatApp();
    } else {
      showLoginScreen(authInfo);
    }
  }

  init();
})();
