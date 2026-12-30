import type { ChapterRecord, SectionRecord, SidebarEntry } from "../types";

const DOCSIFY_BASE_URL = "https://srd.mythras.net/#/en";

export function slugify(text: string): string {
  return text
    .toLowerCase()
    .normalize("NFKD")
    .replace(/[\u0300-\u036f]/g, "")
    .replace(/['’"`]/g, "")
    .replace(/[^a-z0-9]+/g, "-")
    .replace(/^-+|-+$/g, "");
}

/**
 * Parse a Docsify `_sidebar.md` file, reading only the chapter links
 * above the first `---` horizontal divider.
 */
export function parseSidebar(markdown: string): SidebarEntry[] {
  const entries: SidebarEntry[] = [];
  const lines = markdown.replace(/\r\n/g, "\n").split("\n");

  for (const rawLine of lines) {
    const line = rawLine.trim();
    if (/^-{3,}$/.test(line)) {
      break;
    }

    const match = line.match(/^-\s+\[([^\]]+)\]\(([^)]+)\)$/);
    if (!match) {
      continue;
    }

    const [, rawTitle, rawTarget] = match;
    const filename = rawTarget.trim();
    if (/^https?:\/\//i.test(filename)) {
      continue;
    }

    const title = rawTitle.trim();
    entries.push({
      slug: slugify(title) || `chapter-${entries.length + 1}`,
      title,
      filename,
      order: entries.length
    });
  }

  return entries;
}

interface RawHeadingSection {
  level: 1 | 2 | 3 | 4;
  title: string;
  bodyLines: string[];
}

function buildSourceUrl(filename: string, headingTitle?: string): string {
  const baseName = filename.replace(/\.md$/i, "");
  const pageUrl = `${DOCSIFY_BASE_URL}/${baseName}`;
  if (!headingTitle) {
    return pageUrl;
  }
  const anchor = slugify(headingTitle);
  return anchor ? `${pageUrl}?id=${anchor}` : pageUrl;
}

function cleanHeadingTitle(raw: string): string {
  return raw.replace(/\s+#+\s*$/, "").trim();
}

/**
 * Split a chapter Markdown file at H1-H4 heading boundaries while keeping
 * H5-H6 sub-blocks intact inside their parent H4 section and ignoring
 * `#` lines inside fenced code blocks.
 */
export function parseChapterMarkdown(
  entry: SidebarEntry,
  markdown: string,
  system: string
): { chapter: ChapterRecord; sections: SectionRecord[] } {
  const normalized = markdown.replace(/\r\n/g, "\n");
  const lines = normalized.split("\n");

  const rawSections: RawHeadingSection[] = [];
  let current: RawHeadingSection | null = null;
  let activeFence: { char: "`" | "~"; length: number } | null = null;

  for (const line of lines) {
    const fenceMatch = line.match(/^\s*(`{3,}|~{3,})/);
    if (fenceMatch) {
      const marker = fenceMatch[1];
      const char = marker[0] as "`" | "~";
      if (!activeFence) {
        activeFence = { char, length: marker.length };
      } else if (activeFence.char === char && marker.length >= activeFence.length && /^\s*(`+|~+)\s*$/.test(line)) {
        activeFence = null;
      }
      if (current) {
        current.bodyLines.push(line);
      }
      continue;
    }

    if (!activeFence) {
      const headingMatch = line.match(/^(#{1,4})\s+(.+)$/);
      if (headingMatch) {
        const level = headingMatch[1].length as 1 | 2 | 3 | 4;
        const title = cleanHeadingTitle(headingMatch[2]);
        current = { level, title, bodyLines: [] };
        rawSections.push(current);
        continue;
      }
    }

    if (current) {
      current.bodyLines.push(line);
    }
  }

  // Fallback if a file had no H1-H4 headings at all.
  if (rawSections.length === 0) {
    rawSections.push({
      level: 1,
      title: entry.title,
      bodyLines: lines
    });
  }

  const slugCounts = new Map<string, number>();
  const sections: SectionRecord[] = [];
  const sectionById = new Map<string, SectionRecord>();
  // Track the most recent section at each heading level (1..4) so skipped
  // levels (e.g. H2 -> H4 in Magic and Creatures) attach cleanly.
  const stack: Array<SectionRecord | undefined> = [];

  for (const raw of rawSections) {
    let id: string;
    if (raw.level === 1 && sections.length === 0) {
      id = entry.slug;
    } else {
      const baseSlug = slugify(raw.title) || "section";
      const seen = (slugCounts.get(baseSlug) ?? 0) + 1;
      slugCounts.set(baseSlug, seen);
      const uniqueSlug = seen === 1 ? baseSlug : `${baseSlug}-${seen}`;
      id = `${entry.slug}/${uniqueSlug}`;
    }

    let parent: SectionRecord | null = null;
    for (let lvl = raw.level - 1; lvl >= 1; lvl--) {
      if (stack[lvl]) {
        parent = stack[lvl] ?? null;
        break;
      }
    }

    const body = raw.bodyLines.join("\n").trim();
    const isRoot = raw.level === 1 && sections.length === 0;
    const breadcrumb = parent ? [...parent.breadcrumb, raw.title] : [raw.title];

    const record: SectionRecord = {
      id,
      system,
      chapter: entry.slug,
      chapterTitle: entry.title,
      title: raw.title,
      level: raw.level,
      parentId: parent ? parent.id : null,
      childIds: [],
      breadcrumb,
      body,
      charCount: body.length,
      sourceUrl: isRoot ? buildSourceUrl(entry.filename) : buildSourceUrl(entry.filename, raw.title)
    };

    if (parent) {
      const parentRecord = sectionById.get(parent.id);
      if (parentRecord) {
        parentRecord.childIds.push(record.id);
      }
    }

    stack[raw.level] = record;
    for (let lvl = raw.level + 1; lvl <= 4; lvl++) {
      stack[lvl] = undefined;
    }

    sections.push(record);
    sectionById.set(record.id, record);
  }

  const rootSection = sections[0];
  const topLevelHeadings = sections.filter((s) => s.level === 2).map((s) => s.title);

  const chapter: ChapterRecord = {
    slug: entry.slug,
    system,
    title: entry.title,
    filename: entry.filename,
    order: entry.order,
    rootSectionId: rootSection.id,
    sectionCount: sections.length,
    charCount: normalized.trim().length,
    topLevelHeadings,
    fullMarkdown: normalized.trim(),
    sourceUrl: buildSourceUrl(entry.filename)
  };

  return { chapter, sections };
}
