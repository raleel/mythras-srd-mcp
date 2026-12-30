import { describe, expect, it } from "vitest";
import {
  parseChapterMarkdown,
  parseSidebar,
  slugify
} from "../src/parser/markdown-parser";

describe("slugify", () => {
  it("normalizes punctuation, case, and whitespace", () => {
    expect(slugify("Magic & Powers!")).toBe("magic-powers");
    expect(slugify("  Reload (Firearms)  ")).toBe("reload-firearms");
  });
});

describe("parseSidebar", () => {
  it("reads only links above --- divider and assigns ordered slugs", () => {
    const sidebar = [
      "- [Introduction](README.md)",
      "- [Combat](0005_Combat.md)",
      "- [Magic and Powers](0007_Magic.md)",
      "---",
      "- [External Tool](https://example.com/tool)",
      "- [Other SRD](https://brpugesrd.xyz)"
    ].join("\n");

    const entries = parseSidebar(sidebar);

    expect(entries).toEqual([
      { slug: "introduction", title: "Introduction", filename: "README.md", order: 0 },
      { slug: "combat", title: "Combat", filename: "0005_Combat.md", order: 1 },
      { slug: "magic-and-powers", title: "Magic and Powers", filename: "0007_Magic.md", order: 2 }
    ]);
  });
});

describe("parseChapterMarkdown", () => {
  it("ignores # lines inside fenced code blocks", () => {
    const md = [
      "# Combat",
      "",
      "Intro paragraph.",
      "",
      "```bash",
      "# not a heading",
      "echo hello",
      "```",
      "",
      "~~~markdown",
      "## also not a heading",
      "~~~",
      "",
      "## Real Section",
      "Body text."
    ].join("\n");

    const { sections } = parseChapterMarkdown(
      { slug: "combat", title: "Combat", filename: "0005_Combat.md", order: 4 },
      md,
      "mythras-imperative"
    );

    expect(sections.map((s) => s.title)).toEqual(["Combat", "Real Section"]);
    expect(sections[0].body).toContain("# not a heading");
    expect(sections[0].body).toContain("## also not a heading");
  });

  it("links skipped H2 -> H4 headings to H2 parent and keeps H5-H6 inside H4 body", () => {
    const md = [
      "# Creatures",
      "",
      "Overview.",
      "",
      "## Beasts",
      "Beast intro.",
      "",
      "#### Bear",
      "Stats here.",
      "",
      "##### Hit Locations",
      "| Location | D20 |",
      "",
      "###### Notes",
      "Big claws."
    ].join("\n");

    const { sections } = parseChapterMarkdown(
      { slug: "creatures", title: "Creatures", filename: "0008_Creatures.md", order: 7 },
      md,
      "mythras-imperative"
    );

    expect(sections.map((s) => s.title)).toEqual(["Creatures", "Beasts", "Bear"]);
    const beasts = sections[1];
    const bear = sections[2];
    expect(bear.level).toBe(4);
    expect(bear.parentId).toBe(beasts.id);
    expect(beasts.childIds).toEqual([bear.id]);
    expect(bear.breadcrumb).toEqual(["Creatures", "Beasts", "Bear"]);
    expect(bear.body).toContain("##### Hit Locations");
    expect(bear.body).toContain("###### Notes");
  });

  it("disambiguates duplicate heading slugs deterministically", () => {
    const md = [
      "# Combat",
      "",
      "## First",
      "",
      "#### Notes",
      "First notes.",
      "",
      "## Second",
      "",
      "#### Notes",
      "Second notes."
    ].join("\n");

    const { sections } = parseChapterMarkdown(
      { slug: "combat", title: "Combat", filename: "0005_Combat.md", order: 4 },
      md,
      "mythras-imperative"
    );

    const noteSections = sections.filter((s) => s.title === "Notes");
    expect(noteSections.map((s) => s.id)).toEqual(["combat/notes", "combat/notes-2"]);
    expect(noteSections[0].body).toContain("First notes.");
    expect(noteSections[1].body).toContain("Second notes.");
  });

  it("attaches Docsify sourceUrl and chapter topLevelHeadings", () => {
    const md = [
      "# Combat",
      "",
      "## Combat Styles",
      "Details.",
      "",
      "## Running Combat",
      "More details."
    ].join("\n");

    const { chapter, sections } = parseChapterMarkdown(
      { slug: "combat", title: "Combat", filename: "0005_Combat.md", order: 4 },
      md,
      "mythras-imperative"
    );

    expect(chapter.sourceUrl).toBe("https://srd.mythras.net/#/en/0005_Combat");
    expect(chapter.topLevelHeadings).toEqual(["Combat Styles", "Running Combat"]);
    expect(sections[0].sourceUrl).toBe("https://srd.mythras.net/#/en/0005_Combat");
    expect(sections[1].sourceUrl).toBe("https://srd.mythras.net/#/en/0005_Combat?id=combat-styles");
  });
});
