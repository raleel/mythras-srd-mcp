import { describe, expect, it } from "vitest";
import { SYSTEM_ID } from "../src/types";

describe("smoke", () => {
  it("exports the mythras-imperative system id", () => {
    expect(SYSTEM_ID).toBe("mythras-imperative");
  });
});
