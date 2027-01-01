"use client";

/**
 * The two screens that have nothing behind them yet.
 *
 * Both could have been filled with convincing sample content -- a few
 * articles about brushing, an assistant that replies from a script --
 * and both would then look finished while being a prop. A patient who
 * asks a scripted assistant about a swollen jaw and gets a confident
 * answer is in a worse position than one who is told to ring the
 * clinic. So each says plainly what is missing and what is missing
 * depends on somebody: Dr. Mariam's own words for one, a chosen model
 * and a key for the other.
 */

import * as React from "react";
import Link from "next/link";
import { useI18n } from "@/components/i18n/locale-context";
import { useClinic } from "./clinic-provider";
import { NotBuiltYet, Tap } from "./ui";

export function LearnScreen() {
  const { t } = useI18n();
  return (
    <div className="space-y-6">
      <h1 className="text-display text-ink">{t("pa.learn.title")}</h1>
      <NotBuiltYet title={t("pa.learn.empty")} body={t("pa.learn.emptyBody")} />
    </div>
  );
}

export function AssistantScreen() {
  const { t } = useI18n();
  const { clinic } = useClinic();
  return (
    <div className="space-y-6">
      <h1 className="text-display text-ink">{t("pa.ai.title")}</h1>
      <NotBuiltYet
        title={t("pa.ai.offline")}
        body={t("pa.ai.offlineBody")}
        action={
          clinic?.phone ? (
            <a href={`tel:${clinic.phone.replace(/\s+/g, "")}`} className="inline-block">
              <Tap size="inline" variant="gold">{t("pa.ai.askInstead")}</Tap>
            </a>
          ) : (
            <Link href="/my/clinic" className="inline-block">
              <Tap size="inline" variant="gold">{t("pa.clinic.contact")}</Tap>
            </Link>
          )
        }
      />
    </div>
  );
}
