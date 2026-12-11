(() => {
  const containerEl = document.getElementById("shareContainer");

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

  function formatTime(ts) {
    if (!ts) return "-";
    const d = new Date(ts);
    const pad = (n) => String(n).padStart(2, "0");
    return `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(
      d.getDate()
    )} ${pad(d.getHours())}:${pad(d.getMinutes())}`;
  }

  function buildReasoningHtml(reasoning) {
    if (!Array.isArray(reasoning) || !reasoning.length) return "";
    const toolCount = reasoning.filter((r) => r.type === "tool").length;
    const thinkCount = reasoning.filter((r) => r.type === "thinking").length;
    const parts = [];
    if (toolCount > 0) parts.push(`调用 ${toolCount} 次工具`);
    if (thinkCount > 0) parts.push(`${thinkCount} 段推导`);
    const summaryText = `推理与排查过程${
      parts.length ? " · " + parts.join("，") : ""
    }（点击展开）`;

    const itemsHtml = reasoning
      .map((item) => {
        if (item.type === "thinking" && item.text) {
          return `<div class="reasoning-text">${escapeHtml(item.text)}</div>`;
        }
        if (item.type === "tool") {
          return `<div class="tool-step"><span>🔍 调用工具</span><code>${escapeHtml(
            item.name
          )}</code><span class="tool-summary">${escapeHtml(
            item.summary || ""
          )}</span></div>`;
        }
        return "";
      })
      .join("");

    return `
      <details class="reasoning-box" open>
        <summary>${escapeHtml(summaryText)}</summary>
        <div class="reasoning-body">${itemsHtml}</div>
      </details>
    `;
  }

  function renderShareError(message) {
    containerEl.innerHTML = `
      <div class="share-card share-error-state">
        <h2>无法加载该分享内容</h2>
        <p>${escapeHtml(message || "分享链接不存在或已失效")}</p>
        <a href="/" class="primary-pill-btn" style="margin-top:12px;">前往问答首页</a>
      </div>
    `;
  }

  function renderTrialBanner({ isGuest, user, quota }) {
    const banner = document.createElement("div");

    if (!isGuest) {
      banner.className = "share-trial-banner";
      banner.innerHTML = `
        <div>
          <div class="share-trial-title">当前已登录正式账号：${escapeHtml(
            user?.name || user?.userId
          )}</div>
          <div class="share-trial-desc">今日剩余问答额度：${
            quota?.remaining ?? 0
          } / ${quota?.limit ?? 10} 次</div>
        </div>
        <div class="share-trial-actions">
          <a href="/" class="primary-pill-btn">进入系统继续提问 →</a>
        </div>
      `;
      return banner;
    }

    if (quota && quota.remaining > 0) {
      banner.className = "share-trial-banner";
      banner.innerHTML = `
        <div>
          <div class="share-trial-title">已为您自动分配体验账号（${escapeHtml(
            user?.userId || "guest"
          )}）</div>
          <div class="share-trial-desc">
            您拥有 <strong>1 次免费问答体验</strong> 机会，可直接前往首页向营销知识库 AI 提问；体验结束后也可联系管理员获取专属邀请码继续使用。
          </div>
        </div>
        <div class="share-trial-actions">
          <a href="/" class="primary-pill-btn">立即体验 1 次提问 →</a>
          <button type="button" class="secondary-pill-btn" id="toggleInviteBoxBtn">我有邀请码</button>
        </div>
        <form class="inline-invite-form" id="shareInviteForm" style="display:none;">
          <input type="text" id="shareInviteInput" placeholder="输入管理员分配的邀请码（如 MKB-XXXX-XXXX）" required />
          <button type="submit" class="primary-pill-btn">验证并升级</button>
          <span id="shareInviteErr" style="color:#b91c1c;font-size:12.5px;width:100%;display:none;"></span>
        </form>
      `;

      const toggleBtn = banner.querySelector("#toggleInviteBoxBtn");
      const form = banner.querySelector("#shareInviteForm");
      toggleBtn.addEventListener("click", () => {
        form.style.display = form.style.display === "none" ? "flex" : "none";
        if (form.style.display === "flex") {
          banner.querySelector("#shareInviteInput").focus();
        }
      });
      bindInviteForm(banner);
      return banner;
    }

    banner.className = "share-trial-banner exhausted";
    banner.innerHTML = `
      <div style="width:100%;">
        <div class="share-trial-title">体验次数已用完（1 / 1 次）</div>
        <div class="share-trial-desc">
          您的体验次数已用完，<strong>请企业微信联系管理员：吴小威</strong>，管理员为您添加用户并分配专属邀请码后，在下方输入邀请码即可继续问答。
        </div>
        <form class="inline-invite-form" id="shareInviteForm">
          <input type="text" id="shareInviteInput" placeholder="请输入专属邀请码（例如：MKB-XXXX-XXXX）" required />
          <button type="submit" class="primary-pill-btn">验证并继续问答</button>
          <span id="shareInviteErr" style="color:#b91c1c;font-size:12.5px;width:100%;display:none;"></span>
        </form>
      </div>
    `;
    bindInviteForm(banner);
    return banner;
  }

  function bindInviteForm(rootEl) {
    const form = rootEl.querySelector("#shareInviteForm");
    const input = rootEl.querySelector("#shareInviteInput");
    const errEl = rootEl.querySelector("#shareInviteErr");
    if (!form) return;

    form.addEventListener("submit", async (e) => {
      e.preventDefault();
      errEl.style.display = "none";
      const inviteCode = input.value.trim();
      if (!inviteCode) return;
      try {
        const res = await fetch("/api/auth/login", {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({ inviteCode }),
        });
        const data = await res.json();
        if (!res.ok) throw new Error(data.error || "邀请码无效");
        window.location.href = "/";
      } catch (err) {
        errEl.textContent = err.message;
        errEl.style.display = "block";
      }
    });
  }

  async function init() {
    const parts = window.location.pathname.split("/").filter(Boolean);
    const shareId = parts[parts.length - 1];
    if (!shareId) {
      renderShareError("缺少分享 ID");
      return;
    }

    try {
      const res = await fetch(`/api/shares/${encodeURIComponent(shareId)}`);
      const data = await res.json();
      if (!res.ok || !data.share) {
        renderShareError(data?.error || "分享链接不存在或已失效");
        return;
      }

      const { share, isGuest, user, quota } = data;
      const metaParts = [];
      if (share.meta?.durationSec != null) {
        metaParts.push(`耗时 ${share.meta.durationSec}s`);
      }
      metaParts.push(`浏览 ${share.viewCount || 1} 次`);

      const card = document.createElement("div");
      card.className = "share-card";
      card.innerHTML = `
        <div class="share-meta-bar">
          <span>分享自：<strong>${escapeHtml(share.creatorName || "内部成员")}</strong> · ${formatTime(
        share.createdAt
      )}</span>
          <span>${metaParts.join(" · ")}</span>
        </div>
        ${
          share.question
            ? `<div class="share-question-box">
                 <div class="share-question-label">提问问题</div>
                 <div class="share-question-text">${escapeHtml(share.question)}</div>
               </div>`
            : ""
        }
        ${buildReasoningHtml(share.reasoning)}
        <div class="md">${renderMarkdown(share.answer)}</div>
        <div class="ai-footer" style="margin-top:16px;padding-top:12px;border-top:1px solid var(--border);">
          <button type="button" class="copy-btn" id="copyShareAnswerBtn">复制完整结论</button>
        </div>
      `;

      const copyBtn = card.querySelector("#copyShareAnswerBtn");
      copyBtn.addEventListener("click", async () => {
        try {
          await navigator.clipboard.writeText(share.answer || "");
          copyBtn.textContent = "已复制 ✓";
          setTimeout(() => (copyBtn.textContent = "复制完整结论"), 1600);
        } catch {
          copyBtn.textContent = "复制失败";
        }
      });

      containerEl.innerHTML = "";
      containerEl.appendChild(renderTrialBanner({ isGuest, user, quota }));
      containerEl.appendChild(card);
    } catch (err) {
      renderShareError(err.message);
    }
  }

  init();
})();
