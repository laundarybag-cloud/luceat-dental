"use client";

import * as React from "react";
import { dbConfigured } from "@/lib/db/client";
import {
  createInvoice,
  listInvoices,
  recordPayment,
  voidInvoice,
  type InvoiceDraft,
  type PaymentMethod,
} from "@/lib/db/billing";
import { invoices as fixtureInvoices, type Invoice } from "@/lib/mock/billing";

/**
 * The clinic's billing, from the database when there is one.
 *
 * The screens were written against a fixture invoice that carries a few
 * things the database does not: a clinician on the invoice, an avatar,
 * an invoice-level discount with a label, a reason-carrying refund. The
 * database puts the discount on each line, records a refund as a
 * negative payment, and does not say which dentist billed the work.
 *
 * None of those are filled in from the fixture. An invoice is what a
 * patient is asked to pay, so a figure on it that nothing in the clinic
 * produced is worse here than anywhere else in this build.
 *
 * The totals come from `invoice_balances` rather than from adding the
 * lines up on screen. The screens' own `totalOf` and `balanceOf` sum
 * what they are given, so the lines and payments handed to them are the
 * real ones and the two agree -- but the figures this store reports for
 * the clinic as a whole are the database's sums, not the browser's.
 */

export interface BillingStore {
  invoices: Invoice[];
  live: boolean;
  loading: boolean;
  error: string | null;
  /** The clinic's own totals, summed by the database. */
  totals: { billed: number; received: number; outstanding: number };
  raise: (draft: InvoiceDraft) => Promise<Result>;
  takePayment: (payment: {
    invoiceId: string;
    patientId: string;
    amount: number;
    method: PaymentMethod;
    reference?: string | null;
    isRefund?: boolean;
    note?: string | null;
    receivedOn?: string;
  }) => Promise<Result>;
  cancel: (id: string, reason: string) => Promise<Result>;
}

type Result = { ok: true } | { ok: false; error: string };

const Ctx = React.createContext<BillingStore | null>(null);

export function useBilling() {
  const value = React.useContext(Ctx);
  if (!value) throw new Error("useBilling must be used inside BillingProvider");
  return value;
}

const notLive: Result = {
  ok: false,
  error: "there is no database connected",
};

export function BillingProvider({ children }: { children: React.ReactNode }) {
  const [rows, setRows] = React.useState<Invoice[]>(
    dbConfigured ? [] : fixtureInvoices
  );
  const [totals, setTotals] = React.useState({
    billed: 0,
    received: 0,
    outstanding: 0,
  });
  const [loading, setLoading] = React.useState(dbConfigured);
  const [error, setError] = React.useState<string | null>(null);

  const reload = React.useCallback(async () => {
    if (!dbConfigured) return;
    const result = await listInvoices();
    if (!result.ok) {
      setError(result.error);
      setLoading(false);
      return;
    }

    setError(null);
    setRows(
      result.invoices.map(
        (i): Invoice => ({
          id: i.id,
          number: i.number,
          patientId: i.patientId,
          patientName: i.patientName,
          // Not stored, so not guessed. The screens fall back to initials.
          patientAvatar: "",
          // The database does not record which clinician billed the
          // work; the lines point at appointments, and those do.
          doctorId: "",
          issued: i.issuedOn,
          due: i.dueOn,
          lines: i.lines.map((l) => ({
            id: l.id,
            description: l.description,
            serviceId: l.serviceId ?? "",
            source: "appointment" as const,
            sourceId: l.appointmentId ?? "",
            sourceLabel: "",
            amount: l.lineTotal,
          })),
          payments: i.payments
            .filter((p) => !p.isRefund)
            .map((p) => ({
              id: p.id,
              date: p.receivedOn,
              amount: p.amount,
              method: p.method,
              reference: p.reference ?? "",
            })),
          // A refund is a negative payment in the database. The screen
          // wants one refund with a reason, and several refunds are
          // shown as the sum they actually are, carrying the reason
          // given with the last of them.
          ...(i.payments.some((p) => p.isRefund)
            ? {
                refund: {
                  date:
                    i.payments.filter((p) => p.isRefund).at(-1)?.receivedOn ??
                    i.issuedOn,
                  amount: Math.abs(
                    i.payments
                      .filter((p) => p.isRefund)
                      .reduce((sum, p) => sum + p.amount, 0)
                  ),
                  reason:
                    i.payments.filter((p) => p.isRefund).at(-1)?.note ?? "",
                },
              }
            : {}),
        })
      )
    );

    setTotals({
      billed: result.invoices.reduce((sum, i) => sum + i.total, 0),
      received: result.invoices.reduce((sum, i) => sum + i.received, 0),
      outstanding: result.invoices.reduce((sum, i) => sum + i.outstanding, 0),
    });
    setLoading(false);
  }, []);

  React.useEffect(() => {
    void reload();
  }, [reload]);

  const after = React.useCallback(
    async (result: Result): Promise<Result> => {
      if (result.ok) await reload();
      return result;
    },
    [reload]
  );

  const value = React.useMemo<BillingStore>(
    () => ({
      invoices: rows,
      live: dbConfigured,
      loading,
      error,
      totals,
      raise: async (draft) => {
        if (!dbConfigured) return notLive;
        const result = await createInvoice(draft);
        return after(result.ok ? { ok: true } : result);
      },
      takePayment: async (payment) => {
        if (!dbConfigured) return notLive;
        const result = await recordPayment(payment);
        return after(result.ok ? { ok: true } : result);
      },
      cancel: async (id, reason) => {
        if (!dbConfigured) return notLive;
        return after(await voidInvoice(id, reason));
      },
    }),
    [rows, loading, error, totals, after]
  );

  return <Ctx.Provider value={value}>{children}</Ctx.Provider>;
}
