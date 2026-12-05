import { NextResponse } from "next/server";
import { getCashfreeConfig } from "@/lib/cashfree";
import { requireStaff } from "@/lib/staff-auth";
import { canAccess } from "@/lib/staff-permissions";

function maskId(val: string) {
  if (!val) return "";
  if (val.length <= 8) return `${val.slice(0, 2)}***${val.slice(-2)}`;
  return `${val.slice(0, 4)}••••${val.slice(-4)}`;
}

export async function GET(req: Request) {
  const ctx = await requireStaff(req);
  if (ctx instanceof Response) return ctx;

  const allowRead = canAccess({
    role: ctx.staff.role,
    roles: ctx.roles,
    col: "configs",
    docId: "settings",
    op: "read",
  });
  if (!allowRead) {
    return NextResponse.json({ ok: false, error: "Permission denied." }, { status: 403 });
  }

  const cfg = getCashfreeConfig();
  const hasKeys = Boolean(cfg.appId && cfg.secretKey);
  const simulatorActive = !hasKeys && cfg.isConfigured;

  return NextResponse.json({
    ok: true,
    hasKeys,
    simulatorActive,
    isConfigured: cfg.isConfigured,
    env: cfg.env,
    baseUrl: cfg.baseUrl,
    appIdMasked: maskId(cfg.appId),
    webhookPath: "/api/payments/cashfree/webhook",
  });
}
