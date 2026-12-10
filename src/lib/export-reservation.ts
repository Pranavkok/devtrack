import { NextResponse } from "next/server";
import { checkedExportQuery } from "@/lib/export-query";
import { supabaseAdmin } from "@/lib/supabase";

export async function reserveExport(userId: string) {
  const id = crypto.randomUUID();
  const { data: retryAfterSeconds } = checkedExportQuery(
    await supabaseAdmin.rpc("reserve_data_export", {
      p_user_id: userId,
      p_id: id,
    })
  );
  if (retryAfterSeconds === 0) return id;
  if (!retryAfterSeconds) throw new Error("Missing export reservation result");
  return NextResponse.json(
    {
      error: "Rate limit exceeded. You may export your data once per hour.",
      retryAfterSeconds,
    },
    { status: 429, headers: { "Retry-After": String(retryAfterSeconds) } }
  );
}

export async function completeExport(id: string, req: Request) {
  checkedExportQuery(
    await supabaseAdmin
      .from("data_export_audit")
      .update({
        action: "export",
        created_at: new Date().toISOString(),
        ip:
          req.headers.get("x-forwarded-for")?.split(",")[0]?.trim() ??
          req.headers.get("x-real-ip"),
        user_agent: req.headers.get("user-agent"),
      })
      .eq("id", id)
      .eq("action", "export_pending")
  );
}

export async function releaseExport(id: string) {
  try {
    checkedExportQuery(
      await supabaseAdmin
        .from("data_export_audit")
        .delete()
        .eq("id", id)
        .eq("action", "export_pending")
    );
  } catch {
    // An abandoned reservation expires after one hour.
    console.error("Failed to release export reservation");
  }
}
