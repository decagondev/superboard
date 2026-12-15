import { forwardRef, type HTMLAttributes } from "react";
import { GripVertical } from "lucide-react";

type Props = HTMLAttributes<HTMLButtonElement> & {
  /** Accessible name, e.g. `Move card Fix login`. */
  label: string;
  size?: "sm" | "md";
};

/**
 * The keyboard-focusable drag activator. dnd-kit's `attributes` (role, tabIndex,
 * aria-roledescription, aria-describedby) belong here, NOT on a container that holds other
 * controls: nesting interactive elements inside role="button" makes them unreachable to
 * screen readers. Pointer dragging still works from the whole card via its own listener.
 */
export const DragHandle = forwardRef<HTMLButtonElement, Props>(function DragHandle(
  { label, size = "md", className = "", ...rest },
  ref
) {
  return (
    <button
      ref={ref}
      type="button"
      aria-label={label}
      className={`shrink-0 cursor-grab touch-none rounded text-slate-600 hover:text-slate-300 focus-visible:text-sky-300 ${
        size === "sm" ? "p-0" : "p-0.5"
      } ${className}`}
      {...rest}
    >
      <GripVertical className={size === "sm" ? "h-3 w-3" : "h-4 w-4"} aria-hidden="true" />
    </button>
  );
});
