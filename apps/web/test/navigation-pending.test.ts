import { afterEach, describe, expect, it, vi } from "vitest";

import {
  DEFAULT_NAVIGATION_DELAY_MS,
  resolveNavigationFlags,
  scheduleNavigationPending,
} from "../app/lib/navigation-pending";
import navigationPendingSource from "../app/lib/navigation-pending.ts?raw";
import { resolveSkeletonKind } from "../app/components/route-loading-skeleton";

describe("resolveNavigationFlags: lógica pura de navegación (#32)", () => {
  it("idle y submitting no muestran pending ni skeleton", () => {
    for (const state of ["idle", "submitting"]) {
      const flags = resolveNavigationFlags({
        state,
        targetPathname: "/catalogo",
        formMethod: "POST",
        currentPathname: "/catalogo",
      });
      expect(flags, state).toEqual({
        isNavigating: false,
        isRouteChange: false,
        targetPathname: null,
        showPending: false,
      });

      // Aunque el timer ya hubiera vencido, sin isNavigating no hay showPending.
      const elapsed = resolveNavigationFlags({
        state,
        targetPathname: "/catalogo",
        currentPathname: "/",
        delayElapsed: true,
      });
      expect(elapsed.isNavigating, state).toBe(false);
      expect(elapsed.showPending, state).toBe(false);
    }
  });

  it("loading + GET + ruta distinta: pending y routeChange con target", () => {
    const flags = resolveNavigationFlags({
      state: "loading",
      targetPathname: "/catalogo",
      formMethod: "GET",
      currentPathname: "/",
    });
    expect(flags).toEqual({
      isNavigating: true,
      isRouteChange: true,
      targetPathname: "/catalogo",
      showPending: false,
    });
  });

  it("loading + GET + misma ruta (cambio de query): pending sin routeChange", () => {
    const flags = resolveNavigationFlags({
      state: "loading",
      targetPathname: "/catalogo",
      formMethod: "GET",
      currentPathname: "/catalogo",
    });
    expect(flags.isNavigating).toBe(true);
    expect(flags.isRouteChange).toBe(false);
    expect(flags.targetPathname).toBe("/catalogo");
  });

  it("loading + GET sin formMethod (Link/useNavigate): pending", () => {
    const flags = resolveNavigationFlags({
      state: "loading",
      targetPathname: "/producto/zapato",
      currentPathname: "/catalogo",
    });
    expect(flags.isNavigating).toBe(true);
    expect(flags.isRouteChange).toBe(true);
    expect(flags.targetPathname).toBe("/producto/zapato");
  });

  it("loading + POST en la misma ruta (revalidación): no pending, sin target", () => {
    const flags = resolveNavigationFlags({
      state: "loading",
      targetPathname: "/panel-admin/productos",
      formMethod: "POST",
      currentPathname: "/panel-admin/productos",
    });
    expect(flags).toEqual({
      isNavigating: false,
      isRouteChange: false,
      targetPathname: null,
      showPending: false,
    });
  });

  it("loading + POST que redirige a otra ruta: pending y routeChange", () => {
    const flags = resolveNavigationFlags({
      state: "loading",
      targetPathname: "/panel-admin/productos",
      formMethod: "post",
      currentPathname: "/panel-admin/productos/nuevo",
    });
    expect(flags.isNavigating).toBe(true);
    expect(flags.isRouteChange).toBe(true);
    expect(flags.targetPathname).toBe("/panel-admin/productos");
  });

  it("showPending solo con isNavigating y delay vencido; cambiar de destino no lo reinicia", () => {
    const before = resolveNavigationFlags({
      state: "loading",
      targetPathname: "/catalogo",
      formMethod: "GET",
      currentPathname: "/",
      delayElapsed: false,
    });
    expect(before.showPending).toBe(false);

    const after = resolveNavigationFlags({
      state: "loading",
      targetPathname: "/producto/zapato",
      formMethod: "GET",
      currentPathname: "/",
      delayElapsed: true,
    });
    expect(after.showPending).toBe(true);
    expect(after.targetPathname).toBe("/producto/zapato");
  });
});

