import fs from "fs";
import path from "path";
import { getAdminSettings } from "./adminStore.js";

const DEFAULT_KB_DIR =
  "D:\\HuaweiMoveData\\Users\\pc\\Documents\\Obsidian Vault\\marketing-knowledge";

const ALLOWED_CATEGORIES = new Set([
  "traces",
  "concepts",
  "synthesis",
  "entities",
]);

const CATEGORY_INDEX_HEADERS = {
  entities: "## Entities（系统实体）",
  concepts: "## Concepts（概念）",
  traces: "## Traces（问题追踪）",
  synthesis: "## Synthesis（技术方案）",
};

async function getKbDir() {
  const settings = await getAdminSettings();
  return settings?.paths?.kbDir || process.env.KB_DIR || DEFAULT_KB_DIR;
}

function formatDate(ts = Date.now()) {
  const d = new Date(ts);
  const y = d.getFullYear();
  const m = String(d.getMonth() + 1).padStart(2, "0");
  const day = String(d.getDate()).padStart(2, "0");
  return `${y}-${m}-${day}`;
}

function formatDateTime(ts = Date.now()) {
  const d = new Date(ts);
  const hh = String(d.getHours()).padStart(2, "0");
  const mm = String(d.getMinutes()).padStart(2, "0");
  const ss = String(d.getSeconds()).padStart(2, "0");
  return `${formatDate(ts)} ${hh}:${mm}:${ss}`;
}

