import type { MessageKey } from "./i18n";

/**
 * Dental chart domain model.
 *
 * Teeth use FDI two-digit notation (ISO 3950), the international standard:
 * the first digit is the quadrant (1 upper-right … 4 lower-left, clockwise
 * from the patient's perspective) and the second is the tooth, 1 at the
 * midline out to 8 at the third molar.
 */

export type ToothCondition =
  | "healthy"
  | "caries"
  | "filled"
  | "crown"
  | "root_canal"
  | "implant"
  | "missing"
  | "planned";

export interface ToothRecord {
  fdi: number;
  condition: ToothCondition;
  note?: string;
  /** ISO date the condition was last recorded. */
  updated?: string;
}

export const QUADRANTS: {
  id: number;
  labelKey: MessageKey;
  teeth: number[];
}[] = [
  { id: 1, labelKey: "quadrant.upperRight", teeth: [18, 17, 16, 15, 14, 13, 12, 11] },
  { id: 2, labelKey: "quadrant.upperLeft", teeth: [21, 22, 23, 24, 25, 26, 27, 28] },
  { id: 4, labelKey: "quadrant.lowerRight", teeth: [48, 47, 46, 45, 44, 43, 42, 41] },
  { id: 3, labelKey: "quadrant.lowerLeft", teeth: [31, 32, 33, 34, 35, 36, 37, 38] },
];

export const ALL_TEETH = QUADRANTS.flatMap((q) => q.teeth);

/** Anatomical name, derived from the FDI position digit. */
/** The message key for a tooth's name, from its FDI position. */
export function toothNameKey(fdi: number): MessageKey {
  const pos = fdi % 10;
  const keys: MessageKey[] = [
    "tooth.centralIncisor",
    "tooth.lateralIncisor",
    "tooth.canine",
    "tooth.firstPremolar",
    "tooth.secondPremolar",
    "tooth.firstMolar",
    "tooth.secondMolar",
    "tooth.thirdMolar",
  ];
  return keys[pos - 1] ?? "tooth.generic";
}

export const CONDITION_META: Record<
  ToothCondition,
  {
    labelKey: MessageKey;
    shortKey: MessageKey;
    swatch: string;
    chip: string;
    descriptionKey: MessageKey;
  }
> = {
  healthy: {
    labelKey: "tooth.healthy",
    shortKey: "tooth.healthy",
    swatch: "bg-surface border-line-strong",
    chip: "bg-surface-sunken text-ink-soft",
    descriptionKey: "tooth.healthyDesc",
  },
  caries: {
    labelKey: "tooth.caries",
    shortKey: "tooth.caries",
    swatch: "bg-status-cancelled/80 border-status-cancelled",
    chip: "bg-status-cancelled-bg text-status-cancelled",
    descriptionKey: "tooth.cariesDesc",
  },
  filled: {
    labelKey: "tooth.filled",
    shortKey: "tooth.filled",
    swatch: "bg-status-checkedin/70 border-status-checkedin",
    chip: "bg-status-checkedin-bg text-status-checkedin",
    descriptionKey: "tooth.filledDesc",
  },
  crown: {
    labelKey: "tooth.crown",
    shortKey: "tooth.crown",
    swatch: "bg-gold-300 border-gold-500",
    chip: "bg-gold-100 text-gold-600",
    descriptionKey: "tooth.crownDesc",
  },
  root_canal: {
    labelKey: "tooth.rootCanal",
    shortKey: "tooth.rootCanal",
    swatch: "bg-status-progress/70 border-status-progress",
    chip: "bg-status-progress-bg text-status-progress",
    descriptionKey: "tooth.rootCanalDesc",
  },
  implant: {
    labelKey: "tooth.implant",
    shortKey: "tooth.implant",
    swatch: "bg-forest-500 border-forest-700",
    chip: "bg-forest-50 text-forest-700",
    descriptionKey: "tooth.implantDesc",
  },
  missing: {
    labelKey: "tooth.missing",
    shortKey: "tooth.missing",
    swatch: "bg-surface-sunken border-line-strong",
    chip: "bg-status-noshow-bg text-status-noshow",
    descriptionKey: "tooth.missingDesc",
  },
  planned: {
    labelKey: "tooth.planned",
    shortKey: "tooth.plannedShort",
    swatch: "bg-status-pending/70 border-status-pending",
    chip: "bg-status-pending-bg text-status-pending",
    descriptionKey: "tooth.plannedDesc",
  },
};

export const CONDITION_ORDER: ToothCondition[] = [
  "healthy",
  "caries",
  "filled",
  "crown",
  "root_canal",
  "implant",
  "planned",
  "missing",
];
