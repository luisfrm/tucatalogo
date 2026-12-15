# Perfil del proyecto (AI Factory) — EJEMPLO tucatalogo

> Rellenado a partir de los prompts de agentes antiguos. Lo marcado `VERIFICAR` no lo he visto en el repo:
> compruébalo contra `package.json` antes de usarlo.

## Repositorio
- repo: tucatalogo
- github: VERIFICAR owner/tucatalogo
- rama_base: develop          # créala ya aunque aún no tenga entorno
- rama_prod: main             # VERIFICAR (main o master). deploy-prod.yml despliega en cada push: solo el dueño
- ramas_protegidas: main, master, develop
- dir_worktrees: ../tucatalogo.worktrees
- max_devs_paralelo: 3        # 32 GB; sube a 4 solo si el simulacro va holgado

## Modos
- modo_por_defecto: directo

## Comandos ligeros (dev, en cualquier modo)
- instalar: pnpm install --frozen-lockfile
- lint: pnpm lint
- typecheck: pnpm typecheck
- tests_dirigidos: pnpm --filter <paquete> test -- <patrón>   # VERIFICAR nombre de scripts por paquete

## Comprobaciones pesadas (scripts con guardia main-only)
- migraciones_aplicar_local: pnpm db:migrate:local   # CREAR: "node .factory/bin/main-only.mjs && pnpm --filter api exec wrangler d1 migrations apply DB --local"
- suite_completa: pnpm test:all                      # CREAR: "node .factory/bin/main-only.mjs && pnpm -r test"
- e2e: pnpm test:e2e                                 # CREAR/VERIFICAR: "node .factory/bin/main-only.mjs && playwright test" (levanta wrangler dev con la api en 9797)
- reposo: git switch develop

## Herramientas bloqueadas a mano para devs
- `playwright test`, `wrangler dev`, `pnpm dev`, `wrangler d1 migrations apply`, `wrangler d1 execute`

## Rutas de riesgo (revisión ciega doble, `risk:critical`)
- apps/api/src/**/auth/**, todo lo de Better Auth (dos reinos store/console, cookies, 2FA, /init)
- resolución de storeId y cualquier repositorio con store_id (aislamiento entre tiendas)
- borrado de tienda (R2 + D1 + slug_reservation + audit_log)
- subida de media a R2
- rate limiting

## Recursos compartidos (serializar)
- migraciones: packages/db (schema + carpeta de migraciones de drizzle-kit). Una tarea `schema` a la vez; generar migración (`drizzle-kit generate`) SOLO en esa tarea. Las features que dependen salen de su rama.
- contrato: packages/types (schemas Zod compartidos). Cambios de contrato antes que sus consumidores.
- temas: packages/themes (lo consumen web y commercial)

## Documentación que mantiene quien implementa
- README de cada app y del paquete que toque
- docs/env.md (una sección por app; cada dev edita solo la suya)
- docs/runbook.md, docs/deploy.md (este último solo con tareas de plataforma)
- ADR en docs/adr/ cuando una tarea tome una decisión de arquitectura

## Notas del stack
- Cloudflare Workers: api (Hono, sin ruta pública, solo service binding), web (storefront + /panel-admin), commercial, console.
- D1 y R2 locales por worktree en `.wrangler/state`: los tests con bindings de test no chocan entre worktrees.
- Los tests no leen `.dev.vars`: usan bindings de test de vitest.
- Fuente de verdad del producto: AGENTS.md y PLAN.md (si chocan, gana PLAN.md).
