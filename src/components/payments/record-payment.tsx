"use client";

import * as React from "react";
import { AlertTriangle, CheckCircle2, Undo2, Wallet } from "lucide-react";
import {
  balanceOf,
  totalOf,
  type Invoice,
  type PaymentMethod,
} from "@/lib/mock/billing";
import { TODAY } from "@/lib/mock/schedule";
import { cn } from "@/lib/utils";
import { Dialog, DialogContent } from "@/components/ui/overlay";
import { Field, Input, Select, Textarea } from "@/components/ui/field";
import { Button } from "@/components/ui/button";
import { PAYMENT_METHOD_LABEL } from "@/lib/mock/billing";
import { useToast } from "@/components/ui/toast";
import { useI18n } from "@/components/i18n/locale-context";

const METHODS: PaymentMethod[] = [
  "card",
  "card",
  "bank_transfer",
  "cash",
  "insurance",
];

/**
 * Takes a payment against an invoice.
 *
 * The one rule worth enforcing in the UI: you cannot receive more than is
 * owed. Overpayment is a credit note, not a payment, and silently accepting
 * it would put the ledger out by the difference.
 */
export function RecordPaymentDialog({
  invoice,
  onOpenChange,
  onRecorded,
}: {
  invoice: Invoice | null;
  onOpenChange: (open: boolean) => void;
  /**
   * Reports whether the payment was actually taken. It used to return
   * nothing, so this dialog announced "amount received" and closed
   * whatever the database had said -- and against a read-only table it
   * would have told the clinic money was banked that never was.
   */
  onRecorded: (
    amount: number,
    method: PaymentMethod,
    date: string
  ) => Promise<{ ok: boolean }>;
}) {
  const { t, fmt } = useI18n();
  const toast = useToast();
  const balance = invoice ? balanceOf(invoice) : 0;
  const [amount, setAmount] = React.useState("");
  const [method, setMethod] = React.useState<PaymentMethod>("card");
  const [date, setDate] = React.useState(TODAY);
  const [touched, setTouched] = React.useState(false);

  React.useEffect(() => {
    if (!invoice) return;
    setAmount(String(balanceOf(invoice)));
    setMethod("card");
    setDate(TODAY);
    setTouched(false);
  }, [invoice]);

  const [taking, setTaking] = React.useState(false);
  const value = Number(amount);
  const invalid =
    amount.trim() === "" || Number.isNaN(value) || value <= 0;
  const overpaid = !invalid && value > balance;
  const blocked = invalid || overpaid;
  const remainingAfter = Math.max(0, balance - (invalid ? 0 : value));

  if (!invoice) return null;

  /**
   * Takes the payment and only then says so.
   *
   * The success toast and the close both wait for the result. A
   * refusal leaves the dialog open with the amount still in it, so the
   * clinic can see what happened and try again, rather than being told
   * the money is in and finding the balance unchanged.
   */
  const take = async () => {
    setTouched(true);
    if (blocked || taking) return;
    setTaking(true);
    const result = await onRecorded(value, method, date);
    setTaking(false);
    if (!result.ok) return;
    toast({
      tone: "success",
      title: t("toast.amountReceived", { amount: fmt.moneyPrecise(value) }),
      detail: t("toast.paymentRecordedDetail", {
        invoice: invoice?.number ?? "",
        method: t(PAYMENT_METHOD_LABEL[method]),
      }),
    });
    onOpenChange(false);
  };

  return (
    <Dialog open={!!invoice} onOpenChange={onOpenChange}>
      <DialogContent
        title={t("pay.recordTitle", { invoice: invoice.number })}
        description={t("pay.recordDesc", {
          patient: invoice.patientName,
          amount: fmt.moneyPrecise(balance),
        })}
        footer={
          <>
            <Button variant="ghost" onClick={() => onOpenChange(false)}>
              {t("common.cancel")}
            </Button>
            <Button
              variant="primary"
              disabled={blocked || taking}
              onClick={() => void take()}
            >
              <Wallet />
              {t("pay.recordPayment")}
            </Button>
          </>
        }
      >
        <div className="space-y-4">
          <div className="grid gap-4 sm:grid-cols-3">
            <Field
              label={t("pay.amount")}
              required
              htmlFor="pay-amount"
              error={
                touched && invalid
                  ? t("v.amountAboveZero")
                  : overpaid
                    ? t("pay.overBalance", { amount: fmt.moneyPrecise(balance) })
                    : undefined
              }
            >
              <Input
                id="pay-amount"
                type="number"
                min={0}
                step={5}
                value={amount}
                onChange={(e) => setAmount(e.target.value)}
                invalid={(touched && invalid) || overpaid}
              />
            </Field>
            <Field label={t("pay.method")}>
              <Select
                value={method}
                onValueChange={(v) => setMethod(v as PaymentMethod)}
                ariaLabel={t("aria.paymentMethod")}
                options={METHODS.map((m) => ({
                  value: m,
                  label: t(PAYMENT_METHOD_LABEL[m]),
                }))}
              />
            </Field>
            <Field label={t("pay.dateReceived")} htmlFor="pay-date">
              <Input
                id="pay-date"
                type="date"
                value={date}
                onChange={(e) => setDate(e.target.value)}
              />
            </Field>
          </div>

          <div className="flex flex-wrap gap-1.5">
            {[balance, Math.round(balance / 2)]
              .filter((v, i, a) => v > 0 && a.indexOf(v) === i)
              .map((v) => (
                <button
                  key={v}
                  onClick={() => setAmount(String(v))}
                  className="rounded-full border border-line bg-surface px-2.5 py-1 text-[0.75rem] font-medium tabular-nums text-ink-soft transition-colors hover:border-forest-300 hover:text-forest-700"
                >
                  {v === balance
                    ? t("pay.fullBalance", { amount: fmt.money(v) })
                    : t("pay.halfBalance", { amount: fmt.money(v) })}
                </button>
              ))}
          </div>

          {overpaid ? (
            <p className="flex items-start gap-2 rounded-field border border-status-cancelled/30 bg-status-cancelled-bg/60 px-3 py-2.5 text-small font-medium text-status-cancelled">
              <AlertTriangle className="mt-px size-4 shrink-0" />
              {t("pay.overpaymentCreditNote")}
            </p>
          ) : (
            !invalid && (
              <p
                className={cn(
                  "flex items-start gap-2 rounded-field border px-3 py-2.5 text-small",
                  remainingAfter === 0
                    ? "border-status-completed/25 bg-status-completed-bg/60 text-status-completed"
                    : "border-line bg-canvas text-ink-soft"
                )}
              >
                <CheckCircle2 className="mt-px size-4 shrink-0" />
                {remainingAfter === 0
                  ? t("hint.settlesInFull")
                  : t("pay.willRemainOutstanding", {
                      amount: fmt.moneyPrecise(remainingAfter),
                    })}
              </p>
            )
          )}
        </div>
      </DialogContent>
    </Dialog>
  );
}

