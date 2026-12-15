import { useEffect } from "react";

const BASE = "Superboard";

/** `Sprint board · Superboard`. Screen-reader and tab users rely on the title to know where they are. */
export function useDocumentTitle(page: string | null | undefined) {
  useEffect(() => {
    document.title = page ? `${page} · ${BASE}` : `${BASE} — Project & Kanban Workspace`;
  }, [page]);
}
