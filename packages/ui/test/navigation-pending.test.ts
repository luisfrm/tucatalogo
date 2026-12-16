import { readFileSync } from "node:fs";
import { join } from "node:path";

import { afterEach, describe, expect, it, vi } from "vitest";

import {
  DEFAULT_NAVIGATION_DELAY_MS,
  resolveNavigationFlags,
  resolveNavigationPendingView,
  scheduleNavigationPending,
  type NavigationFlags,
} from "../src/navigation-pending";

const source = readFileSync(join(__dirname, "../src/navigation-pending.tsx"), "utf8");

describe("useNavigationPending (contrato del hook compartido)", () => {
  it("es SSR-safe: estado inicial false, useEffect y sin window/matchMedia", () => {
    expect(source).toContain("}, [flags.isNavigating, delayMs]);");
    expect(source).toContain("useState(false)");
    expect(source).toContain("useEffect");
    expect(source).not.toContain("window.");
    expect(source).not.toContain("matchMedia(");
  });

  it("usa el delay anti-flicker compartido de 120 ms", () => {
    expect(DEFAULT_NAVIGATION_DELAY_MS).toBe(120);
    expect(source).toContain("DEFAULT_NAVIGATION_DELAY_MS");
  });

  it("resolveNavigationPendingView centro el skeleton solo en cross-route vencido", () => {
    const flags: NavigationFlags = {
      isNavigating: true,
      isRouteChange: true,
      targetPathname: "/registro",
      showPending: true,
    };
    expect(resolveNavigationPendingView(flags)).toEqual({
      showPending: true,
      showRouteSkeleton: true,
      targetPathname: "/registro",
    });
    expect(resolveNavigationPendingView(null)).toEqual({
      showPending: false,
      showRouteSkeleton: false,
      targetPathname: null,
    });
  });
});

describe("anti-flicker y corte del pending al acabar en ErrorBoundary", () => {
  afterEach(() => {
    vi.useRealTimers();
  });

  it("una navegación de <120 ms no enciende pending; una de 120 ms sí", () => {
    vi.useFakeTimers();
    const fast: boolean[] = [];
    const cancelFast = scheduleNavigationPending(true, 120, (value) => fast.push(value));
    vi.advanceTimersByTime(119);
    cancelFast();
    vi.advanceTimersByTime(10);
    expect(fast).toEqual([false]);

    const slow: boolean[] = [];
    const cancelSlow = scheduleNavigationPending(true, 120, (value) => slow.push(value));
    vi.advanceTimersByTime(120);
    expect(slow).toEqual([false, true]);
    cancelSlow();
  });

  it("cuando el state vuelve a idle (ErrorBoundary) el pending se apaga y no queda timer", () => {
    vi.useFakeTimers();
    const visible: boolean[] = [];
    const cancel = scheduleNavigationPending(true, 120, (value) => visible.push(value));
    vi.advanceTimersByTime(120);
    expect(visible).toEqual([false, true]);

    const afterError = resolveNavigationFlags({
      state: "idle",
      targetPathname: null,
      delayElapsed: true,
      currentPathname: "/",
    });
    expect(afterError.isNavigating).toBe(false);
    expect(afterError.showPending).toBe(false);

    cancel();
    scheduleNavigationPending(afterError.isNavigating, 120, (value) => visible.push(value));
    expect(visible).toEqual([false, true, false]);
    vi.advanceTimersByTime(500);
    expect(visible).toEqual([false, true, false]);
  });
});
