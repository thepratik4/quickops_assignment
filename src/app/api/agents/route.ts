import { NextResponse } from "next/server";
import { getStore } from "@/lib/db";

export const dynamic = "force-dynamic";

export async function GET() {
  try {
    const agents = getStore().listAgents();
    return NextResponse.json({ agents });
  } catch (error) {
    console.error("Failed to list agents:", error);
    return NextResponse.json(
      { error: "Failed to load agents." },
      { status: 500 }
    );
  }
}
