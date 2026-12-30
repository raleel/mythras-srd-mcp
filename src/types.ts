export const SYSTEM_ID = "mythras-imperative" as const;

export interface SidebarEntry {
  slug: string;
  title: string;
  filename: string;
  order: number;
}

export interface SectionRecord {
  id: string;
  system: string;
  chapter: string;
  chapterTitle: string;
  title: string;
  level: 1 | 2 | 3 | 4;
  parentId: string | null;
  childIds: string[];
  breadcrumb: string[];
  body: string;
  charCount: number;
  sourceUrl: string;
}

export interface ChapterRecord {
  slug: string;
  system: string;
  title: string;
  filename: string;
  order: number;
  rootSectionId: string;
  sectionCount: number;
  charCount: number;
  topLevelHeadings: string[];
  fullMarkdown: string;
  sourceUrl: string;
}

export interface SrdBundle {
  system: string;
  sourceRepo: string;
  sourceCommit: string;
  builtAt: string;
  licenseMarkdown: string;
  attribution: string;
  chapters: ChapterRecord[];
  sections: SectionRecord[];
}

export interface SerializedSearchIndex {
  docCount: number;
  avgFieldLengths: {
    title: number;
    breadcrumb: number;
    body: number;
  };
  docLengths: Record<
    string,
    {
      title: number;
      breadcrumb: number;
      body: number;
    }
  >;
  postings: Record<
    string,
    Array<{
      id: string;
      tfTitle: number;
      tfBreadcrumb: number;
      tfBody: number;
    }>
  >;
}

export interface SearchHit {
  sectionId: string;
  chapter: string;
  chapterTitle: string;
  title: string;
  breadcrumb: string[];
  score: number;
  snippet: string;
  sourceUrl: string;
}

export interface HealthInfo {
  status: "ok";
  system: string;
  chapters: number;
  sections: number;
  sourceCommit: string;
  builtAt: string;
}
