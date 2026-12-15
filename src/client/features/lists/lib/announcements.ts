import type { Announcements } from "@dnd-kit/core";

/** Plain-language lookups so announcements say "card Fix login", never an opaque id. */
export type DragLookup = {
  /** e.g. `card Fix login`, `list To Do`, `task Fix login`. */
  describeActive: (id: string) => string | null;
  /** e.g. `To Do, position 2 of 4`. */
  describeOver: (activeId: string, overId: string) => string | null;
};

export const SCREEN_READER_INSTRUCTIONS = {
  draggable:
    "To pick up an item, focus its Move button and press Space or Enter. Use the arrow keys to move it, Space or Enter to drop it, and Escape to cancel.",
};

/** dnd-kit live-region announcements (read out by screen readers during keyboard dragging). */
export function buildAnnouncements(lookup: DragLookup): Announcements {
  const what = (id: string | number) => lookup.describeActive(String(id)) ?? "item";
  return {
    onDragStart: ({ active }) => `Picked up ${what(active.id)}.`,
    onDragOver: ({ active, over }) => {
      if (!over) return `${cap(what(active.id))} is not over a drop target.`;
      const target = lookup.describeOver(String(active.id), String(over.id));
      return target ? `${cap(what(active.id))} is over ${target}.` : undefined;
    },
    onDragEnd: ({ active, over }) => {
      if (!over) return `Dropped ${what(active.id)}. Nothing changed.`;
      const target = lookup.describeOver(String(active.id), String(over.id));
      return target ? `Dropped ${what(active.id)} on ${target}.` : `Dropped ${what(active.id)}.`;
    },
    onDragCancel: ({ active }) => `Move cancelled. ${cap(what(active.id))} stays where it was.`,
  };
}

const cap = (s: string) => s.charAt(0).toUpperCase() + s.slice(1);

type Titled = { id: string; title: string };
type PlacedTask = { id: string; title: string; listId: string; position: number };

/** Board view: cards and columns. `COLUMN`/`LIST` prefixes mirror the ids used by ListColumn. */
export function boardLookup(
  lists: readonly (Titled & { position: number })[],
  tasks: readonly PlacedTask[],
  prefixes: { column: string; listDrop: string }
): DragLookup {
  const orderedLists = [...lists].sort((a, b) => a.position - b.position);
  const listTitle = (id: string) => lists.find((l) => l.id === id)?.title ?? "a list";
  const inList = (listId: string) =>
    tasks.filter((t) => t.listId === listId).sort((a, b) => a.position - b.position);

  return {
    describeActive: (id) => {
      if (id.startsWith(prefixes.column)) return `list ${listTitle(id.slice(prefixes.column.length))}`;
      const t = tasks.find((x) => x.id === id);
      return t ? `card ${t.title}` : null;
    },
    describeOver: (activeId, overId) => {
      if (overId.startsWith(prefixes.column)) {
        const i = orderedLists.findIndex((l) => l.id === overId.slice(prefixes.column.length));
        return i === -1 ? null : `position ${i + 1} of ${orderedLists.length}`;
      }
      if (overId.startsWith(prefixes.listDrop)) return `the end of ${listTitle(overId.slice(prefixes.listDrop.length))}`;
      const over = tasks.find((t) => t.id === overId);
      if (!over || activeId === overId) return null;
      const siblings = inList(over.listId);
      return `${listTitle(over.listId)}, position ${siblings.findIndex((t) => t.id === overId) + 1} of ${siblings.length}`;
    },
  };
}

/** Calendar view: describes the day under the dragged task. */
export function calendarLookup(tasks: readonly { id: string; title: string }[], dayPrefix: string): DragLookup {
  return {
    describeActive: (id) => {
      const t = tasks.find((x) => x.id === id);
      return t ? `task ${t.title}` : null;
    },
    describeOver: (_activeId, overId) => {
      if (!overId.startsWith(dayPrefix)) return null;
      const key = overId.slice(dayPrefix.length);
      if (key === "none") return "the no due date area";
      const d = new Date(`${key}T00:00:00.000Z`);
      if (Number.isNaN(d.getTime())) return null;
      return d.toLocaleDateString("en-US", { weekday: "long", month: "long", day: "numeric", timeZone: "UTC" });
    },
  };
}
