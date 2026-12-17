# Reparto de agentes

> Lo leen el PO (al crear issues) y el orquestador (al elegir agente). Se adapta con `/reparto`.
> Lo que difiera de la plantilla lleva su motivo en la última columna.

## Señales de complejidad
| Señal | Cómo se reconoce en este proyecto | Peso | Motivo |
|---|---|---|---|
| Ruta de riesgo | las de `.factory/profile.md` (p. ej. auth, pagos, permisos) | 2 | |
| Esquema / datos | EJEMPLO: `packages/database/**`, `supabase/migrations/**` | 2 | |
| Contrato compartido | EJEMPLO: `packages/shared/**` | 1 | |
| Cruza áreas | 2 o más de: EJEMPLO `apps/*`, `packages/*` | 1 | |
| Tamaño | más de 8 archivos esperados | 1 | |
| Criterios | más de 5 criterios de aceptación | 1 | |

## Niveles
| Nivel | Puntos | Agente |
|---|---|---|
| baja | 0–1 | dev |
| media | 2–3 | dev-pro |
| alta | 4 o más | dev-pro; el orquestador propone dev-agy (nunca lo elige solo) |

## Reglas fijas (ganan a los niveles)
- (ninguna)

El dueño siempre manda: `--dev`, `--pro`, `--agy` o "que lo haga X".
