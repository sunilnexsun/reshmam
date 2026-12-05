import { connection } from "next/server";
import { integrationStatus } from "@storefront/_lib/server/integrations";
import { getDynamicPaymentSettings } from "@storefront/_lib/server/payment-settings";

/** Tells the checkout page which integrations are live, so it never pretends a feature works. */
export async function GET() {
  await connection();
  const [s, payment] = await Promise.all([Promise.resolve(integrationStatus()), getDynamicPaymentSettings()]);
  return Response.json({
    ordering: s.database,
    onlinePayments: s.database && s.payments && payment.cashfreeEnabled,
    codEnabled: payment.codEnabled,
    codMaxOrder: payment.codMaxOrder,
    gateway: s.paymentProvider,
  });
}
