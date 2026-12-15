// @vitest-environment jsdom
import "@/test-utils/setup-dom";
import type { ReactNode } from "react";
import { beforeEach, describe, expect, it, vi } from "vitest";
import { renderHook, waitFor, act } from "@testing-library/react";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { useChangePassword, useRevokeOtherSessions, useRevokeSession, useSessions, useUpdateName } from "./hooks";

const client = {
  listSessions: vi.fn(),
  updateUser: vi.fn(),
  changePassword: vi.fn(),
  revokeOtherSessions: vi.fn(),
  revokeSession: vi.fn(),
};
vi.mock("@/lib/auth", () => ({ authClient: new Proxy({}, { get: (_t, k: string) => (client as Record<string, unknown>)[k] }) }));

function wrapper() {
  const qc = new QueryClient({ defaultOptions: { queries: { retry: false }, mutations: { retry: false } } });
  const invalidate = vi.spyOn(qc, "invalidateQueries");
  const Wrapper = ({ children }: { children: ReactNode }) => <QueryClientProvider client={qc}>{children}</QueryClientProvider>;
  return { Wrapper, invalidate };
}

beforeEach(() => {
  for (const fn of Object.values(client)) fn.mockReset().mockResolvedValue({ data: {}, error: null });
});

describe("account hooks", () => {
  it("changing the password always signs out every other device", async () => {
    const { Wrapper } = wrapper();
    const { result } = renderHook(() => useChangePassword(), { wrapper: Wrapper });
    await act(() => result.current.mutateAsync({ currentPassword: "old-password", newPassword: "Long-enough-1" }));
    expect(client.changePassword).toHaveBeenCalledWith({ currentPassword: "old-password", newPassword: "Long-enough-1", revokeOtherSessions: true });
  });

  it("surfaces the server's message when a call fails, and a fallback when it gives none", async () => {
    const { Wrapper } = wrapper();
    client.changePassword.mockResolvedValueOnce({ data: null, error: { message: "Invalid password", status: 400 } });
    const { result } = renderHook(() => useChangePassword(), { wrapper: Wrapper });
    await act(async () => {
      await expect(result.current.mutateAsync({ currentPassword: "x", newPassword: "y" })).rejects.toThrow("Invalid password");
    });
    client.updateUser.mockResolvedValueOnce({ data: null, error: { status: 500 } });
    const name = renderHook(() => useUpdateName(), { wrapper: Wrapper });
    await act(async () => {
      await expect(name.result.current.mutateAsync("Ada")).rejects.toThrow("Could not save your name");
    });
  });

  it("saves the name, and ends other sessions or one session by token, refreshing the list each time", async () => {
    const { Wrapper, invalidate } = wrapper();
    const name = renderHook(() => useUpdateName(), { wrapper: Wrapper });
    await act(() => name.result.current.mutateAsync("Ada King"));
    expect(client.updateUser).toHaveBeenCalledWith({ name: "Ada King" });

    const others = renderHook(() => useRevokeOtherSessions(), { wrapper: Wrapper });
    await act(() => others.result.current.mutateAsync());
    expect(client.revokeOtherSessions).toHaveBeenCalled();
    const one = renderHook(() => useRevokeSession(), { wrapper: Wrapper });
    await act(() => one.result.current.mutateAsync("tok-1"));
    expect(client.revokeSession).toHaveBeenCalledWith({ token: "tok-1" });
    expect(invalidate).toHaveBeenCalledWith({ queryKey: ["account", "sessions"] });
    expect(invalidate).toHaveBeenCalledTimes(2);
  });

  it("loads the session list, and an error from the server becomes a query error", async () => {
    const { Wrapper } = wrapper();
    client.listSessions.mockResolvedValueOnce({ data: [{ id: "s1", token: "t" }], error: null });
    const ok = renderHook(() => useSessions(), { wrapper: Wrapper });
    await waitFor(() => expect(ok.result.current.data).toEqual([{ id: "s1", token: "t" }]));
    client.listSessions.mockResolvedValueOnce({ data: null, error: { message: "Nope" } });
    const { Wrapper: Second } = wrapper();
    const bad = renderHook(() => useSessions(), { wrapper: Second });
    await waitFor(() => expect(bad.result.current.isError).toBe(true));
    expect((bad.result.current.error as Error).message).toBe("Nope");
  });
});