describe("anti-flicker de navegación (#32)", () => {
  afterEach(() => {
    vi.useRealTimers();
  });

  it("el delay por defecto es 120 ms", () => {
    expect(DEFAULT_NAVIGATION_DELAY_MS).toBe(120);
  });

  it("una navegación que resuelve antes de 120 ms nunca muestra showPending", () => {
    vi.useFakeTimers();
    const visible: boolean[] = [];
    const cancel = scheduleNavigationPending(true, DEFAULT_NAVIGATION_DELAY_MS, (value) =>
      visible.push(value),
    );

    expect(visible).toEqual([false]);
    vi.advanceTimersByTime(119);
    expect(visible).toEqual([false]);
    cancel();
    vi.advanceTimersByTime(10);
    expect(visible).toEqual([false]);
  });

  it("muestra showPending al cumplirse los 120 ms y limpia al no navegar", () => {
    vi.useFakeTimers();
    const visible: boolean[] = [];
    const cancel = scheduleNavigationPending(true, DEFAULT_NAVIGATION_DELAY_MS, (value) =>
      visible.push(value),
    );
    vi.advanceTimersByTime(120);
    expect(visible).toEqual([false, true]);
    cancel();

    const reset: boolean[] = [];
    const noop = scheduleNavigationPending(false, DEFAULT_NAVIGATION_DELAY_MS, (value) =>
      reset.push(value),
    );
    expect(reset).toEqual([false]);
    noop();
  });

  it("delay <= 0 muestra showPending inmediato", () => {
    const visible: boolean[] = [];
    scheduleNavigationPending(true, 0, (value) => visible.push(value));
    expect(visible).toEqual([true]);
  });

  it("el timer del hook depende solo de isNavigating/delay y es SSR-safe (sin window/matchMedia)", () => {
    expect(navigationPendingSource).toContain("}, [flags.isNavigating, delayMs]);");
    expect(navigationPendingSource).not.toContain("window.");
    expect(navigationPendingSource).not.toContain("matchMedia(");
    expect(navigationPendingSource).toContain("useState(false)");
    expect(navigationPendingSource).toContain("useEffect");
  });
});

describe("resolveSkeletonKind (#32)", () => {
  it("mapea catálogo y producto", () => {
    expect(resolveSkeletonKind("/catalogo")).toBe("catalog");
    expect(resolveSkeletonKind("/catalogo/")).toBe("catalog");
    expect(resolveSkeletonKind("/producto/zapatos-rojos")).toBe("product");
    expect(resolveSkeletonKind("/producto/zapatos-rojos/")).toBe("product");
  });

  it("mapea rutas del panel-admin", () => {
    expect(resolveSkeletonKind("/panel-admin")).toBe("panel-dashboard");
    expect(resolveSkeletonKind("/panel-admin/")).toBe("panel-dashboard");
    expect(resolveSkeletonKind("/panel-admin/productos")).toBe("panel-list");
    expect(resolveSkeletonKind("/panel-admin/productos/")).toBe("panel-list");
    expect(resolveSkeletonKind("/panel-admin/productos/nuevo")).toBe("panel-form");
    expect(resolveSkeletonKind("/panel-admin/productos/prod-1")).toBe("panel-form");
    expect(resolveSkeletonKind("/panel-admin/settings")).toBe("panel-form");
    expect(resolveSkeletonKind("/panel-admin/categorias")).toBe("panel-list");
    expect(resolveSkeletonKind("/panel-admin/hero")).toBe("panel-list");
    expect(resolveSkeletonKind("/panel-admin/enlaces")).toBe("panel-list");
  });

  it("cae a genérico para rutas desconocidas o incompletas", () => {
    expect(resolveSkeletonKind("/")).toBe("generic");
    expect(resolveSkeletonKind("/producto/")).toBe("generic");
    expect(resolveSkeletonKind("/producto")).toBe("generic");
    expect(resolveSkeletonKind("/panel-admin/desconocido")).toBe("generic");
    expect(resolveSkeletonKind("/otra-cosa")).toBe("generic");
  });
});
