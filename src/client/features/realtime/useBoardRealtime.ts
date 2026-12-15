import { useEffect, useRef, useState } from "react";
import { useQueryClient } from "@tanstack/react-query";
import {
  createInvalidationBatcher,
  createRealtimeConnection,
  scopeToQueryKeys,
  type ConnectionStatus,
} from "./realtime";

/**
 * Keeps a board's TanStack Query caches fresh by listening to its BoardRoom. Events are only
 * "something changed" hints; the actual data always comes from the normal API. Returns the
 * connection status and how many people currently have the board open.
 */
export function useBoardRealtime(boardId: string, workspaceId: string | null) {
  const queryClient = useQueryClient();
  const [status, setStatus] = useState<ConnectionStatus>("connecting");
  const [online, setOnline] = useState(0);
  const workspaceRef = useRef(workspaceId);
  workspaceRef.current = workspaceId;

  useEffect(() => {
    if (typeof WebSocket === "undefined") return;

    const batcher = createInvalidationBatcher({
      isBusy: () => queryClient.isMutating() > 0,
      flush: (keys) => {
        for (const queryKey of keys) void queryClient.invalidateQueries({ queryKey });
      },
    });

    const proto = window.location.protocol === "https:" ? "wss:" : "ws:";
    const connection = createRealtimeConnection({
      url: `${proto}//${window.location.host}/api/boards/${encodeURIComponent(boardId)}/ws`,
      createSocket: (url) => new WebSocket(url) as unknown as ReturnType<Parameters<typeof createRealtimeConnection>[0]["createSocket"]>,
      onStatus: setStatus,
      onOpen: (isReconnect) => {
        // Events may have been missed while offline, so resync everything for this board.
        if (isReconnect) {
          for (const scope of ["tasks", "lists", "labels"] as const) {
            batcher.add(scopeToQueryKeys({ v: 1, type: "invalidate", scope }, { boardId, workspaceId: workspaceRef.current }));
          }
        }
      },
      onEvent: (event) => {
        if (event.type === "presence") setOnline(event.count);
        else if (event.type === "kick") setOnline(0);
        else if (event.type === "invalidate") {
          batcher.add(scopeToQueryKeys(event, { boardId, workspaceId: workspaceRef.current }));
        }
      },
    });
    connection.connect();

    return () => {
      batcher.dispose();
      connection.close();
    };
  }, [boardId, queryClient]);

  return { status, online };
}
