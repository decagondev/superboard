import { sortByPosition } from "@shared/utils/fractional-index";

export const BOARD_VIEWS = ["board", "list", "calendar"] as const;
export type BoardView = (typeof BOARD_VIEWS)[number];

/** `?view=` value -> view; anything unknown falls back to the board. */
export function parseView(value: string | null | undefined): BoardView {
  return (BOARD_VIEWS as readonly string[]).includes(value ?? "") ? (value as BoardView) : "board";
}

export type Section<
  L extends { id: string; position: number },
  T extends { listId: string; position: number; id: string },
> = {
  list: L;
  tasks: T[];
  doneCount: number;
};

/** Groups tasks under their list (column order), each group in card order. Includes empty lists. */
export function groupIntoSections<
  L extends { id: string; position: number },
  T extends { listId: string; position: number; id: string; isCompleted: boolean },
>(lists: readonly L[], tasks: readonly T[]): Array<Section<L, T>> {
  return sortByPosition(lists).map((list) => {
    const inList = sortByPosition(tasks.filter((t) => t.listId === list.id));
    return { list, tasks: inList, doneCount: inList.filter((t) => t.isCompleted).length };
  });
}
