import { useEffect } from "react";

const BASE = "TaskFlow";

/** `Sprint board · TaskFlow`. Screen-reader and tab users rely on the title to know where they are. */
export function useDocumentTitle(page: string | null | undefined) {
  useEffect(() => {
    document.title = page ? `${page} · ${BASE}` : `${BASE} — Project & Kanban Workspace`;
  }, [page]);
}
