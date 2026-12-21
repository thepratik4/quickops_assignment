import { NextResponse } from "next/server";
import { getStore } from "@/lib/db";

export const dynamic = "force-dynamic";

export async function POST() {
  try {
    const summary = getStore().runAssignment();
    return NextResponse.json(summary);
  } catch (error) {
    console.error("Failed to run assignment:", error);
    return NextResponse.json(
      { error: "Failed to run assignment." },
      { status: 500 }
    );
  }
}
