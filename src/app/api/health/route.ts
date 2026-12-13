import { NextResponse } from "next/server";
import { getServiceReadiness } from "@/lib/env";

export async function GET() {
  return NextResponse.json({
    status: "ok",
    phase: 0,
    services: getServiceReadiness(),
  });
}
