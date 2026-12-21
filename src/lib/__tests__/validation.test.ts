import { describe, expect, it } from "vitest";
import { validateCreateRequest } from "@/lib/validation";

describe("validateCreateRequest", () => {
  it("accepts a valid request payload and trims the title", () => {
    const res = validateCreateRequest({
      title: "  Fix queue retry bug  ",
      priority: 1,
      skill: "api",
      effortPoints: 3,
    });

    expect(res.ok).toBe(true);
    if (res.ok) {
      expect(res.data).toEqual({
        title: "Fix queue retry bug",
        priority: 1,
        skill: "api",
        effortPoints: 3,
      });
    }
  });

  it("rejects titles shorter than 3 characters or longer than 120 characters", () => {
    const tooShort = validateCreateRequest({
      title: "  ab ",
      priority: 2,
      skill: "ui",
      effortPoints: 1,
    });
    expect(tooShort.ok).toBe(false);

    const tooLong = validateCreateRequest({
      title: "x".repeat(121),
      priority: 2,
      skill: "ui",
      effortPoints: 1,
    });
    expect(tooLong.ok).toBe(false);
  });

  it("rejects invalid priority, skill, effortPoints, and non-object payloads", () => {
    expect(
      validateCreateRequest({
        title: "Valid title",
        priority: 4,
        skill: "api",
        effortPoints: 2,
      }).ok
    ).toBe(false);

    expect(
      validateCreateRequest({
        title: "Valid title",
        priority: 2,
        skill: "mobile",
        effortPoints: 2,
      }).ok
    ).toBe(false);

    expect(
      validateCreateRequest({
        title: "Valid title",
        priority: 2,
        skill: "data",
        effortPoints: 6,
      }).ok
    ).toBe(false);

    expect(validateCreateRequest(null).ok).toBe(false);
    expect(validateCreateRequest([]).ok).toBe(false);
  });
});
