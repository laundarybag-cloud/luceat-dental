import { db } from "./client";

/**
 * Invoices and payments.
 *
 * Three things about this module are deliberate.
 *
 * The totals are never computed here. `invoice_balances` sums the lines
 * and the payments in the database, which is the only place that can
 * see all of both. A total added up in the browser is a total that
 * disagrees with the clinic's books the moment a second receptionist
 * takes a payment, and the one on screen is the one the patient is
 * asked to pay.
 *
 * Money arrives as a string. `numeric(12,2)` is exact and a JavaScript
 * number is not, so PostgREST sends the text and it is parsed in one
 * place -- here -- rather than wherever someone happened to need it.
 *
 * A payment is never updated and never deleted. 002 refuses both. A
 * payment taken in error is corrected by a refund, which is a negative
 * payment, so the balance stays one sum that cannot disagree with
 * itself. That is why this module has no `editPayment`.
 */

export type InvoiceStatus = "draft" | "issued" | "part_paid" | "paid" | "void";
export type PaymentMethod =
  | "cash"
  | "card"
  | "bank_transfer"
  | "wallet"
  | "insurance"
  | "other";

export interface InvoiceLine {
  id: string;
  description: string;
  serviceId: string | null;
  appointmentId: string | null;
  quantity: number;
  unitPrice: number;
  discount: number;
  lineTotal: number;
}

export interface PaymentRecord {
  id: string;
  invoiceId: string | null;
  amount: number;
  method: PaymentMethod;
  reference: string | null;
  isRefund: boolean;
  note: string | null;
  receivedOn: string;
}

export interface Invoice {
  id: string;
  number: string;
  patientId: string;
  patientName: string;
  status: InvoiceStatus;
  currency: string;
  issuedOn: string;
  dueOn: string;
  voidedAt: string | null;
  voidReason: string | null;
  lines: InvoiceLine[];
  payments: PaymentRecord[];
  total: number;
  received: number;
  outstanding: number;
}

type InvoiceRow = {
  id: string;
  number: string;
  patient_id: string;
  status: InvoiceStatus;
  currency: string;
  issued_on: string;
  due_on: string;
  voided_at: string | null;
  void_reason: string | null;
  patients: { full_name: string } | null;
  invoice_items: {
    id: string;
    description: string;
    service_id: string | null;
    appointment_id: string | null;
    quantity: string | number;
    unit_price: string | number;
    discount: string | number;
    line_total: string | number;
  }[] | null;
  payments: {
    id: string;
    invoice_id: string | null;
    amount: string | number;
    method: PaymentMethod;
    reference: string | null;
    is_refund: boolean;
    note: string | null;
    received_on: string;
  }[] | null;
};

type BalanceRow = {
  invoice_id: string;
  total: string | number;
  received: string | number;
  outstanding: string | number;
};

const money = (v: string | number | null | undefined) => Number(v ?? 0);

export async function listInvoices(): Promise<
  { ok: true; invoices: Invoice[] } | { ok: false; error: string }
> {
  const [invoiceResult, balanceResult] = await Promise.all([
    db()
      .from("invoices")
      .select(
        "id, number, patient_id, status, currency, issued_on, due_on, voided_at, void_reason, patients(full_name), invoice_items(id, description, service_id, appointment_id, quantity, unit_price, discount, line_total), payments(id, invoice_id, amount, method, reference, is_refund, note, received_on)"
      )
      .order("issued_on", { ascending: false }),
    db().from("invoice_balances").select("invoice_id, total, received, outstanding"),
  ]);

  if (invoiceResult.error)
    return { ok: false, error: invoiceResult.error.message };
  if (balanceResult.error)
    return { ok: false, error: balanceResult.error.message };

  const balances = new Map(
    ((balanceResult.data ?? []) as BalanceRow[]).map((b) => [b.invoice_id, b])
  );

  return {
    ok: true,
    invoices: ((invoiceResult.data ?? []) as unknown as InvoiceRow[]).map(
      (r) => {
        const balance = balances.get(r.id);
        return {
          id: r.id,
          number: r.number,
          patientId: r.patient_id,
          // The patient's name is not stored on the invoice, and is not
          // copied onto it here either: it is read through the join, so
          // a corrected spelling corrects every invoice at once.
          patientName: r.patients?.full_name ?? "",
          status: r.status,
          currency: r.currency,
          issuedOn: r.issued_on,
          dueOn: r.due_on,
          voidedAt: r.voided_at,
          voidReason: r.void_reason,
          lines: (r.invoice_items ?? []).map((i) => ({
            id: i.id,
            description: i.description,
            serviceId: i.service_id,
            appointmentId: i.appointment_id,
            quantity: money(i.quantity),
            unitPrice: money(i.unit_price),
            discount: money(i.discount),
            lineTotal: money(i.line_total),
          })),
          payments: (r.payments ?? []).map((p) => ({
            id: p.id,
            invoiceId: p.invoice_id,
            amount: money(p.amount),
            method: p.method,
            reference: p.reference,
            isRefund: p.is_refund,
            note: p.note,
            receivedOn: p.received_on,
          })),
          total: money(balance?.total),
          received: money(balance?.received),
          outstanding: money(balance?.outstanding),
        };
      }
    ),
  };
}

