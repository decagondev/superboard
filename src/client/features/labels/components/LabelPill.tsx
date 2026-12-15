import type { LabelItem } from "../hooks/useLabels";

/** Colour-coded pill: tinted background + coloured text keeps contrast on the dark theme. */
export function LabelPill({ label, compact = false }: { label: LabelItem; compact?: boolean }) {
  return (
    <span
      data-testid="label-pill"
      title={label.name}
      style={{
        backgroundColor: `${label.color}33`,
        color: label.color,
        borderColor: `${label.color}66`,
      }}
      className={`inline-block max-w-full truncate rounded-full border font-medium ${
        compact ? "px-1.5 py-0 text-[10px]" : "px-2 py-0.5 text-xs"
      }`}
    >
      {label.name}
    </span>
  );
}