function slugifyTitle(title) {
  const cleaned = String(title || "")
    .trim()
    .replace(/[\\/:*?"<>|]/g, " ")
    .replace(/\.\.+/g, " ")
    .replace(/[^\u4e00-\u9fffa-zA-Z0-9\s_-]/g, "")
    .replace(/\s+/g, "-")
    .replace(/-+/g, "-")
    .replace(/^[-_.]+|[-_.]+$/g, "")
    .slice(0, 80);

  if (cleaned) return cleaned;
  return `qa-${formatDate()}-${Date.now().toString(36)}`;
}

function yamlEscape(val) {
  const str = String(val ?? "").replace(/\r?\n/g, " ").trim();
  if (/[:#[\]{},&*!?|>'"%@`]/.test(str) || str.startsWith("-") || str === "") {
    return JSON.stringify(str);
  }
  return str;
}

function buildSummaryLine(content, title) {
  const plain = String(content || "")
    .replace(/^#+\s+.*$/gm, "")
    .replace(/```[\s\S]*?```/g, "")
    .replace(/[*_`[\]()]/g, "")
    .replace(/\s+/g, " ")
    .trim();
  const text = plain || String(title || "").trim();
  return text.length > 60 ? `${text.slice(0, 60)}…` : text;
}

function updateIndexMd(kbDir, { category, slug, title, summary }) {
  const indexPath = path.join(kbDir, "index.md");
  const bullet = `- [[wiki/${category}/${slug}|${title}]] — ${summary}`;

  if (!fs.existsSync(indexPath)) {
    const header = CATEGORY_INDEX_HEADERS[category] || `## ${category}`;
    fs.writeFileSync(
      indexPath,
      `# Marketing Knowledge Wiki — Index\n\n${header}\n${bullet}\n`,
      "utf-8"
    );
    return;
  }

  const raw = fs.readFileSync(indexPath, "utf-8");
  const eol = raw.includes("\r\n") ? "\r\n" : "\n";
  const lines = raw.split(/\r?\n/);

  const targetHeader = CATEGORY_INDEX_HEADERS[category];
  let headerIdx = -1;
  if (targetHeader) {
    headerIdx = lines.findIndex((line) => line.trim() === targetHeader);
  }

  if (headerIdx === -1) {
    // Fallback: append at end
    const trimmed = raw.trimEnd();
    fs.writeFileSync(indexPath, `${trimmed}${eol}${bullet}${eol}`, "utf-8");
    return;
  }

  // Find the next top-level "## " section after headerIdx
  let nextSectionIdx = lines.length;
  for (let i = headerIdx + 1; i < lines.length; i++) {
    if (lines[i].startsWith("## ")) {
      nextSectionIdx = i;
      break;
    }
  }

  // Insert right after the last non-empty line in this section
  let insertAt = nextSectionIdx;
  while (insertAt > headerIdx + 1 && lines[insertAt - 1].trim() === "") {
    insertAt--;
  }

  lines.splice(insertAt, 0, bullet);
  fs.writeFileSync(indexPath, lines.join(eol), "utf-8");
}

function appendLogMd(kbDir, { category, relativePath, title, summary, author, qaLogId, publishedAt }) {
  const logPath = path.join(kbDir, "log.md");
  const dateTime = formatDateTime(publishedAt);
  const metaParts = [];
  if (author) metaParts.push(`发布人: ${author}`);
  if (qaLogId) metaParts.push(`QA记录: ${qaLogId}`);
  const metaSuffix = metaParts.length ? `（${metaParts.join("，")}）` : "";

  const entry = [
    "---",
    `## [${dateTime}] publish | ${title}`,
    "",
    `${summary}${metaSuffix}`,
    "",
    `**新增**: ${relativePath}`,
    `**更新**: index.md — ${category} 节新增链接`,
    "",
  ].join("\n");

  if (!fs.existsSync(logPath)) {
    fs.writeFileSync(logPath, entry, "utf-8");
    return;
  }

  const existing = fs.readFileSync(logPath, "utf-8");
  // Prepend to match existing reverse-chronological log.md format
  fs.writeFileSync(logPath, `${entry}\n${existing}`, "utf-8");
}

export async function publishQaToWiki({
  title,
  category = "traces",
  tags = [],
  content,
  qaLogId = null,
  author = "",
} = {}) {
  const cleanCategory = String(category || "").trim();
  if (!ALLOWED_CATEGORIES.has(cleanCategory)) {
    throw new Error(
      `不支持的知识库分类 "${cleanCategory}"，仅支持：traces / concepts / synthesis / entities`
    );
  }

  const cleanTitle = String(title || "").trim();
  if (!cleanTitle) {
    throw new Error("标题不能为空");
  }

  const cleanContent = String(content || "").trim();
  if (!cleanContent) {
    throw new Error("正文内容不能为空");
  }

  const kbDir = await getKbDir();
  const categoryDir = path.resolve(kbDir, "wiki", cleanCategory);
  fs.mkdirSync(categoryDir, { recursive: true });

  const baseSlug = slugifyTitle(cleanTitle);
  let slug = baseSlug;
  let filePath = path.resolve(categoryDir, `${slug}.md`);

  // Prevent path traversal
  const normalizedCategoryDir = categoryDir.toLowerCase();
  if (!filePath.toLowerCase().startsWith(normalizedCategoryDir + path.sep)) {
    throw new Error("非法的文件路径");
  }

  // Avoid overwriting existing files
  let suffix = 2;
  while (fs.existsSync(filePath)) {
    slug = `${baseSlug}-${suffix}`;
    filePath = path.resolve(categoryDir, `${slug}.md`);
    suffix += 1;
  }

  const publishedAt = Date.now();
  const today = formatDate(publishedAt);

  const normalizedTags = Array.isArray(tags)
    ? tags.map((t) => String(t ?? "").trim()).filter(Boolean)
    : String(tags || "")
        .split(/[,，]/)
        .map((t) => t.trim())
        .filter(Boolean);

  const frontmatterLines = [
    "---",
    `title: ${yamlEscape(cleanTitle)}`,
    `tags: [${normalizedTags.map(yamlEscape).join(", ")}]`,
    `created: ${today}`,
    `updated: ${today}`,
    `sources: ["admin-qa-publish"]`,
  ];
  if (author) {
    frontmatterLines.push(`author: ${yamlEscape(author)}`);
  }
  if (qaLogId) {
    frontmatterLines.push(`qa_log_id: ${yamlEscape(qaLogId)}`);
  }
  frontmatterLines.push("---");

  const markdown = `${frontmatterLines.join("\n")}\n\n# ${cleanTitle}\n\n${cleanContent}\n`;
  fs.writeFileSync(filePath, markdown, "utf-8");

  const relativePath = `wiki/${cleanCategory}/${slug}.md`;
  const summary = buildSummaryLine(cleanContent, cleanTitle);

  updateIndexMd(kbDir, {
    category: cleanCategory,
    slug,
    title: cleanTitle,
    summary,
  });

  appendLogMd(kbDir, {
    category: cleanCategory,
    relativePath,
    title: cleanTitle,
    summary,
    author,
    qaLogId,
    publishedAt,
  });

  return {
    filePath,
    relativePath,
    title: cleanTitle,
    category: cleanCategory,
    publishedAt,
  };
}
