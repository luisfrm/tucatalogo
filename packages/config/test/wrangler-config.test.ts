import { readFileSync } from "node:fs";
import { join } from "node:path";

import { describe, expect, it } from "vitest";

import {
  REPO_ROOT,
  checkAllWorkerConfigs,
  checkWorkerConfig,
  loadWorkerConfig,
  type WorkerConfig,
} from "../scripts/worker-config.mjs";

describe("A1: hosts de los workers", () => {
  it("todas las apps cumplen workers_dev/preview_urls/routes", () => {
    for (const result of checkAllWorkerConfigs()) {
      expect(result.errors, result.app).toEqual([]);
    }
  });

  it("el api no puede declarar routes", () => {
    const api = loadWorkerConfig("api");
    const withRoutes: WorkerConfig = {
      ...api,
      routes: [{ pattern: "api.tucatalogo.live/*" }],
    };

    expect(checkWorkerConfig("api", withRoutes)).toContain(
      "top-level no puede declarar routes (A1)",
    );

    const envWithRoutes: WorkerConfig = {
      ...api,
      env: {
        ...api.env,
        dev: { ...api.env?.dev, routes: [{ pattern: "api-dev.tucatalogo.live/*" }] },
      },
    };

    expect(checkWorkerConfig("api", envWithRoutes).join("\n")).toContain(
      "env.dev no puede declarar routes (A1)",
    );
  });

  it("el api exige workers_dev=false en top-level, dev y prod", () => {
    const api = loadWorkerConfig("api");

    expect(
      checkWorkerConfig("api", { ...api, workers_dev: true }).join("\n"),
    ).toContain("top-level.workers_dev debe ser false");

    const devOpen: WorkerConfig = {
      ...api,
      env: { ...api.env, dev: { ...api.env?.dev, workers_dev: true } },
    };
    expect(checkWorkerConfig("api", devOpen).join("\n")).toContain(
      "env.dev.workers_dev debe ser false",
    );
  });

  it("los frontends no exponen prod en workers.dev ni con preview URLs", () => {
    for (const app of ["web", "commercial", "console"]) {
      const config = loadWorkerConfig(app);

      const prodOpen: WorkerConfig = {
        ...config,
        env: {
          ...config.env,
          prod: { ...config.env?.prod, workers_dev: true },
        },
      };
      expect(checkWorkerConfig(app, prodOpen).join("\n")).toContain(
        "env.prod.workers_dev debe ser false",
      );

      const previewOpen: WorkerConfig = {
        ...config,
        env: {
          ...config.env,
          prod: { ...config.env?.prod, preview_urls: true },
        },
      };
      expect(checkWorkerConfig(app, previewOpen).join("\n")).toContain(
        "env.prod.preview_urls debe ser false",
      );
    }
  });

  it("dev mantiene workers_dev=true y preview_urls=false", () => {
    const web = loadWorkerConfig("web");
    const devBroken: WorkerConfig = {
      ...web,
      env: {
        ...web.env,
        dev: { ...web.env?.dev, workers_dev: false, preview_urls: true },
      },
    };

    const errors = checkWorkerConfig("web", devBroken).join("\n");
    expect(errors).toContain("env.dev.workers_dev debe ser true");
    expect(errors).toContain("env.dev.preview_urls debe ser false");
  });
});

describe("B9: Turnstile en commercial", () => {
  it("solo local puede usar el modo test", () => {
    const commercial = loadWorkerConfig("commercial");

    expect(commercial.env?.dev?.vars?.TURNSTILE_MODE).toBe("enabled");
    expect(commercial.env?.prod?.vars?.TURNSTILE_MODE).toBe("enabled");
  });

  it("dev sigue con placeholder y prod lleva la site key pública real", () => {
    const commercial = loadWorkerConfig("commercial");

    expect(commercial.env?.dev?.vars?.TURNSTILE_SITE_KEY).toBe(
      "REPLACE_ME_DEV_TURNSTILE_SITE_KEY",
    );

    // La site key de Turnstile es pública: el valor canónico vive en
    // `wrangler.jsonc` (env.prod), nunca en GitHub. prod ya no admite placeholders.
    const prodSiteKey = commercial.env?.prod?.vars?.TURNSTILE_SITE_KEY;
    expect(String(prodSiteKey)).not.toContain("REPLACE_ME");
    expect(prodSiteKey).toBe("0x4AAAAAAGF7HGDrrRDDGsww");
  });
});

