import type { SearchHit, SectionRecord, SerializedSearchIndex } from "../types";

const STOPWORDS = new Set([
  "the",
  "and",
  "for",
  "are",
  "but",
  "not",
  "you",
  "all",
  "can",
  "had",
  "her",
  "was",
  "one",
  "our",
  "out",
  "has",
  "his",
  "how",
  "its",
  "may",
  "who",
  "that",
  "with",
  "from",
  "this",
  "will",
  "have",
  "into",
  "than",
  "then",
  "them",
  "when",
  "what",
  "your"
]);

const TITLE_WEIGHT = 3.0;
const BREADCRUMB_WEIGHT = 2.0;
const BODY_WEIGHT = 1.0;

const BM25_K1 = 1.2;
const BM25_B = 0.75;

const DEFAULT_LIMIT = 5;
const MIN_LIMIT = 1;
const MAX_LIMIT = 20;
const SNIPPET_TARGET_CHARS = 250;

/**
 * Tokenize text into lowercase alphanumeric terms, keeping 2-character game
 * terms like `ap`, `sr`, `hp`, `d2`, etc.
 */
export function tokenize(text: string): string[] {
  const matches = text.toLowerCase().match(/[a-z0-9]+/g);
  if (!matches) {
    return [];
  }
  return matches.filter((token) => token.length >= 2 && !STOPWORDS.has(token));
}

function countFrequencies(tokens: string[]): Map<string, number> {
  const counts = new Map<string, number>();
  for (const token of tokens) {
    counts.set(token, (counts.get(token) ?? 0) + 1);
  }
  return counts;
}

export function buildSearchIndex(sections: SectionRecord[]): SerializedSearchIndex {
  const docLengths: SerializedSearchIndex["docLengths"] = {};
  const postings: SerializedSearchIndex["postings"] = {};

  let totalTitle = 0;
  let totalBreadcrumb = 0;
  let totalBody = 0;

  for (const section of sections) {
    const titleTokens = tokenize(section.title);
    const breadcrumbTokens = tokenize(section.breadcrumb.join(" "));
    const bodyTokens = tokenize(section.body);

    docLengths[section.id] = {
      title: titleTokens.length,
      breadcrumb: breadcrumbTokens.length,
      body: bodyTokens.length
    };

    totalTitle += titleTokens.length;
    totalBreadcrumb += breadcrumbTokens.length;
    totalBody += bodyTokens.length;

    const titleTf = countFrequencies(titleTokens);
    const breadcrumbTf = countFrequencies(breadcrumbTokens);
    const bodyTf = countFrequencies(bodyTokens);

    const terms = new Set<string>([
      ...titleTf.keys(),
      ...breadcrumbTf.keys(),
      ...bodyTf.keys()
    ]);

    for (const term of terms) {
      let list = Object.hasOwn(postings, term) ? postings[term] : undefined;
      if (!list) {
        list = [];
        postings[term] = list;
      }
      list.push({
        id: section.id,
        tfTitle: titleTf.get(term) ?? 0,
        tfBreadcrumb: breadcrumbTf.get(term) ?? 0,
        tfBody: bodyTf.get(term) ?? 0
      });
    }
  }

  const docCount = sections.length || 1;
  return {
    docCount: sections.length,
    avgFieldLengths: {
      title: totalTitle / docCount,
      breadcrumb: totalBreadcrumb / docCount,
      body: totalBody / docCount
    },
    docLengths,
    postings
  };
}

function bm25TermScore(
  tf: number,
  docLength: number,
  avgDocLength: number,
  idf: number
): number {
  if (tf <= 0) {
    return 0;
  }
  const safeAvg = avgDocLength > 0 ? avgDocLength : 1;
  const numerator = tf * (BM25_K1 + 1);
  const denominator = tf + BM25_K1 * (1 - BM25_B + BM25_B * (docLength / safeAvg));
  return idf * (numerator / denominator);
}

