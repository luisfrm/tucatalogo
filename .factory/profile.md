# Perfil del proyecto (AI Factory)

> Versionado. Única fuente de comandos y reglas operativas del proyecto para los agentes.
> Generado por el kit con tus respuestas. Revisa cada `VERIFICAR` contra tu `package.json`:
> un comando que no existe se marca `no existe`, nunca se inventa.

## Repositorio
- repo: tucatalogo
- github: VERIFICAR owner/tucatalogo
- rama_base: master            # de aquí salen las features y aquí van las PRs
- rama_prod: master            # despliega a producción: solo el dueño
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
- lint: pnpm lint             # VERIFICAR
- typecheck: pnpm typecheck   # VERIFICAR
- tests_dirigidos: pnpm --filter <paquete> test -- <patrón>   # VERIFICAR

## Comprobaciones pesadas (scripts con guardia: solo funcionan en la carpeta principal)
# Cada script del package.json raíz empieza por `node .factory/bin/main-only.mjs && ...`
- suite_completa: pnpm test:all   # CREAR: "node .factory/bin/main-only.mjs && <tu comando de tests completo>"
- e2e: pnpm test:e2e              # CREAR: "node .factory/bin/main-only.mjs && playwright test"
- migraciones_aplicar_local: pnpm db:migrate:local   # CREAR: "node .factory/bin/main-only.mjs && wrangler d1 migrations apply <BINDING> --local"
- reposo: git switch master
# Las ejecuta el dev en modo directo y el integrador en modo paralelo.

## Rutas de riesgo (revisión ciega doble, `risk:critical`)
- TODO   # p. ej. auth, aislamiento entre clientes/tenants, borrado de datos, pagos

## Recursos compartidos (serializar)
- migraciones: VERIFICAR carpeta de drizzle-kit   # una tarea `schema` a la vez; generar con `drizzle-kit generate` solo en esa tarea
- contrato: TODO ruta      # tipos/schemas compartidos: cambios de contrato antes que sus consumidores

## Documentación que mantiene quien implementa
- TODO   # p. ej. README de cada app, docs/env.md

## Notas
- TODO