describe("E06: estadísticas del api (Analytics Engine + cron)", () => {
  type StatsLevel = {
    analytics_engine_datasets?: { binding?: string; dataset?: string }[];
    triggers?: { crons?: string[] };
    vars?: Record<string, unknown>;
  };

  function levels(): [string, StatsLevel][] {
    const api = loadWorkerConfig("api") as WorkerConfig & StatsLevel;
    const env = api.env as Record<string, StatsLevel> | undefined;
    return [
      ["top-level", api],
      ["env.dev", env?.dev ?? {}],
      ["env.prod", env?.prod ?? {}],
    ];
  }

  it("declara el binding STATS_EVENTS con un dataset distinto por entorno", () => {
    const datasets = levels().map(([label, level]) => {
      const bindings = level.analytics_engine_datasets ?? [];
      expect(bindings, label).toHaveLength(1);
      expect(bindings[0]?.binding, label).toBe("STATS_EVENTS");
      // El dataset es también la tabla de la SQL API: identificador SQL simple.
      expect(bindings[0]?.dataset, label).toMatch(/^[A-Za-z_][A-Za-z0-9_]*$/);
      expect(level.vars?.ANALYTICS_DATASET, label).toBe(bindings[0]?.dataset);
      return bindings[0]?.dataset;
    });
    expect(new Set(datasets).size).toBe(3);
  });

  it("programa el cron horario en los tres niveles", () => {
    for (const [label, level] of levels()) {
      expect(level.triggers?.crons, label).toEqual(["0 * * * *"]);
    }
  });

  it("el token de lectura y el account id son secretos: nunca viven en wrangler.jsonc", () => {
    for (const [label, level] of levels()) {
      expect(level.vars ?? {}, label).not.toHaveProperty("ANALYTICS_READ_TOKEN");
      expect(level.vars ?? {}, label).not.toHaveProperty("ANALYTICS_ACCOUNT_ID");
    }
    expect(JSON.stringify(loadWorkerConfig("api"))).not.toMatch(/ANALYTICS_ACCOUNT_ID|CF_ACCOUNT_ID/);
  });

  it("sync-secrets aplica en prod ANALYTICS_ACCOUNT_ID (desde CLOUDFLARE_ACCOUNT_ID) y ANALYTICS_READ_TOKEN", () => {
    const workflow = readFileSync(join(REPO_ROOT, ".github", "workflows", "sync-secrets.yml"), "utf8");

    // El account id sale del Repository secret existente, sin duplicarlo en GitHub.
    expect(workflow).toMatch(/ANALYTICS_ACCOUNT_ID: \$\{\{ secrets\.CLOUDFLARE_ACCOUNT_ID \}\}/);
    expect(workflow).not.toMatch(/secrets\.ANALYTICS_ACCOUNT_ID/);
    expect(workflow).toMatch(/ANALYTICS_READ_TOKEN: \$\{\{ secrets\.ANALYTICS_READ_TOKEN \}\}/);
    // Ambos pasan por `put`, que falla si el valor llega vacío (sin fallback).
    expect(workflow).toMatch(/^\s*put ANALYTICS_ACCOUNT_ID\b/m);
    expect(workflow).toMatch(/^\s*put ANALYTICS_READ_TOKEN\b/m);
    expect(workflow).toMatch(/if \[ -z "\$value" \]; then[\s\S]*?exit 1/);

    // Valida los 6 antes de escribir ninguno: cada `require` va antes del primer `put`.
    const firstPut = workflow.search(/^\s*put [A-Z_]+\s*$/m);
    expect(firstPut).toBeGreaterThan(-1);
    for (const name of [
      "BETTER_AUTH_SECRET_STORE",
      "BETTER_AUTH_SECRET_CONSOLE",
      "RESEND_API_KEY",
      "TURNSTILE_SECRET_KEY",
      "ANALYTICS_ACCOUNT_ID",
      "ANALYTICS_READ_TOKEN",
    ]) {
      const requireAt = workflow.search(new RegExp(`^\\s*require ${name} "`, "m"));
      expect(requireAt, name).toBeGreaterThan(-1);
      expect(requireAt, name).toBeLessThan(firstPut);
    }
  });
});

describe("routing: tiendas en la subzona tucatalogo.live", () => {
  const DOMAIN = "tucatalogo.live";

  it("web enruta la subzona de tiendas y resuelve contra ella", () => {
    const web = loadWorkerConfig("web");

    expect(web.env?.prod?.routes).toEqual([{ pattern: `*.${DOMAIN}/*`, zone_name: DOMAIN }]);
    expect(web.env?.prod?.vars?.APP_DOMAIN).toBe(DOMAIN);
  });

  it("commercial va en el apex y console en su host exacto", () => {
    const commercial = loadWorkerConfig("commercial");
    const consoleApp = loadWorkerConfig("console");

    // Todo dentro de la misma zona: apex para commercial, host exacto para console.
    expect(commercial.env?.prod?.routes).toEqual([{ pattern: `${DOMAIN}/*`, zone_name: DOMAIN }]);
    expect(commercial.env?.prod?.vars?.APP_DOMAIN).toBe(DOMAIN);
    expect(consoleApp.env?.prod?.routes).toEqual([
      { pattern: `console.${DOMAIN}/*`, zone_name: DOMAIN },
    ]);
    expect(consoleApp.env?.prod?.vars?.APP_DOMAIN).toBe(DOMAIN);
  });

  it("el api construye los enlaces contra el dominio nuevo", () => {
    const api = loadWorkerConfig("api");

    expect(api.env?.prod?.vars?.APP_DOMAIN).toBe(DOMAIN);
    expect(api.env?.prod?.vars?.STORE_ORIGIN_TEMPLATE).toBe(`https://{slug}.${DOMAIN}`);
    expect(api.env?.prod?.vars?.CONSOLE_ORIGIN).toBe(`https://console.${DOMAIN}`);
    expect(api.env?.prod?.vars?.MEDIA_BASE_URL).toBe(`https://bucket.${DOMAIN}`);
    expect(api.env?.prod?.vars?.EMAIL_FROM).toBe("TuCatálogo <no-reply@tucatalogo.live>");
  });
});
