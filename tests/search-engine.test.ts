import { describe, expect, it } from "vitest";
import srdBundle from "../src/generated/srd-bundle.json";
import searchIndex from "../src/generated/search-index.json";
import { buildSearchIndex, SearchEngine, tokenize } from "../src/search/search-engine";
import type { SectionRecord, SerializedSearchIndex, SrdBundle } from "../src/types";

function makeSection(overrides: Partial<SectionRecord>): SectionRecord {
  const body = overrides.body ?? "";
  return {
    id: overrides.id ?? "combat/test",
    system: "mythras-imperative",
    chapter: overrides.chapter ?? "combat",
    chapterTitle: overrides.chapterTitle ?? "Combat",
    title: overrides.title ?? "Test",
    level: overrides.level ?? 2,
    parentId: overrides.parentId ?? null,
    childIds: overrides.childIds ?? [],
    breadcrumb: overrides.breadcrumb ?? ["Combat", "Test"],
    body,
    charCount: body.length,
    sourceUrl: overrides.sourceUrl ?? "https://srd.mythras.net/#/en/0005_Combat"
  };
}

describe("tokenize", () => {
  it("preserves short two-character game terms", () => {
    expect(tokenize("Spend 1 AP for SR +2 and 1d2 HP")).toContain("ap");
    expect(tokenize("Spend 1 AP for SR +2 and 1d2 HP")).toContain("sr");
    expect(tokenize("Spend 1 AP for SR +2 and 1d2 HP")).toContain("hp");
  });
});

describe("SearchEngine", () => {
  it("ranks title and breadcrumb matches above body-only matches", () => {
    const sections = [
      makeSection({
        id: "combat/body-only",
        title: "Defensive Stance",
        breadcrumb: ["Combat", "Defensive Stance"],
        body: "When facing a melee blow, a character may choose to parry the attack."
      }),
      makeSection({
        id: "combat/breadcrumb-hit",
        title: "Sizing Rules",
        breadcrumb: ["Combat", "Parry", "Sizing Rules"],
        body: "Compare weapon sizes when blocking incoming blows."
      }),
      makeSection({
        id: "combat/title-hit",
        title: "Parry",
        breadcrumb: ["Combat", "Parry"],
        body: "A reactive action used to deflect an attack."
      })
    ];

    const engine = new SearchEngine(buildSearchIndex(sections), sections);
    const hits = engine.search("parry");

    expect(hits.map((h) => h.sectionId)).toEqual([
      "combat/title-hit",
      "combat/breadcrumb-hit",
      "combat/body-only"
    ]);
  });

  it("filters results by chapter and clamps limit to 1..20 with default 5", () => {
    const sections: SectionRecord[] = [];
    for (let i = 0; i < 25; i++) {
      sections.push(
        makeSection({
          id: `combat/rule-${i}`,
          chapter: "combat",
          title: `Action ${i}`,
          body: "Action points govern combat actions each round."
        })
      );
    }
    sections.push(
      makeSection({
        id: "magic/spell-1",
        chapter: "magic-and-powers",
        chapterTitle: "Magic and Powers",
        title: "Haste",
        body: "Action points are affected by this spell."
      })
    );

    const engine = new SearchEngine(buildSearchIndex(sections), sections);

    expect(engine.search("action points")).toHaveLength(5);
    expect(engine.search("action points", { limit: 0 })).toHaveLength(1);
    expect(engine.search("action points", { limit: 99 })).toHaveLength(20);
    expect(engine.search("action points", { chapter: "magic-and-powers" }).map((h) => h.sectionId)).toEqual([
      "magic/spell-1"
    ]);
  });

  it("generates match-centered snippet around 250 chars", () => {
    const prefix = "Lorem ipsum dolor sit amet. ".repeat(20);
    const suffix = " Consectetur adipiscing elit.".repeat(20);
    const body = `${prefix} The legendary specialeffect resolves critical hits. ${suffix}`;
    const sections = [makeSection({ id: "combat/fx", title: "Effects", body })];

    const engine = new SearchEngine(buildSearchIndex(sections), sections);
    const [hit] = engine.search("specialeffect");

    expect(hit).toBeDefined();
    expect(hit.snippet.length).toBeLessThanOrEqual(280);
    expect(hit.snippet.toLowerCase()).toContain("specialeffect");
  });

  it("returns empty array for empty, whitespace, punctuation-only, and unmatched queries", () => {
    const sections = [makeSection({ id: "combat/a", title: "Attack", body: "Strike a foe." })];
    const engine = new SearchEngine(buildSearchIndex(sections), sections);

    expect(engine.search("")).toEqual([]);
    expect(engine.search("   ")).toEqual([]);
    expect(engine.search("!?.,")).toEqual([]);
    expect(engine.search("xyzzynonexistent")).toEqual([]);
  });

  it("handles Object.prototype property names safely without throwing", () => {
    const sections = [makeSection({ id: "combat/a", title: "Attack", body: "Strike a foe." })];
    const engine = new SearchEngine(buildSearchIndex(sections), sections);

    expect(() => engine.search("constructor")).not.toThrow();
    expect(engine.search("constructor")).toEqual([]);
    expect(engine.search("toString")).toEqual([]);
    expect(engine.search("__proto__")).toEqual([]);
  });

  it("searches synced Mythras Imperative corpus in under 5 ms", () => {
    const bundle = srdBundle as SrdBundle;
    const index = searchIndex as SerializedSearchIndex;
    const engine = new SearchEngine(index, bundle.sections);
    const queries = [
      "combat action",
      "special effects",
      "folk magic",
      "action points",
      "hit locations",
      "opposed roll",
      "initiative",
      "fatigue",
      "firearms reload",
      "bear"
    ];

    const start = performance.now();
    for (const q of queries) {
      const hits = engine.search(q);
      expect(hits.length).toBeGreaterThan(0);
    }
    const avgMs = (performance.now() - start) / queries.length;
    expect(avgMs).toBeLessThan(5);
  });
});