/** Refund confirmation, stating what it does to the figures. */
export function RefundDialog({
  invoice,
  onOpenChange,
  onRefunded,
}: {
  invoice: Invoice | null;
  onOpenChange: (open: boolean) => void;
  onRefunded: (amount: number, reason: string) => Promise<{ ok: boolean }>;
}) {
  const { t, fmt } = useI18n();
  const toast = useToast();
  const [reason, setReason] = React.useState("");
  const [giving, setGiving] = React.useState(false);

  React.useEffect(() => {
    if (invoice) setReason("");
  }, [invoice]);

  if (!invoice) return null;
  const paid = invoice.payments.reduce((s, p) => s + p.amount, 0);

  const give = async () => {
    if (!reason.trim() || paid <= 0 || giving) return;
    setGiving(true);
    const result = await onRefunded(paid, reason.trim());
    setGiving(false);
    if (!result.ok) return;
    toast({
      tone: "info",
      title: t("pay.refundRecorded"),
      detail: t("pay.refundBody"),
    });
    onOpenChange(false);
  };

  return (
    <Dialog open={!!invoice} onOpenChange={onOpenChange}>
      <DialogContent
        title={t("pay.refundTitle", { invoice: invoice.number })}
        description={t("pay.refundDesc", {
          patient: invoice.patientName,
          amount: fmt.moneyPrecise(paid),
        })}
        footer={
          <>
            <Button variant="ghost" onClick={() => onOpenChange(false)}>
              {t("common.cancel")}
            </Button>
            <Button
              variant="danger"
              disabled={!reason.trim() || paid <= 0 || giving}
              onClick={() => void give()}
            >
              <Undo2 />
              {t("pay.refundAmount", { amount: fmt.money(paid) })}
            </Button>
          </>
        }
      >
        <div className="space-y-3">
          {paid <= 0 ? (
            <p className="flex items-start gap-2 rounded-field border border-status-pending/30 bg-status-pending-bg/60 px-3 py-2.5 text-small text-status-pending">
              <AlertTriangle className="mt-px size-4 shrink-0" />
              {t("pay.nothingToRefund")}
            </p>
          ) : (
            <p className="text-small text-ink-soft">
              {t("pay.refundExplainer", {
                total: fmt.moneyPrecise(totalOf(invoice)),
                amount: fmt.moneyPrecise(paid),
              })}
            </p>
          )}
          <Field label={t("pay.reason")} required hint={t("pay.statementHint")}>
            <Textarea
              value={reason}
              onChange={(e) => setReason(e.target.value)}
              placeholder={t("pay.reasonPlaceholder")}
            />
          </Field>
        </div>
      </DialogContent>
    </Dialog>
  );
}
