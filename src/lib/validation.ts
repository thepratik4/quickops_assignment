import { CreateRequestInput, Priority, Skill, VALID_PRIORITIES, VALID_SKILLS } from "./types";

export interface ValidationFailure {
  ok: false;
  error: string;
  fieldErrors: Record<string, string>;
}

export interface ValidationSuccess {
  ok: true;
  data: CreateRequestInput;
}

export type ValidationResult = ValidationSuccess | ValidationFailure;

export function validateCreateRequest(body: unknown): ValidationResult {
  if (!body || typeof body !== "object" || Array.isArray(body)) {
    return {
      ok: false,
      error: "Request body must be a JSON object.",
      fieldErrors: {},
    };
  }

  const input = body as Record<string, unknown>;
  const fieldErrors: Record<string, string> = {};

  let title = "";
  if (typeof input.title !== "string") {
    fieldErrors.title = "Title must be a string.";
  } else {
    title = input.title.trim();
    if (title.length < 3 || title.length > 120) {
      fieldErrors.title = "Title must be between 3 and 120 characters.";
    }
  }

  if (
    typeof input.priority !== "number" ||
    !Number.isInteger(input.priority) ||
    !VALID_PRIORITIES.includes(input.priority as Priority)
  ) {
    fieldErrors.priority = "Priority must be 1, 2, or 3.";
  }

  if (
    typeof input.skill !== "string" ||
    !VALID_SKILLS.includes(input.skill as Skill)
  ) {
    fieldErrors.skill = "Skill must be one of: api, ui, data, security.";
  }

  if (
    typeof input.effortPoints !== "number" ||
    !Number.isInteger(input.effortPoints) ||
    input.effortPoints < 1 ||
    input.effortPoints > 5
  ) {
    fieldErrors.effortPoints = "Effort points must be an integer between 1 and 5.";
  }

  const firstError = Object.values(fieldErrors)[0];
  if (firstError) {
    return {
      ok: false,
      error: firstError,
      fieldErrors,
    };
  }

  return {
    ok: true,
    data: {
      title,
      priority: input.priority as Priority,
      skill: input.skill as Skill,
      effortPoints: input.effortPoints as number,
    },
  };
}
