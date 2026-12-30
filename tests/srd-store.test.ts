import { describe, expect, it } from "vitest";
import { createDefaultSrdStore, MAX_SECTION_CHARS } from "../src/data/srd-store";

describe("SrdStore", () => {
  it("listChapters returns all 8 Mythras Imperative chapters", () => {
    const store = createDefaultSrdStore();
    const chapters = store.listChapters();

    expect(chapters).toHaveLength(8);
    expect(chapters.map((c) => c.slug)).toContain("combat");
    expect(chapters.map((c) => c.slug)).toContain("magic-and-powers");
  });

  it("listSections returns null for unknown chapter or unknown parentSectionId", () => {
    const store = createDefaultSrdStore();

    expect(store.listSections("nonexistent-chapter")).toBeNull();
    expect(store.listSections("combat", "combat/nonexistent")).toBeNull();
  });

  it("getSection defaults includeSubsections to false and lists child IDs", () => {
    const store = createDefaultSrdStore();
    const result = store.getSection("combat");

    expect(result).not.toBeNull();
    expect(result!.truncated).toBe(false);
    expect(result!.childSections.length).toBeGreaterThan(0);
    expect(result!.markdown.length).toBeLessThan(15_000);
  });

  it("getSection with includeSubsections=true truncates combat cleanly at <= 30000 chars", () => {
    const store = createDefaultSrdStore();
    const result = store.getSection("combat", true);

    expect(result).not.toBeNull();
    expect(result!.truncated).toBe(true);
    expect(result!.markdown.length).toBeLessThanOrEqual(MAX_SECTION_CHARS);
    expect(result!.remainingChildIds.length).toBeGreaterThan(0);
  });

  it("getLicense includes ORC Notice, clean attribution without NashNash, and Reserved Material notice", () => {
    const store = createDefaultSrdStore();
    const license = store.getLicense();

    expect(license).toContain("ORC Notice");
    expect(license).toContain("Pete Nash and Lawrence Whitaker");
    expect(license).not.toContain("NashNash");
    expect(license).toContain("Reserved Material");
  });

  it("getHealthInfo returns ok status, system id, counts, sourceCommit, builtAt", () => {
    const store = createDefaultSrdStore();
    const health = store.getHealthInfo();

    expect(health.status).toBe("ok");
    expect(health.system).toBe("mythras-imperative");
    expect(health.chapters).toBe(8);
    expect(health.sections).toBeGreaterThan(250);
    expect(health.sourceCommit).toMatch(/^[0-9a-f]{40}$/);
    expect(Number.isNaN(Date.parse(health.builtAt))).toBe(false);
  });
});
