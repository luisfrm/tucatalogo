# Perfil del proyecto (AI Factory)

> Versionado. Única fuente de comandos y reglas operativas del proyecto para los agentes.

## Repositorio
- repo: tucatalogo
- github: luisfrm/tucatalogo
- rama_base: main            # de aquí salen las features y aquí van las PRs
- rama_prod: main            # despliega a producción: solo el dueño
- ramas_protegidas: main, master, develop
- dir_worktrees: ../tucatalogo.worktrees
- max_devs_paralelo: 3
- monorepo: sí

## Stack
- Frontend: React Router v8
- Backend: Hono
- Base de datos: Cloudflare D1
- ORM / migraciones: Drizzle
- Despliegue: Cloudflare Workers
- Gestor de paquetes: pnpm
- Tests e2e: Playwright
- Monorepo: Sí

## Modos
- modo_por_defecto: directo      # directo = carpeta del proyecto, 1 tarea; paralelo = worktrees (solo si lo pide el dueño)

## Comandos ligeros (dev, en cualquier modo)
- instalar: pnpm install --frozen-lockfile
- lint: pnpm lint
- typecheck: pnpm typecheck
- tests_dirigidos: pnpm --filter <paquete> test -- <patrón>
- db:generate: pnpm db:generate

## Comprobaciones pesadas (scripts con guardia: solo funcionan en la carpeta principal)
# Cada script del package.json raíz empieza por `node .factory/bin/main-only.mjs && ...`
- suite_completa: pnpm test:all
- e2e: pnpm test:e2e
- migraciones_aplicar_local: pnpm db:migrate:local
- reposo: git switch main
# Las ejecuta el dev en modo directo y el integrador en modo paralelo.

## Rutas de riesgo (revisión ciega doble, `risk:critical`)
- auth y sesiones: `apps/api/src/auth/**`; `apps/api/src/routes/auth-*.ts`; `apps/api/src/services/auth-*.ts`; `apps/api/src/repositories/auth-*.ts`; `apps/api/src/middleware/session.ts`; `apps/api/src/libs/{crypto,verifications,totp,turnstile}.ts`; `apps/web/app/routes/panel-admin/{login,logout,recuperar,restablecer,invitacion,members,app-layout}.tsx`; `apps/web/app/lib/panel.server.ts`; `apps/console/app/routes/{init,login,two-factor,forgot-password,reset-password}.tsx`; `apps/console/app/lib/session.server.ts`; `apps/commercial/app/features/signup/**`
- aislamiento entre tiendas: `apps/api/src/middleware/{store-context,public-store,session}.ts`; `apps/api/src/services/store.ts`; `apps/api/src/repositories/{store,members}.ts`; `apps/api/src/routes/{panel*,console,public*}.ts`; `apps/web/app/lib/{host,panel,panel.server,store-context}.ts`
- borrado de datos y media (R2): `apps/api/src/services/{console,store,media,audit}.ts`; `apps/api/src/repositories/{console,store,media,audit}.ts`; `apps/api/src/routes/{console,media,panel-store}.ts`; `apps/api/src/libs/media.ts`
- carrito y pedido por WhatsApp: `packages/shared/src/libs/cart-whatsapp.ts`; `apps/web/app/lib/{cart-store,cart-reconcile,cart-ui,whatsapp}.ts`; `apps/web/app/routes/cart-check.ts`; `apps/web/app/components/{cart-fab,cart-sheet}.tsx`

## Recursos compartidos (serializar)
- migraciones: packages/db/migrations   # una tarea `schema` a la vez; generar con `pnpm db:generate` (drizzle-kit generate) solo en esa tarea
- contrato: packages/types, packages/api-client, packages/shared, packages/themes   # cambios de contrato antes que sus consumidores
- puertos y estado local: api 9797, web 5173, commercial 5174, console 5175; D1/R2 locales `tucatalogo-local`; e2e con `workers: 1`   # no correr dos `pnpm dev`/e2e a la vez

## Documentación que mantiene quien implementa
- `README.md`, `docs/env.md`, `docs/runbook.md`, `docs/deploy.md`, `docs/adr/*.md`
- `README.md` y `AGENTS.md` de cada app o paquete cuyo contrato cambie

## Servicios locales
- ninguno (los tests usan D1/R2 de Miniflare; Playwright usa Chromium local)

## Notas
- Playwright necesita Chromium instalado (`pnpm exec playwright install chromium`) para `test:e2e` y scripts de marca.
- El CI ejecuta `pnpm test` (raíz), `pnpm lint`, `pnpm typecheck` y `pnpm build`; solo `test:all`, `test:e2e` y `db:migrate:local` llevan guardia.
