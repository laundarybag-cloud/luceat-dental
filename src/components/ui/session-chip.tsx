"use client";

import { useI18n } from "@/components/i18n/locale-context";

/**
 * Marks a row the demo added or edited in this session, so a screen never
 * presents session state as though the backend had stored it.
 */
export function SessionChip({
  added,
  edited,
}: {
  added?: boolean;
  edited?: boolean;
}) {
  const { t } = useI18n();
  if (!added && !edited) return null;
  return (
    <span className="shrink-0 rounded-full bg-forest-50 px-1.5 py-0.5 text-[0.6875rem] font-medium leading-4 text-forest-700">
      {t(added ? "common.addedNow" : "common.editedNow")}
    </span>
  );
}
