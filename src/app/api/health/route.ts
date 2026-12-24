import { connection } from "next/server";
import { getDbMode } from "@/lib/db";
import { isSarvamConfigured } from "@/lib/sarvam";
import type { HealthResponse } from "@/lib/types";

export async function GET() {
  // Force request-time evaluation: never bake env-dependent health at build time.
  await connection();

  const body: HealthResponse = {
    ok: true,
    dbMode: getDbMode(),
    sarvamConfigured: isSarvamConfigured(),
    timestamp: new Date().toISOString(),
  };

  return Response.json(body, {
    status: 200,
    headers: { "Cache-Control": "no-store" },
  });
}
