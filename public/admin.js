(() => {
  // ================= DOM References =================
  const toastContainerEl = document.getElementById("toastContainer");
  const authGateEl = document.getElementById("authGate");
  const authGateTitleEl = document.getElementById("authGateTitle");
  const authGateDescEl = document.getElementById("authGateDesc");
  const authGateActionsEl = document.getElementById("authGateActions");
  const authGateBackBtn = document.getElementById("authGateBackBtn");
  const adminPassForm = document.getElementById("adminPassForm");
  const adminPassInput = document.getElementById("adminPassInput");
  const adminPassError = document.getElementById("adminPassError");

  const adminShellEl = document.getElementById("adminShell");
  const sidebarNavEl = document.getElementById("sidebarNav");
  const openMobileNavBtn = document.getElementById("openMobileNavBtn");
  const closeMobileNavBtn = document.getElementById("closeMobileNavBtn");
  const sidebarBackdropEl = document.getElementById("sidebarBackdrop");
  const adminAvatarEl = document.getElementById("adminAvatar");
  const adminNameEl = document.getElementById("adminName");
  const adminUserIdEl = document.getElementById("adminUserId");
  const adminLogoutBtn = document.getElementById("adminLogoutBtn");

  const pageTitleEl = document.getElementById("pageTitle");
  const pageSubtitleEl = document.getElementById("pageSubtitle");
  const refreshCurrentTabBtn = document.getElementById("refreshCurrentTabBtn");

  // Tab 1: Overview
  const kpiTodayQuestionsEl = document.getElementById("kpiTodayQuestions");
  const kpiTotalQuestionsEl = document.getElementById("kpiTotalQuestions");
  const kpiTotalUsersEl = document.getElementById("kpiTotalUsers");
  const kpiPublishedWikiEl = document.getElementById("kpiPublishedWiki");
  const overviewGovernanceBadgesEl = document.getElementById("overviewGovernanceBadges");
  const recentQaListEl = document.getElementById("recentQaList");
  const jumpToSettingsBtn = document.getElementById("jumpToSettingsBtn");
  const jumpToQaLogsBtn = document.getElementById("jumpToQaLogsBtn");

  // Tab 2: QA Logs
  const qaSearchInput = document.getElementById("qaSearchInput");
  const qaUserFilter = document.getElementById("qaUserFilter");
  const qaStatusFilter = document.getElementById("qaStatusFilter");
  const qaPublishedFilter = document.getElementById("qaPublishedFilter");
  const qaSearchBtn = document.getElementById("qaSearchBtn");
  const qaLogsTbody = document.getElementById("qaLogsTbody");
  const qaPaginationInfo = document.getElementById("qaPaginationInfo");
  const qaPrevPageBtn = document.getElementById("qaPrevPageBtn");
  const qaNextPageBtn = document.getElementById("qaNextPageBtn");
  const qaPageIndicator = document.getElementById("qaPageIndicator");

  // Tab 3: Users
  const userSearchInput = document.getElementById("userSearchInput");
  const openCreateUserBtn = document.getElementById("openCreateUserBtn");
  const usersTbody = document.getElementById("usersTbody");

  // Tab 4: Settings
  const settingsForm = document.getElementById("settingsForm");
  const settingKbDir = document.getElementById("settingKbDir");
  const settingClaudeExe = document.getElementById("settingClaudeExe");
  const settingCodegraphJs = document.getElementById("settingCodegraphJs");
  const settingKylinMcpJs = document.getElementById("settingKylinMcpJs");
  const settingDailyLimit = document.getElementById("settingDailyLimit");
  const settingDefaultEffort = document.getElementById("settingDefaultEffort");
  const settingMaxTurns = document.getElementById("settingMaxTurns");
  const settingMaxBudgetUsd = document.getElementById("settingMaxBudgetUsd");
  const settingGuardrailExtra = document.getElementById("settingGuardrailExtra");
  const settingContactInfo = document.getElementById("settingContactInfo");
  const settingMcpCodegraph = document.getElementById("settingMcpCodegraph");
  const settingMcpKylin = document.getElementById("settingMcpKylin");
  const settingDisabledTools = document.getElementById("settingDisabledTools");
  const settingAllowCodeRead = document.getElementById("settingAllowCodeRead");
  const settingAllowedCodePaths = document.getElementById("settingAllowedCodePaths");
  const settingBlockedPathPatterns = document.getElementById("settingBlockedPathPatterns");
  const resetSettingsBtn = document.getElementById("resetSettingsBtn");
  const saveSettingsBtn = document.getElementById("saveSettingsBtn");

  // Modals
  const qaDetailModal = document.getElementById("qaDetailModal");
  const qaDetailMeta = document.getElementById("qaDetailMeta");
  const qaDetailBody = document.getElementById("qaDetailBody");
  const detailPublishWikiBtn = document.getElementById("detailPublishWikiBtn");

  const publishWikiModal = document.getElementById("publishWikiModal");
  const publishWikiForm = document.getElementById("publishWikiForm");
  const publishQaLogId = document.getElementById("publishQaLogId");
  const publishTitle = document.getElementById("publishTitle");
  const publishCategory = document.getElementById("publishCategory");
  const publishTags = document.getElementById("publishTags");
  const publishContent = document.getElementById("publishContent");
  const confirmPublishWikiBtn = document.getElementById("confirmPublishWikiBtn");

  const createUserModal = document.getElementById("createUserModal");
  const createUserForm = document.getElementById("createUserForm");
  const createUserName = document.getElementById("createUserName");
  const createUserLimit = document.getElementById("createUserLimit");
  const createUserMcpCodegraph = document.getElementById("createUserMcpCodegraph");
  const createUserMcpKylin = document.getElementById("createUserMcpKylin");
  const confirmCreateUserBtn = document.getElementById("confirmCreateUserBtn");

  // ================= State =================
  const TAB_META = {
    overview: {
      title: "数据总览",
      subtitle: "实时查看系统问答指标、MCP 与代码安全管控状态",
    },
    "qa-logs": {
      title: "问答审计与 Wiki 沉淀",
      subtitle: "检索历史问答、查看工具调用与推导过程，并将高质量答案一键沉淀到 Obsidian Wiki",
    },
    users: {
      title: "用户管理",
      subtitle: "管理用户角色、账号状态、个人每日限额与 MCP 访问权限",
    },
    settings: {
      title: "系统与内容管控",
      subtitle: "配置全员默认限额、MCP 工具启停与源码安全白名单/黑名单策略",
    },
  };

  let currentAdmin = null;
  let activeTab = "overview";
  let cachedSettings = null;
  let cachedUsers = [];
  let qaState = {
    items: [],
    total: 0,
    limit: 20,
    offset: 0,
  };
  let activeDetailItem = null;
  let detailShowRaw = false;

  // ================= Utilities =================
  function escapeHtml(str) {
    return String(str ?? "")
      .replace(/&/g, "&amp;")
      .replace(/</g, "&lt;")
      .replace(/>/g, "&gt;")
      .replace(/"/g, "&quot;");
  }

  function showToast(message, type = "info", duration = 3600) {
    const el = document.createElement("div");
    el.className = `toast toast-${type}`;
    el.textContent = message;
    toastContainerEl.appendChild(el);
    setTimeout(() => {
      el.style.opacity = "0";
      el.style.transition = "opacity 0.2s";
      setTimeout(() => el.remove(), 220);
    }, duration);
  }

  function formatDateTime(ts) {
    if (!ts) return "-";
    const d = new Date(ts);
    if (Number.isNaN(d.getTime())) return "-";
    const pad = (n) => String(n).padStart(2, "0");
    return `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())} ${pad(
      d.getHours()
    )}:${pad(d.getMinutes())}`;
  }

  function formatShortTime(ts) {
    if (!ts) return "-";
    const d = new Date(ts);
    if (Number.isNaN(d.getTime())) return "-";
    const pad = (n) => String(n).padStart(2, "0");
    return `${pad(d.getMonth() + 1)}-${pad(d.getDate())} ${pad(d.getHours())}:${pad(
      d.getMinutes()
    )}:${pad(d.getSeconds())}`;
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

  function parseListInput(raw, allowComma = false) {
    const splitter = allowComma ? /[\n,，]+/ : /\n+/;
    return Array.from(
      new Set(
        String(raw || "")
          .split(splitter)
          .map((s) => s.trim())
          .filter(Boolean)
      )
    );
  }

  function formatStatusBadge(status) {
    if (status === "error") {
      return `<span class="badge badge-danger">异常</span>`;
    }
    if (status === "stopped") {
      return `<span class="badge badge-warn">已暂停</span>`;
    }
    return `<span class="badge badge-ok">成功</span>`;
  }

  function formatWikiBadge(wikiPublished) {
    if (wikiPublished) {
      const tip = wikiPublished.relativePath || wikiPublished.category || "已入库";
      return `<span class="badge badge-brand" title="${escapeHtml(tip)}">已入库</span>`;
    }
    return `<span class="badge badge-muted">未入库</span>`;
  }

  async function apiFetch(url, options = {}) {
    const res = await fetch(url, { credentials: "same-origin", ...options });
    let data = null;
    try {
      data = await res.json();
    } catch {
      data = null;
    }
    if (!res.ok) {
      if (res.status === 401) {
        showAdminPasswordGate();
      }
      throw new Error(data?.error || `请求失败 (HTTP ${res.status})`);
    }
    return data;
  }

  function showAuthGate(title, desc, btnText) {
    adminShellEl.style.display = "none";
    authGateEl.style.display = "flex";
    authGateTitleEl.textContent = title;
    authGateDescEl.textContent = desc;
    authGateBackBtn.textContent = btnText || "返回问答系统";
    authGateActionsEl.style.display = "flex";
  }

  function openModal(modalEl) {
    modalEl.style.display = "flex";
  }

  function closeModal(modalEl) {
    modalEl.style.display = "none";
  }

  // ================= Navigation =================
  function switchTab(tabName) {
    if (!TAB_META[tabName]) return;
    activeTab = tabName;

    sidebarNavEl.querySelectorAll(".nav-item").forEach((btn) => {
      btn.classList.toggle("active", btn.dataset.tab === tabName);
    });

    document.querySelectorAll(".tab-panel").forEach((panel) => {
      panel.classList.toggle("active", panel.id === `tab-${tabName}`);
    });

    pageTitleEl.textContent = TAB_META[tabName].title;
    pageSubtitleEl.textContent = TAB_META[tabName].subtitle;
    adminShellEl.classList.remove("mobile-nav-open");

    loadActiveTab();
  }

  async function loadActiveTab() {
    if (activeTab === "overview") {
      await loadOverview();
    } else if (activeTab === "qa-logs") {
      await loadQaLogs();
    } else if (activeTab === "users") {
      await loadUsers();
    } else if (activeTab === "settings") {
      await loadSettings();
    }
  }

  // ================= Tab 1: Overview =================
  async function loadOverview() {
    try {
      const [overviewRes, settingsRes] = await Promise.all([
        apiFetch("/api/admin/overview"),
        apiFetch("/api/admin/settings").catch(() => null),
      ]);
      const stats = overviewRes.overview || overviewRes;
      if (settingsRes?.settings) {
        cachedSettings = settingsRes.settings;
      }

      kpiTodayQuestionsEl.textContent = stats.todayQuestions ?? 0;
      kpiTotalQuestionsEl.textContent = stats.totalQuestions ?? 0;
      kpiTotalUsersEl.textContent = stats.totalUsers ?? 0;
      kpiPublishedWikiEl.textContent = stats.publishedWikiCount ?? 0;

      renderGovernanceBadges(stats.activeMcpSummary, cachedSettings);
      renderRecentQa(stats.recentQa || []);
    } catch (err) {
      showToast(`加载总览失败：${err.message}`, "error");
    }
  }

  function renderGovernanceBadges(summary, settings) {
    const cgOn =
      summary?.codegraph !== undefined
        ? Boolean(summary.codegraph)
        : Boolean(settings?.mcpControls?.codegraph?.enabled ?? true);
    const kylinOn =
      summary?.kylin !== undefined
        ? Boolean(summary.kylin)
        : Boolean(settings?.mcpControls?.kylin?.enabled ?? true);
    const disabledCount =
      summary?.disabledToolsCount !== undefined
        ? summary.disabledToolsCount
        : (settings?.mcpControls?.disabledTools || []).length;
    const allowCode =
      summary?.allowCodeRead !== undefined
        ? Boolean(summary.allowCodeRead)
        : Boolean(settings?.codeControls?.allowCodeRead ?? true);
    const blockedCount = (settings?.codeControls?.blockedPathPatterns || []).length;
    const allowedPathsCount = (settings?.codeControls?.allowedCodePaths || []).length;

    const badges = [
      `<span class="badge ${cgOn ? "badge-ok" : "badge-danger"}"><span class="badge-dot"></span>CodeGraph MCP: ${
        cgOn ? "已开启" : "已关闭"
      }</span>`,
      `<span class="badge ${kylinOn ? "badge-ok" : "badge-danger"}"><span class="badge-dot"></span>Kylin MCP: ${
        kylinOn ? "已开启" : "已关闭"
      }</span>`,
      `<span class="badge ${disabledCount > 0 ? "badge-warn" : "badge-muted"}">禁用 MCP 工具: ${disabledCount} 项</span>`,
      `<span class="badge ${allowCode ? "badge-ok" : "badge-warn"}"><span class="badge-dot"></span>源码读取: ${
        allowCode ? `已允许（${allowedPathsCount} 个白名单目录）` : "已禁止"
      }</span>`,
      `<span class="badge badge-brand">敏感路径黑名单: ${blockedCount} 条规则</span>`,
    ];

    if (settings?.dailyLimit !== undefined) {
      badges.push(
        `<span class="badge badge-muted">全局每日限额: ${settings.dailyLimit} 次</span>`
      );
    }

    overviewGovernanceBadgesEl.innerHTML = badges.join("");
  }

  function renderRecentQa(items) {
    if (!items.length) {
      recentQaListEl.innerHTML = `<div class="empty-state">暂无问答审计记录</div>`;
      return;
    }

    recentQaListEl.innerHTML = "";
    for (const item of items) {
      const row = document.createElement("div");
      row.className = "recent-qa-item";
      const durationStr =
        item.durationSec != null ? `${item.durationSec}s` : "-";
      row.innerHTML = `
        <div class="recent-qa-main">
          <div class="recent-qa-q" title="${escapeHtml(item.question)}">${escapeHtml(
        item.question || "（无问题内容）"
      )}</div>
          <div class="recent-qa-meta">
            <span>${escapeHtml(item.userName || item.userId || "未知用户")}</span>
            <span>${formatShortTime(item.createdAt)}</span>
            <span>耗时 ${durationStr}</span>
            ${formatStatusBadge(item.status)}
            ${formatWikiBadge(item.wikiPublished)}
          </div>
        </div>
        <div class="recent-qa-actions">
          <button class="btn btn-secondary btn-sm" data-action="detail" type="button">查看详情</button>
          <button class="btn btn-primary btn-sm" data-action="publish" type="button">${
            item.wikiPublished ? "更新 Wiki" : "沉淀到 Wiki"
          }</button>
        </div>
      `;

      row
        .querySelector('[data-action="detail"]')
        .addEventListener("click", () => openQaDetailModal(item.id));
      row
        .querySelector('[data-action="publish"]')
        .addEventListener("click", () => openPublishWikiModal(item.id));
      recentQaListEl.appendChild(row);
    }
  }

  // ================= Tab 2: QA Logs & Wiki Publish =================
  function populateQaUserFilter(users) {
    const prevVal = qaUserFilter.value;
    qaUserFilter.innerHTML = `<option value="">全部用户</option>`;
    for (const u of users) {
      const opt = document.createElement("option");
      opt.value = u.userId;
      opt.textContent = `${u.name || u.userId} (${u.userId})`;
      qaUserFilter.appendChild(opt);
    }
    qaUserFilter.value = prevVal;
  }

  async function loadQaLogs(resetOffset = false) {
    if (resetOffset) qaState.offset = 0;

    if (!cachedUsers.length) {
      try {
        const uRes = await apiFetch("/api/admin/users");
        cachedUsers = uRes.users || [];
        populateQaUserFilter(cachedUsers);
      } catch {
        // ignore user filter preload errors
      }
    }

    const params = new URLSearchParams();
    const q = qaSearchInput.value.trim();
    const userId = qaUserFilter.value;
    const status = qaStatusFilter.value;
    const published = qaPublishedFilter.value;

    if (q) params.set("q", q);
    if (userId) params.set("userId", userId);
    if (status) params.set("status", status);
    if (published) params.set("published", published);
    params.set("limit", String(qaState.limit));
    params.set("offset", String(qaState.offset));

    qaLogsTbody.innerHTML = `<tr><td colspan="7" class="empty-cell">加载中...</td></tr>`;

    try {
      const data = await apiFetch(`/api/admin/qa-logs?${params.toString()}`);
      qaState.items = data.items || [];
      qaState.total = Number(data.total || 0);
      renderQaLogsTable();
    } catch (err) {
      qaLogsTbody.innerHTML = `<tr><td colspan="7" class="empty-cell">加载失败：${escapeHtml(
        err.message
      )}</td></tr>`;
    }
  }

  function renderQaLogsTable() {
    const items = qaState.items;
    const total = qaState.total;
    const currentPage = Math.floor(qaState.offset / qaState.limit) + 1;
    const totalPages = Math.max(1, Math.ceil(total / qaState.limit));

    qaPaginationInfo.textContent = `共 ${total} 条记录`;
    qaPageIndicator.textContent = `${currentPage} / ${totalPages}`;
    qaPrevPageBtn.disabled = qaState.offset <= 0;
    qaNextPageBtn.disabled = qaState.offset + qaState.limit >= total;

    if (!items.length) {
      qaLogsTbody.innerHTML = `<tr><td colspan="7" class="empty-cell">没有符合条件的问答记录</td></tr>`;
      return;
    }

    qaLogsTbody.innerHTML = "";
    for (const item of items) {
      const tr = document.createElement("tr");
      const tools = Array.isArray(item.toolsUsed) ? item.toolsUsed : [];
      const toolsHtml = tools.length
        ? `<div class="tool-chips">${tools
            .slice(0, 3)
            .map(
              (t) =>
                `<span class="tool-chip" title="${escapeHtml(t)}">${escapeHtml(
                  t.replace(/^mcp__/, "")
                )}</span>`
            )
            .join("")}${
            tools.length > 3
              ? `<span class="badge badge-muted">+${tools.length - 3}</span>`
              : ""
          }</div>`
        : `<span class="cell-sub">-</span>`;

      const durationText =
        item.durationSec != null ? `${item.durationSec}s` : "-";
      const costText =
        item.costUsd != null ? `$${Number(item.costUsd).toFixed(4)}` : "-";

      tr.innerHTML = `
        <td>
          <div class="cell-primary">${formatShortTime(item.createdAt)}</div>
          <div class="cell-sub">${formatStatusBadge(item.status)}</div>
        </td>
        <td>
          <div class="cell-primary">${escapeHtml(item.userName || item.userId || "-")}</div>
          <div class="cell-sub">${escapeHtml(item.userId || "")}</div>
        </td>
        <td>
          <div class="question-preview" title="${escapeHtml(item.question)}">${escapeHtml(
        item.question || "（空）"
      )}</div>
        </td>
        <td>${toolsHtml}</td>
        <td>
          <div class="cell-primary">${durationText}</div>
          <div class="cell-sub">${costText}</div>
        </td>
        <td>${formatWikiBadge(item.wikiPublished)}</td>
        <td>
          <div class="row-actions">
            <button class="btn btn-secondary btn-sm" data-action="detail" type="button">查看详情</button>
            <button class="btn btn-primary btn-sm" data-action="publish" type="button">${
              item.wikiPublished ? "重新入库" : "更新到 Wiki"
            }</button>
          </div>
        </td>
      `;

      tr.querySelector('[data-action="detail"]').addEventListener("click", () =>
        openQaDetailModal(item.id)
      );
      tr.querySelector('[data-action="publish"]').addEventListener("click", () =>
        openPublishWikiModal(item.id)
      );
      qaLogsTbody.appendChild(tr);
    }
  }

  async function fetchQaLogDetail(id) {
    const data = await apiFetch(`/api/admin/qa-logs/${encodeURIComponent(id)}`);
    return data.item || data;
  }

  async function openQaDetailModal(id) {
    qaDetailMeta.innerHTML = "加载中...";
    qaDetailBody.innerHTML = `<div class="empty-state">正在加载详情...</div>`;
    activeDetailItem = null;
    detailShowRaw = false;
    openModal(qaDetailModal);

    try {
      const item = await fetchQaLogDetail(id);
      activeDetailItem = item;
      renderQaDetailContent();
    } catch (err) {
      qaDetailBody.innerHTML = `<div class="empty-state">加载失败：${escapeHtml(
        err.message
      )}</div>`;
    }
  }

  function renderQaDetailContent() {
    const item = activeDetailItem;
    if (!item) return;

    const metaParts = [
      `用户：${escapeHtml(item.userName || item.userId || "-")}`,
      `时间：${formatDateTime(item.createdAt)}`,
      item.model ? `模型：${escapeHtml(item.model)}` : null,
      item.effort ? `思考：${escapeHtml(item.effort)}` : null,
      item.durationSec != null ? `耗时：${item.durationSec}s` : null,
      item.costUsd != null ? `费用：$${Number(item.costUsd).toFixed(4)}` : null,
    ].filter(Boolean);

    qaDetailMeta.innerHTML = `
      ${formatStatusBadge(item.status)}
      ${formatWikiBadge(item.wikiPublished)}
      <span>${metaParts.join(" · ")}</span>
    `;

    const reasoning = Array.isArray(item.reasoning) ? item.reasoning : [];
    const toolsUsed = Array.isArray(item.toolsUsed) ? item.toolsUsed : [];

    let reasoningHtml = "";
    if (reasoning.length || toolsUsed.length) {
      const stepsHtml = reasoning
        .map((r) => {
          if (r.type === "thinking" && r.text) {
            return `<div class="reasoning-text">${escapeHtml(r.text)}</div>`;
          }
          if (r.type === "tool") {
            return `<div class="tool-step"><span>调用工具</span><code>${escapeHtml(
              r.name
            )}</code><span>${escapeHtml(r.summary || "")}</span></div>`;
          }
          return "";
        })
        .join("");

      const toolsSummaryHtml = toolsUsed.length
        ? `<div class="tool-chips" style="margin-bottom:8px;">${toolsUsed
            .map((t) => `<span class="tool-chip">${escapeHtml(t)}</span>`)
            .join("")}</div>`
        : "";

      reasoningHtml = `
        <div class="detail-section">
          <details class="reasoning-box">
            <summary>推理过程与工具调用（${toolsUsed.length} 个工具，${reasoning.length} 条记录）</summary>
            <div class="reasoning-body">
              ${toolsSummaryHtml}
              ${stepsHtml || '<div class="cell-sub">无详细推导文本</div>'}
            </div>
          </details>
        </div>
      `;
    }

    const wikiInfoHtml = item.wikiPublished
      ? `<div class="detail-section">
          <div class="detail-section-label">Wiki 沉淀信息</div>
          <div class="badge badge-brand">已写入：${escapeHtml(
            item.wikiPublished.relativePath || item.wikiPublished.title || "已入库"
          )}（${formatDateTime(item.wikiPublished.publishedAt)}）</div>
        </div>`
      : "";

    const errorHtml = item.errorMessage
      ? `<div class="detail-section">
          <div class="detail-section-label">错误信息</div>
          <div class="badge badge-danger">${escapeHtml(item.errorMessage)}</div>
        </div>`
      : "";

    const answerContentHtml = detailShowRaw
      ? `<pre class="detail-raw-pre">${escapeHtml(item.answer || "（无回答内容）")}</pre>`
      : `<div class="md">${
          item.answer ? renderMarkdown(item.answer) : '<span class="cell-sub">（无回答内容）</span>'
        }</div>`;

    qaDetailBody.innerHTML = `
      <div class="detail-section">
        <div class="detail-section-label">用户提问</div>
        <div class="detail-question-box">${escapeHtml(item.question || "（空）")}</div>
      </div>
      ${wikiInfoHtml}
      ${errorHtml}
      ${reasoningHtml}
      <div class="detail-section" style="margin-bottom:0;">
        <div class="detail-section-label">
          <span>AI 回答</span>
          <div style="display:flex;gap:6px;">
            <button class="btn btn-secondary btn-sm" id="toggleRawAnswerBtn" type="button">${
              detailShowRaw ? "查看 Markdown 渲染" : "查看原文"
            }</button>
            <button class="btn btn-secondary btn-sm" id="copyDetailAnswerBtn" type="button">复制回答</button>
          </div>
        </div>
        <div class="detail-answer-box">${answerContentHtml}</div>
      </div>
    `;

    qaDetailBody
      .querySelector("#toggleRawAnswerBtn")
      .addEventListener("click", () => {
        detailShowRaw = !detailShowRaw;
        renderQaDetailContent();
      });

    qaDetailBody
      .querySelector("#copyDetailAnswerBtn")
      .addEventListener("click", async () => {
        try {
          await navigator.clipboard.writeText(item.answer || "");
          showToast("回答内容已复制到剪贴板", "success");
        } catch {
          showToast("复制失败，请手动复制", "error");
        }
      });

    detailPublishWikiBtn.textContent = item.wikiPublished
      ? "重新更新到 Wiki"
      : "更新到 Wiki";
  }

  async function openPublishWikiModal(id) {
    try {
      const item =
        activeDetailItem && activeDetailItem.id === id
          ? activeDetailItem
          : await fetchQaLogDetail(id);

      publishQaLogId.value = item.id;
      const defaultTitle = String(item.question || "")
        .replace(/\s+/g, " ")
        .trim()
        .slice(0, 60);
      publishTitle.value = item.wikiPublished?.title || defaultTitle;
      publishCategory.value = item.wikiPublished?.category || "traces";
      publishTags.value = Array.isArray(item.wikiPublished?.tags)
        ? item.wikiPublished.tags.join(", ")
        : "";
      publishContent.value = stripThinking(item.answer || "");

      closeModal(qaDetailModal);
      openModal(publishWikiModal);
    } catch (err) {
      showToast(`无法打开入库窗口：${err.message}`, "error");
    }
  }

  publishWikiForm.addEventListener("submit", async (e) => {
    e.preventDefault();
    const id = publishQaLogId.value;
    const title = publishTitle.value.trim();
    const category = publishCategory.value;
    const tags = parseListInput(publishTags.value, true);
    const content = publishContent.value.trim();

    if (!title || !content) {
      showToast("标题和正文内容不能为空", "error");
      return;
    }

    confirmPublishWikiBtn.disabled = true;
    confirmPublishWikiBtn.textContent = "正在写入 Wiki...";

    try {
      const data = await apiFetch(
        `/api/admin/qa-logs/${encodeURIComponent(id)}/publish-wiki`,
        {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({ title, category, tags, content }),
        }
      );
      const relPath =
        data.published?.relativePath || data.relativePath || `${category}/${title}.md`;
      showToast(`已成功写入 Wiki：${relPath}`, "success", 5000);
      closeModal(publishWikiModal);
      if (activeTab === "qa-logs") await loadQaLogs();
      if (activeTab === "overview") await loadOverview();
    } catch (err) {
      showToast(`写入 Wiki 失败：${err.message}`, "error");
    } finally {
      confirmPublishWikiBtn.disabled = false;
      confirmPublishWikiBtn.textContent = "确认写入 Wiki";
    }
  });

  // ================= Tab 3: Users =================
  async function loadUsers() {
    usersTbody.innerHTML = `<tr><td colspan="9" class="empty-cell">加载中...</td></tr>`;
    try {
      const data = await apiFetch("/api/admin/users");
      cachedUsers = data.users || [];
      populateQaUserFilter(cachedUsers);
      renderUsersTable();
    } catch (err) {
      usersTbody.innerHTML = `<tr><td colspan="9" class="empty-cell">加载失败：${escapeHtml(
        err.message
      )}</td></tr>`;
    }
  }

  function resolveUserMcpFlag(allowedMcps, key) {
    if (allowedMcps === null || allowedMcps === undefined) return true;
    if (Array.isArray(allowedMcps)) return allowedMcps.includes(key);
    if (typeof allowedMcps === "object") {
      return allowedMcps[key] !== false;
    }
    return true;
  }

  function renderUsersTable() {
    const keyword = userSearchInput.value.trim().toLowerCase();
    const list = keyword
      ? cachedUsers.filter((u) =>
          `${u.name || ""} ${u.userId || ""} ${u.inviteCode || ""}`
            .toLowerCase()
            .includes(keyword)
        )
      : cachedUsers;

    if (!list.length) {
      usersTbody.innerHTML = `<tr><td colspan="9" class="empty-cell">暂无用户，点击右上角「+ 创建用户」生成邀请码</td></tr>`;
      return;
    }

    usersTbody.innerHTML = "";
    for (const user of list) {
      const tr = document.createElement("tr");
      const isSelf = currentAdmin && currentAdmin.userId === user.userId;
      const isAdmin = user.role === "admin";
      const isEnabled = user.enabled !== false;
      const quota = user.quota || { used: 0, limit: 10 };
      const pct = Math.min(
        100,
        Math.round((quota.used / Math.max(1, quota.limit)) * 100)
      );
      const cgAllowed = resolveUserMcpFlag(user.allowedMcps, "codegraph");
      const kylinAllowed = resolveUserMcpFlag(user.allowedMcps, "kylin");

      const avatarHtml = user.avatar
        ? `<img src="${escapeHtml(user.avatar)}" alt="" />`
        : escapeHtml((user.name || user.userId || "U").slice(0, 1).toUpperCase());

      tr.innerHTML = `
        <td>
          <div class="user-cell">
            <div class="user-avatar">${avatarHtml}</div>
            <div class="user-meta">
              <div class="cell-primary">${escapeHtml(user.name || user.userId)} ${
        isSelf ? '<span class="badge badge-brand" style="margin-left:4px;">当前</span>' : ""
      }</div>
              <div class="cell-sub">${escapeHtml(user.userId)}</div>
            </div>
          </div>
        </td>
        <td>
          <div class="invite-code-cell">
            <span class="invite-code-badge">${escapeHtml(user.inviteCode || "-")}</span>
            <button class="btn btn-ghost btn-sm" data-action="copy-invite" type="button" style="padding:2px 6px;">复制</button>
            <button class="btn btn-ghost btn-sm" data-action="regen-invite" type="button" style="padding:2px 6px;">重置</button>
          </div>
        </td>
        <td>
          <div style="display:flex;align-items:center;gap:6px;flex-wrap:wrap;">
            <span class="badge ${isAdmin ? "badge-brand" : "badge-muted"}">${
        isAdmin ? "管理员" : "普通用户"
      }</span>
            <button class="btn btn-ghost btn-sm" data-action="toggle-role" type="button" ${
              isSelf ? "disabled title='不能取消自己的管理员角色'" : ""
            }>${isAdmin ? "降级" : "设为管理"}</button>
          </div>
        </td>
        <td>
          <div class="quota-mini">
            <div class="quota-mini-row">
              <span>${quota.used} / ${quota.limit}</span>
              <button class="btn btn-ghost btn-sm" data-action="reset-quota" type="button" style="padding:2px 6px;">重置</button>
            </div>
            <div class="quota-mini-bar">
              <div class="quota-mini-fill ${quota.used >= quota.limit ? "full" : ""}" style="width:${pct}%"></div>
            </div>
          </div>
        </td>
        <td>
          <div class="inline-limit-wrap">
            <input
              type="number"
              class="inline-number-input"
              min="0"
              max="10000"
              placeholder="全局默认"
              value="${user.customDailyLimit != null ? user.customDailyLimit : ""}"
              data-role="limit-input"
            />
            <button class="btn btn-secondary btn-sm" data-action="save-limit" type="button">保存</button>
          </div>
        </td>
        <td>
          <div class="mcp-perm-group">
            <label class="mcp-pill-toggle ${cgAllowed ? "checked" : ""}">
              <input type="checkbox" data-mcp="codegraph" ${cgAllowed ? "checked" : ""} />
              <span>CodeGraph</span>
            </label>
            <label class="mcp-pill-toggle ${kylinAllowed ? "checked" : ""}">
              <input type="checkbox" data-mcp="kylin" ${kylinAllowed ? "checked" : ""} />
              <span>Kylin</span>
            </label>
          </div>
        </td>
        <td><span class="cell-primary">${user.totalQuestions ?? 0}</span></td>
        <td><span class="cell-sub">${formatDateTime(user.lastLoginAt)}</span></td>
        <td>
          <div class="status-cell-wrap">
            <span class="badge ${isEnabled ? "badge-ok" : "badge-danger"}">${
        isEnabled ? "正常" : "已禁用"
      }</span>
            <label class="switch switch-sm" title="${isEnabled ? "点击禁用账号" : "点击启用账号"}">
              <input type="checkbox" data-action="toggle-enabled" ${isEnabled ? "checked" : ""} ${
        isSelf ? "disabled" : ""
      } />
              <span class="slider"></span>
            </label>
            <button class="btn-danger-ghost" data-action="delete-user" type="button" ${
              isSelf ? "disabled" : ""
            }>删除</button>
          </div>
        </td>
      `;

      // Copy Invite Code
      tr.querySelector('[data-action="copy-invite"]').addEventListener(
        "click",
        async () => {
          if (!user.inviteCode) return;
          try {
            await navigator.clipboard.writeText(user.inviteCode);
            showToast(`已复制邀请码：${user.inviteCode}`, "success");
          } catch {
            showToast(`邀请码：${user.inviteCode}`, "info");
          }
        }
      );

      // Regenerate Invite Code
      tr.querySelector('[data-action="regen-invite"]').addEventListener(
        "click",
        async () => {
          if (
            !window.confirm(
              `确定重置「${user.name || user.userId}」的邀请码吗？重置后原邀请码立即失效。`
            )
          ) {
            return;
          }
          try {
            const data = await apiFetch(
              `/api/admin/users/${encodeURIComponent(user.userId)}/regenerate-invite`,
              { method: "POST" }
            );
            const nextCode = data.user?.inviteCode || "";
            showToast(`新邀请码已生成：${nextCode}`, "success");
            await loadUsers();
          } catch (err) {
            showToast(`重置邀请码失败：${err.message}`, "error");
          }
        }
      );

      // Delete User
      tr.querySelector('[data-action="delete-user"]').addEventListener(
        "click",
        async () => {
          if (
            !window.confirm(
              `确定删除用户「${user.name || user.userId}」吗？删除后该用户的邀请码立即作废。`
            )
          ) {
            return;
          }
          try {
            await apiFetch(`/api/admin/users/${encodeURIComponent(user.userId)}`, {
              method: "DELETE",
            });
            showToast(`已删除用户：${user.name || user.userId}`, "success");
            await loadUsers();
          } catch (err) {
            showToast(`删除失败：${err.message}`, "error");
          }
        }
      );

      // Toggle Role
      tr.querySelector('[data-action="toggle-role"]').addEventListener(
        "click",
        async () => {
          const nextRole = isAdmin ? "user" : "admin";
          const confirmMsg = isAdmin
            ? `确定将「${user.name || user.userId}」降级为普通用户吗？`
            : `确定将「${user.name || user.userId}」设为管理员吗？`;
          if (!window.confirm(confirmMsg)) return;
          await patchUser(user.userId, { role: nextRole }, "角色已更新");
        }
      );

      // Reset Quota
      tr.querySelector('[data-action="reset-quota"]').addEventListener(
        "click",
        async () => {
          try {
            await apiFetch(
              `/api/admin/users/${encodeURIComponent(user.userId)}/reset-quota`,
              { method: "POST" }
            );
            showToast(`已重置 ${user.name || user.userId} 的今日配额`, "success");
            await loadUsers();
          } catch (err) {
            showToast(`重置配额失败：${err.message}`, "error");
          }
        }
      );

      // Save Custom Daily Limit
      const limitInput = tr.querySelector('[data-role="limit-input"]');
      const saveLimitHandler = async () => {
        const raw = limitInput.value.trim();
        const customDailyLimit = raw === "" ? null : Math.max(0, Math.floor(Number(raw)));
        if (raw !== "" && !Number.isFinite(customDailyLimit)) {
          showToast("请输入有效的非负整数", "error");
          return;
        }
        await patchUser(
          user.userId,
          { customDailyLimit },
          customDailyLimit === null
            ? "已恢复使用全局每日限额"
            : `个人每日限额已设为 ${customDailyLimit}`
        );
      };
      tr.querySelector('[data-action="save-limit"]').addEventListener(
        "click",
        saveLimitHandler
      );
      limitInput.addEventListener("keydown", (e) => {
        if (e.key === "Enter") {
          e.preventDefault();
          saveLimitHandler();
        }
      });

      // Per-user MCP permissions
      const cgCheckbox = tr.querySelector('input[data-mcp="codegraph"]');
      const kylinCheckbox = tr.querySelector('input[data-mcp="kylin"]');
      const syncMcpHandler = async () => {
        await patchUser(
          user.userId,
          {
            allowedMcps: {
              codegraph: cgCheckbox.checked,
              kylin: kylinCheckbox.checked,
            },
          },
          "用户 MCP 权限已更新"
        );
      };
      cgCheckbox.addEventListener("change", syncMcpHandler);
      kylinCheckbox.addEventListener("change", syncMcpHandler);

      // Toggle Enabled
      const enabledCheckbox = tr.querySelector('[data-action="toggle-enabled"]');
      enabledCheckbox.addEventListener("change", async () => {
        await patchUser(
          user.userId,
          { enabled: enabledCheckbox.checked },
          enabledCheckbox.checked ? "用户已启用" : "用户已禁用"
        );
      });

      usersTbody.appendChild(tr);
    }
  }

  async function patchUser(userId, patch, successMsg) {
    try {
      await apiFetch(`/api/admin/users/${encodeURIComponent(userId)}`, {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(patch),
      });
      showToast(successMsg, "success");
      await loadUsers();
    } catch (err) {
      showToast(`更新失败：${err.message}`, "error");
      await loadUsers();
    }
  }

  // ================= Tab 4: Settings & Governance =================
  async function loadSettings() {
    try {
      const data = await apiFetch("/api/admin/settings");
      cachedSettings = data.settings || data;
      populateSettingsForm(cachedSettings);
    } catch (err) {
      showToast(`加载系统配置失败：${err.message}`, "error");
    }
  }

  function populateSettingsForm(s) {
    if (!s) return;
    settingKbDir.value = s.paths?.kbDir || "";
    settingClaudeExe.value = s.paths?.claudeExe || "";
    settingCodegraphJs.value = s.paths?.codegraphJs || "";
    settingKylinMcpJs.value = s.paths?.kylinMcpJs || "";
    settingDailyLimit.value = s.dailyLimit ?? 10;
    settingDefaultEffort.value = s.defaultEffort || "low";
    settingMaxTurns.value = s.maxTurns ?? 25;
    settingMaxBudgetUsd.value =
      s.maxBudgetUsd != null && s.maxBudgetUsd !== "" ? s.maxBudgetUsd : "";
    settingGuardrailExtra.value = s.guardrailExtra || "";
    settingContactInfo.value = s.contactInfo || "";

    settingMcpCodegraph.checked = Boolean(s.mcpControls?.codegraph?.enabled ?? true);
    settingMcpKylin.checked = Boolean(s.mcpControls?.kylin?.enabled ?? true);
    settingDisabledTools.value = (s.mcpControls?.disabledTools || []).join("\n");

    settingAllowCodeRead.checked = Boolean(s.codeControls?.allowCodeRead ?? true);
    settingAllowedCodePaths.value = (s.codeControls?.allowedCodePaths || []).join("\n");
    settingBlockedPathPatterns.value = (
      s.codeControls?.blockedPathPatterns || []
    ).join("\n");
  }

  settingsForm.addEventListener("submit", async (e) => {
    e.preventDefault();

    const dailyLimit = Math.max(0, Math.floor(Number(settingDailyLimit.value)));
    const maxTurns = Math.max(1, Math.floor(Number(settingMaxTurns.value)));
    const rawBudget = settingMaxBudgetUsd.value.trim();
    const maxBudgetUsd = rawBudget === "" ? null : Number(rawBudget);

    if (!Number.isFinite(dailyLimit) || !Number.isFinite(maxTurns)) {
      showToast("请填写有效的限额与最大轮次", "error");
      return;
    }
    if (maxBudgetUsd !== null && (!Number.isFinite(maxBudgetUsd) || maxBudgetUsd < 0)) {
      showToast("预算上限必须为正数或留空", "error");
      return;
    }

    const payload = {
      paths: {
        kbDir: settingKbDir.value.trim(),
        claudeExe: settingClaudeExe.value.trim(),
        codegraphJs: settingCodegraphJs.value.trim(),
        kylinMcpJs: settingKylinMcpJs.value.trim(),
      },
      dailyLimit,
      defaultEffort: settingDefaultEffort.value,
      maxTurns,
      maxBudgetUsd,
      guardrailExtra: settingGuardrailExtra.value,
      contactInfo: settingContactInfo.value,
      mcpControls: {
        codegraph: { enabled: settingMcpCodegraph.checked },
        kylin: { enabled: settingMcpKylin.checked },
        disabledTools: parseListInput(settingDisabledTools.value, true),
      },
      codeControls: {
        allowCodeRead: settingAllowCodeRead.checked,
        allowedCodePaths: parseListInput(settingAllowedCodePaths.value, false),
        blockedPathPatterns: parseListInput(settingBlockedPathPatterns.value, true),
      },
    };

    saveSettingsBtn.disabled = true;
    saveSettingsBtn.textContent = "保存中...";

    try {
      const data = await apiFetch("/api/admin/settings", {
        method: "PUT",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(payload),
      });
      cachedSettings = data.settings || payload;
      populateSettingsForm(cachedSettings);
      showToast("系统与安全管控配置已保存并即时生效", "success");
    } catch (err) {
      showToast(`保存配置失败：${err.message}`, "error");
    } finally {
      saveSettingsBtn.disabled = false;
      saveSettingsBtn.textContent = "保存配置";
    }
  });

  resetSettingsBtn.addEventListener("click", () => {
    if (cachedSettings) {
      populateSettingsForm(cachedSettings);
      showToast("已恢复为上次保存的配置", "info");
    }
  });

  // ================= Global Event Bindings =================
  sidebarNavEl.addEventListener("click", (e) => {
    const btn = e.target.closest(".nav-item[data-tab]");
    if (!btn) return;
    switchTab(btn.dataset.tab);
  });

  openMobileNavBtn.addEventListener("click", () => {
    adminShellEl.classList.add("mobile-nav-open");
  });
  closeMobileNavBtn.addEventListener("click", () => {
    adminShellEl.classList.remove("mobile-nav-open");
  });
  sidebarBackdropEl.addEventListener("click", () => {
    adminShellEl.classList.remove("mobile-nav-open");
  });

  refreshCurrentTabBtn.addEventListener("click", () => loadActiveTab());
  jumpToSettingsBtn.addEventListener("click", () => switchTab("settings"));
  jumpToQaLogsBtn.addEventListener("click", () => switchTab("qa-logs"));

  qaSearchBtn.addEventListener("click", () => loadQaLogs(true));
  qaSearchInput.addEventListener("keydown", (e) => {
    if (e.key === "Enter") {
      e.preventDefault();
      loadQaLogs(true);
    }
  });
  qaUserFilter.addEventListener("change", () => loadQaLogs(true));
  qaStatusFilter.addEventListener("change", () => loadQaLogs(true));
  qaPublishedFilter.addEventListener("change", () => loadQaLogs(true));

  qaPrevPageBtn.addEventListener("click", () => {
    qaState.offset = Math.max(0, qaState.offset - qaState.limit);
    loadQaLogs(false);
  });
  qaNextPageBtn.addEventListener("click", () => {
    qaState.offset += qaState.limit;
    loadQaLogs(false);
  });

  userSearchInput.addEventListener("input", renderUsersTable);

  openCreateUserBtn.addEventListener("click", () => {
    createUserForm.reset();
    createUserMcpCodegraph.checked = true;
    createUserMcpKylin.checked = true;
    openModal(createUserModal);
    setTimeout(() => createUserName.focus(), 50);
  });

  createUserForm.addEventListener("submit", async (e) => {
    e.preventDefault();
    const name = createUserName.value.trim();
    if (!name) return;

    const rawLimit = createUserLimit.value.trim();
    const customDailyLimit =
      rawLimit === "" ? null : Math.max(0, Math.floor(Number(rawLimit)));

    confirmCreateUserBtn.disabled = true;
    confirmCreateUserBtn.textContent = "创建中...";
    try {
      const data = await apiFetch("/api/admin/users", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          name,
          customDailyLimit,
          allowedMcps: {
            codegraph: createUserMcpCodegraph.checked,
            kylin: createUserMcpKylin.checked,
          },
        }),
      });
      const code = data.user?.inviteCode || "";
      closeModal(createUserModal);
      if (code) {
        try {
          await navigator.clipboard.writeText(code);
          showToast(`已创建「${name}」，邀请码 ${code}（已复制）`, "success", 5000);
        } catch {
          showToast(`已创建「${name}」，邀请码：${code}`, "success", 5000);
        }
      } else {
        showToast(`已创建用户：${name}`, "success");
      }
      await loadUsers();
    } catch (err) {
      showToast(`创建用户失败：${err.message}`, "error");
    } finally {
      confirmCreateUserBtn.disabled = false;
      confirmCreateUserBtn.textContent = "确认创建";
    }
  });

  detailPublishWikiBtn.addEventListener("click", () => {
    if (activeDetailItem) {
      openPublishWikiModal(activeDetailItem.id);
    }
  });

  // Modal close handlers
  document.querySelectorAll("[data-close-modal]").forEach((btn) => {
    btn.addEventListener("click", () => {
      const targetId = btn.getAttribute("data-close-modal");
      const modal = document.getElementById(targetId);
      if (modal) closeModal(modal);
    });
  });

  [qaDetailModal, publishWikiModal, createUserModal].forEach((modal) => {
    modal.addEventListener("click", (e) => {
      if (e.target === modal) closeModal(modal);
    });
  });

  document.addEventListener("keydown", (e) => {
    if (e.key === "Escape") {
      closeModal(qaDetailModal);
      closeModal(publishWikiModal);
      closeModal(createUserModal);
    }
  });

  adminLogoutBtn.addEventListener("click", async () => {
    await fetch("/api/admin/auth/logout", { method: "POST" }).catch(() => {});
    showAdminPasswordGate();
  });

  function showAdminPasswordGate() {
    authGateTitleEl.textContent = "管理后台登录";
    authGateDescEl.textContent = "请输入后台管理密码以进入控制台";
    authGateActionsEl.style.display = "none";
    adminPassForm.style.display = "block";
    adminPassError.style.display = "none";
    adminPassInput.value = "";
    adminShellEl.style.display = "none";
    authGateEl.style.display = "flex";
    setTimeout(() => adminPassInput.focus(), 50);
  }

  function enterAdminConsole() {
    currentAdmin = { userId: "admin", name: "管理员" };
    adminNameEl.textContent = "管理员";
    adminUserIdEl.textContent = "独立密码登录";
    adminAvatarEl.textContent = "A";

    adminPassForm.style.display = "none";
    authGateEl.style.display = "none";
    adminShellEl.style.display = "flex";
    return loadOverview();
  }

  adminPassForm.addEventListener("submit", async (e) => {
    e.preventDefault();
    adminPassError.style.display = "none";
    const password = adminPassInput.value;
    try {
      const res = await fetch("/api/admin/auth/verify", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ password }),
      });
      const data = await res.json();
      if (!res.ok) {
        adminPassError.textContent = data.error || "密码错误";
        adminPassError.style.display = "block";
        adminPassInput.select();
        return;
      }
      await enterAdminConsole();
    } catch (err) {
      adminPassError.textContent = `登录失败：${err.message}`;
      adminPassError.style.display = "block";
    }
  });

  // ================= Init =================
  async function init() {
    authGateEl.style.display = "flex";
    try {
      const res = await fetch("/api/admin/auth/status");
      const status = await res.json();
      if (!status?.authenticated) {
        showAdminPasswordGate();
        return;
      }
      await enterAdminConsole();
    } catch (err) {
      adminPassForm.style.display = "none";
      showAuthGate(
        "无法连接服务",
        `连接失败：${err.message}`,
        "返回问答系统"
      );
    }
  }

  init();
})();