export interface InvoiceDraft {
  patientId: string;
  branchId: string;
  dueOn?: string;
  lines: {
    description: string;
    serviceId?: string | null;
    appointmentId?: string | null;
    quantity?: number;
    unitPrice: number;
    discount?: number;
  }[];
}

/**
 * Raises an invoice and its lines.
 *
 * The invoice is inserted first and its lines second, which cannot be
 * one transaction through PostgREST. A failure between them leaves an
 * invoice with no lines -- a zero total, visible on the screen as an
 * empty invoice somebody has to finish. The other order would leave
 * lines belonging to nothing, which nothing would ever show.
 */
export async function createInvoice(
  draft: InvoiceDraft
): Promise<{ ok: true; id: string; number: string } | { ok: false; error: string }> {
  if (!draft.lines.length)
    return { ok: false, error: "an invoice needs at least one line" };

  const { data, error } = await db()
    .from("invoices")
    .insert({
      patient_id: draft.patientId,
      branch_id: draft.branchId,
      status: "issued",
      ...(draft.dueOn ? { due_on: draft.dueOn } : {}),
    })
    // The number is not sent: the database assigns it, because two
    // browsers cannot agree on the next one.
    .select("id, number")
    .single();

  if (error) return { ok: false, error: error.message };
  const invoice = data as { id: string; number: string };

  const { error: lineError } = await db()
    .from("invoice_items")
    .insert(
      draft.lines.map((l) => ({
        invoice_id: invoice.id,
        description: l.description,
        service_id: l.serviceId ?? null,
        appointment_id: l.appointmentId ?? null,
        quantity: l.quantity ?? 1,
        unit_price: l.unitPrice,
        discount: l.discount ?? 0,
      }))
    );

  if (lineError)
    return {
      ok: false,
      error: `invoice ${invoice.number} was raised but its lines were refused: ${lineError.message}`,
    };

  return { ok: true, id: invoice.id, number: invoice.number };
}

/**
 * Takes a payment, then sets the invoice's status from what it is owed.
 *
 * The status is derived rather than chosen: a receptionist should not
 * be able to mark an invoice paid while it is short, and nor should a
 * mistake in this function. It is read back from `invoice_balances`,
 * which has just seen the payment, rather than worked out from the
 * amount that was sent.
 */
export async function recordPayment(payment: {
  invoiceId: string;
  patientId: string;
  amount: number;
  method: PaymentMethod;
  reference?: string | null;
  isRefund?: boolean;
  /** Required for a refund: the database refuses one without it. */
  note?: string | null;
  receivedOn?: string;
}): Promise<{ ok: true; status: InvoiceStatus } | { ok: false; error: string }> {
  const isRefund = payment.isRefund ?? false;
  const amount = isRefund
    ? -Math.abs(payment.amount)
    : Math.abs(payment.amount);

  if (amount === 0) return { ok: false, error: "a payment of nothing" };
  if (isRefund && !payment.note?.trim())
    return { ok: false, error: "a refund has to say why" };

  const { error } = await db().from("payments").insert({
    invoice_id: payment.invoiceId,
    patient_id: payment.patientId,
    amount,
    method: payment.method,
    reference: payment.reference ?? null,
    is_refund: isRefund,
    note: payment.note?.trim() || null,
    ...(payment.receivedOn ? { received_on: payment.receivedOn } : {}),
  });
  if (error) return { ok: false, error: error.message };

  const { data, error: balanceError } = await db()
    .from("invoice_balances")
    .select("total, received, outstanding")
    .eq("invoice_id", payment.invoiceId)
    .single();

  if (balanceError)
    return {
      ok: false,
      error: `the payment was taken, but the invoice's balance could not be read: ${balanceError.message}`,
    };

  const balance = data as { total: string | number; outstanding: string | number };
  const outstanding = money(balance.outstanding);
  const total = money(balance.total);

  // Paid when nothing is left owing, which includes an overpayment:
  // the clinic owes the difference back, and that is a refund, not an
  // unpaid invoice.
  const status: InvoiceStatus =
    outstanding <= 0 ? "paid" : outstanding < total ? "part_paid" : "issued";

  const { error: statusError } = await db()
    .from("invoices")
    .update({ status })
    .eq("id", payment.invoiceId);

  if (statusError)
    return {
      ok: false,
      error: `the payment was taken, but the invoice still reads as unpaid: ${statusError.message}`,
    };

  return { ok: true, status };
}

/**
 * Voids an invoice. It keeps its number and its lines.
 *
 * A reason is required by the database, not just asked for here: an
 * invoice that vanishes without one is the shape of a clinic's books
 * being quietly adjusted.
 */
export async function voidInvoice(
  id: string,
  reason: string
): Promise<{ ok: true } | { ok: false; error: string }> {
  if (!reason.trim())
    return { ok: false, error: "voiding an invoice needs a reason" };

  const { error } = await db()
    .from("invoices")
    .update({
      status: "void",
      voided_at: new Date().toISOString(),
      void_reason: reason.trim(),
    })
    .eq("id", id);

  return error ? { ok: false, error: error.message } : { ok: true };
}
