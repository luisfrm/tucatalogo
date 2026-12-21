# Reglas duras (todas las imponen políticas, permisos o GitHub; no dependen solo del prompt)

1. Ningún agente hace merge. El dueño hace todos los merges en GitHub.
2. Ningún agente empuja a `main`, `master` ni `develop`, ni hace force push. Cada dev empuja solo su rama y abre solo su PR, cuando el orquestador se lo pide; el integrador solo empuja la rama de entrega del encargo.
3. Nadie lee, busca, imprime ni edita secretos: `.env*` (salvo `.example`), `.dev.vars*`, `*.pem`, `*.key`, `~/.ssh`. Nada de `printenv`.
4. Nada contra producción: sin deploys, sin `--remote`, sin secretos de la nube. El deploy es del dueño.
5. Lo pesado (suite completa, migraciones aplicadas, e2e, servidor de desarrollo) solo en el checkout principal, por los scripts del perfil con guardia, y una sesión a la vez: el dev en modo directo o el integrador en modo paralelo.
6. Sin atribución a IA en commits ni PRs. Commits convencionales en inglés.
7. Las herramientas no se actualizan desde un agente.
8. Cambiar permisos, políticas o la configuración de otro agente es decisión del dueño.
9. Si algo te es denegado, no busques otra vía: repórtalo.
10. Ningún agente arranca, para ni reinicia servicios o aplicaciones de la máquina (Docker Desktop, el motor de Docker, bases de datos instaladas, emuladores, servicios del sistema). Los arranca el dueño. Única excepción: el orquestador con `node .factory/bin/services.mjs --start <servicio>`, si el perfil lo permite para ese servicio. Si un servicio no responde, lo que lo necesita no se ejecuta y se declara en el informe y en la PR. Los scripts del proyecto que levantan contenedores de test sobre un servicio ya arrancado sí se pueden usar; en modo paralelo, si el servicio es compartido (mismo contenedor o puerto), los ejecuta el integrador.