function makeSnippet(body: string, queryTerms: string[]): string {
  const compact = body.replace(/\s+/g, " ").trim();
  if (!compact) {
    return "";
  }
  if (compact.length <= SNIPPET_TARGET_CHARS) {
    return compact;
  }

  const lower = compact.toLowerCase();
  let matchIndex = -1;
  for (const term of queryTerms) {
    const idx = lower.indexOf(term);
    if (idx !== -1 && (matchIndex === -1 || idx < matchIndex)) {
      matchIndex = idx;
    }
  }

  if (matchIndex === -1) {
    return `${compact.slice(0, SNIPPET_TARGET_CHARS - 3).trimEnd()}...`;
  }

  const half = Math.floor(SNIPPET_TARGET_CHARS / 2);
  let start = Math.max(0, matchIndex - half);
  let end = Math.min(compact.length, start + SNIPPET_TARGET_CHARS);
  if (end === compact.length) {
    start = Math.max(0, end - SNIPPET_TARGET_CHARS);
  }

  // Snap to word boundaries where convenient so snippets stay readable.
  if (start > 0) {
    const nextSpace = compact.indexOf(" ", start);
    if (nextSpace !== -1 && nextSpace < matchIndex) {
      start = nextSpace + 1;
    }
  }
  if (end < compact.length) {
    const prevSpace = compact.lastIndexOf(" ", end);
    if (prevSpace > matchIndex + 10) {
      end = prevSpace;
    }
  }

  const prefix = start > 0 ? "..." : "";
  const suffix = end < compact.length ? "..." : "";
  return `${prefix}${compact.slice(start, end).trim()}${suffix}`;
}

export class SearchEngine {
  private readonly index: SerializedSearchIndex;
  private readonly sectionsById: Map<string, SectionRecord>;

  constructor(index: SerializedSearchIndex, sections: SectionRecord[]) {
    this.index = index;
    this.sectionsById = new Map(sections.map((section) => [section.id, section]));
  }

  search(
    query: string,
    options?: { chapter?: string; limit?: number }
  ): SearchHit[] {
    const terms = Array.from(new Set(tokenize(query)));
    if (terms.length === 0 || this.index.docCount === 0) {
      return [];
    }

    const rawLimit = options?.limit ?? DEFAULT_LIMIT;
    const limit = Math.max(MIN_LIMIT, Math.min(MAX_LIMIT, Math.floor(rawLimit)));
    const chapterFilter = options?.chapter?.trim().toLowerCase();

    const scores = new Map<string, number>();

    for (const term of terms) {
      if (!Object.hasOwn(this.index.postings, term)) {
        continue;
      }
      const postings = this.index.postings[term];
      if (!postings || postings.length === 0) {
        continue;
      }

      const df = postings.length;
      const idf = Math.log(1 + (this.index.docCount - df + 0.5) / (df + 0.5));

      for (const entry of postings) {
        const section = this.sectionsById.get(entry.id);
        if (!section) {
          continue;
        }
        if (chapterFilter && section.chapter !== chapterFilter) {
          continue;
        }

        if (!Object.hasOwn(this.index.docLengths, entry.id)) {
          continue;
        }
        const lengths = this.index.docLengths[entry.id];
        if (!lengths) {
          continue;
        }

        const score =
          TITLE_WEIGHT *
            bm25TermScore(entry.tfTitle, lengths.title, this.index.avgFieldLengths.title, idf) +
          BREADCRUMB_WEIGHT *
            bm25TermScore(
              entry.tfBreadcrumb,
              lengths.breadcrumb,
              this.index.avgFieldLengths.breadcrumb,
              idf
            ) +
          BODY_WEIGHT *
            bm25TermScore(entry.tfBody, lengths.body, this.index.avgFieldLengths.body, idf);

        if (score > 0) {
          scores.set(entry.id, (scores.get(entry.id) ?? 0) + score);
        }
      }
    }

    return Array.from(scores.entries())
      .sort((a, b) => b[1] - a[1] || a[0].localeCompare(b[0]))
      .slice(0, limit)
      .map(([sectionId, score]) => {
        const section = this.sectionsById.get(sectionId)!;
        return {
          sectionId: section.id,
          chapter: section.chapter,
          chapterTitle: section.chapterTitle,
          title: section.title,
          breadcrumb: section.breadcrumb,
          score: Number(score.toFixed(4)),
          snippet: makeSnippet(section.body, terms),
          sourceUrl: section.sourceUrl
        };
      });
  }
}
