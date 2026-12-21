import { NextResponse } from "next/server";
import { getStore } from "@/lib/db";
import { validateCreateRequest } from "@/lib/validation";

export const dynamic = "force-dynamic";

export async function GET(request: Request) {
  try {
    const { searchParams } = new URL(request.url);
    const priorityParam = searchParams.get("priority");
    const assignmentParam = searchParams.get("assignment");

    let priorityFilter: number | null = null;
    if (priorityParam !== null && priorityParam !== "" && priorityParam !== "all") {
      const parsed = Number(priorityParam);
      if (!Number.isInteger(parsed) || ![1, 2, 3].includes(parsed)) {
        return NextResponse.json(
          { error: "Invalid priority filter. Use 1, 2, 3, or all." },
          { status: 400 }
        );
      }
      priorityFilter = parsed;
    }

    if (
      assignmentParam !== null &&
      assignmentParam !== "" &&
      !["all", "assigned", "unassigned"].includes(assignmentParam)
    ) {
      return NextResponse.json(
        { error: "Invalid assignment filter. Use all, assigned, or unassigned." },
        { status: 400 }
      );
    }

    let requests = getStore().listRequests();

    if (priorityFilter !== null) {
      requests = requests.filter((req) => req.priority === priorityFilter);
    }

    if (assignmentParam === "assigned") {
      requests = requests.filter((req) => req.assignedAgentId !== null);
    } else if (assignmentParam === "unassigned") {
      requests = requests.filter((req) => req.assignedAgentId === null);
    }

    return NextResponse.json({ requests });
  } catch (error) {
    console.error("Failed to list requests:", error);
    return NextResponse.json(
      { error: "Failed to load requests." },
      { status: 500 }
    );
  }
}

export async function POST(request: Request) {
  let body: unknown;
  try {
    body = await request.json();
  } catch {
    return NextResponse.json(
      { error: "Malformed JSON request body." },
      { status: 400 }
    );
  }

  const validation = validateCreateRequest(body);
  if (!validation.ok) {
    return NextResponse.json(
      {
        error: validation.error,
        fieldErrors: validation.fieldErrors,
      },
      { status: 400 }
    );
  }

  try {
    const created = getStore().createRequest(validation.data);
    return NextResponse.json({ request: created }, { status: 201 });
  } catch (error) {
    console.error("Failed to create request:", error);
    return NextResponse.json(
      { error: "Failed to create request." },
      { status: 500 }
    );
  }
}
