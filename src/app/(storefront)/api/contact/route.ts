import { randomBytes } from "node:crypto";
import { NextResponse } from "next/server";
import { enquirySchema, enquirySubjects, fieldErrors, isBulkSubject } from "@storefront/_lib/validation";
import { setDocData } from "@storefront/_lib/server/firestore-store";
import { clientIp, getSupabaseAdmin, rateLimit, sendEmail } from "@storefront/_lib/server/integrations";

export async function POST(req: Request) {
  if (!rateLimit(`contact:${clientIp(req)}`, 5, 10 * 60 * 1000)) {
    return NextResponse.json({ ok: false, error: "Too many enquiries. Please wait a few minutes and try again." }, { status: 429 });
  }

  const body = await req.json().catch(() => null);
  const parsed = enquirySchema.safeParse(body);
  if (!parsed.success) {
    return NextResponse.json(
      { ok: false, error: "Please correct the highlighted fields.", fields: fieldErrors(parsed.error) },
      { status: 400 },
    );
  }
  const data = parsed.data;

  // Spam heuristics: honeypot filled, or the form's start time missing or implausibly recent
  // (our form always sends it). Respond as if accepted so bots learn nothing, but store/send nothing.
  const tooFast = !data.startedAt || Date.now() - data.startedAt < 2500;
  if (data.website || tooFast) {
    return NextResponse.json({ ok: true });
  }

  const subjectLabel = enquirySubjects.find((s) => s.value === data.subject)?.label ?? data.subject;
  const bulk = isBulkSubject(data.subject);
  const now = new Date().toISOString();
  const id = `enq_${Date.now().toString(36)}_${randomBytes(3).toString("hex")}`;

  let stored = false;
  let firestoreConfigured = true;
  try {
    await setDocData("enquiry", id, {
      id,
      name: data.name,
      email: data.email,
      phone: data.phone ?? "",
      subject: data.subject,
      subjectLabel,
      isBulk: bulk,
      businessName: bulk ? (data.businessName ?? "") : "",
      quantity: bulk ? (data.quantity ?? "") : "",
      message: data.message,
      status: "New",
      notes: "",
      source: "website",
      createdAt: now,
      updatedAt: now,
    });
    stored = true;
  } catch (err) {
    firestoreConfigured = false;
    console.error("Failed to store enquiry in Firestore", err);
  }

  const db = getSupabaseAdmin();
  if (db) {
    const { error } = bulk
      ? await db.from("bulk_enquiries").insert({
          name: data.name,
          email: data.email,
          phone: data.phone ?? null,
          enquiry_type: data.subject,
          business_name: data.businessName ?? null,
          estimated_quantity: data.quantity ?? null,
          message: data.message,
        })
      : await db.from("contact_enquiries").insert({
          name: data.name,
          email: data.email,
          phone: data.phone ?? null,
          subject: data.subject,
          message: data.message,
        });
    if (error) console.error("Failed to store enquiry in Supabase", error);
    else stored = true;
  }

  const to = process.env.ENQUIRY_TO_EMAIL;
  const email = to
    ? await sendEmail({
        to,
        replyTo: data.email,
        subject: `[RESHMAM] ${subjectLabel} from ${data.name}`,
        text: [
          `Reference: ${id}`,
          `Name: ${data.name}`,
          `Email: ${data.email}`,
          `Phone: ${data.phone ?? "-"}`,
          `Subject: ${subjectLabel}`,
          data.businessName ? `Business: ${data.businessName}` : "",
          data.quantity ? `Estimated quantity: ${data.quantity}` : "",
          "",
          data.message,
        ]
          .filter(Boolean)
          .join("\n"),
      })
    : { sent: false as const, reason: "not-configured" };

  if (!stored && !email.sent) {
    const notConfigured = !firestoreConfigured && !db && email.reason === "not-configured";
    return NextResponse.json(
      {
        ok: false,
        error: notConfigured
          ? "Online enquiries are not connected yet, so your message was not sent."
          : "We couldn't send your message right now.",
      },
      { status: notConfigured ? 503 : 502 },
    );
  }
  return NextResponse.json({ ok: true, id });
}
