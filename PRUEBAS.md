# Plan de pruebas

## Fase 1

Se corre completo al terminar cada fase nueva, antes del plan de esa fase.

```bash
npm run typecheck
npm test                            # cálculo, listas, versiones de reglas, cliente de start.gg
npm i --no-save playwright          # solo si no lo tienes; luego: npx playwright install chromium
node test/fase1.e2e.cjs             # app completa en wrangler dev + navegador, con start.gg simulado
```

| # | Qué se prueba | Cómo |
|---|---|---|
| 1 | SPR por rondas de doble eliminación (lugares 1 a 129) | `npm test` |
| 2 | Mérito de Sheik, Ice Climbers, Lucina, Steve y Game & Watch con +3 y -4 | `npm test` |
| 3 | 82 personajes precargados y cuántos caen en cada nivel | `npm test` |
| 4 | Cada torneo usa las reglas vigentes en su fecha (hora de CDMX) | `npm test` |
| 5 | Links de start.gg válidos e inválidos; paginación; errores 401, 429 y 500 | `npm test` |
| 6 | Sin sesión o con cookie falsificada no se lee nada | e2e |
| 7 | Login, contraseña incorrecta, cerrar sesión | e2e |
| 8 | Agregar player por link y bajar su historial; quitarlo | e2e |
| 9 | DQ y "seed no confiable" fuera de los promedios; filtro por entrants | e2e |
| 10 | Main del player y personaje por torneo | e2e |
| 11 | Actualizar no pisa lo que editó el staff | e2e |
| 12 | Reglas: "de hoy en adelante" conserva el pasado, "recalcular todo" lo cambia | e2e |
| 13 | El cron trae torneos nuevos sin intervención | e2e |
| 14 | Sin scroll horizontal en celular en las tres pantallas | e2e |
| 16 | Funciona bajo `/esports/tracker/`: redirección, login, cookie acotada a esa ruta, assets sin 404 | e2e |
| 17 | Los 82 personajes tienen icono | e2e |
| 18 | Ranking por mérito o SPR, con mínimo de torneos, filtrado de X a Y fecha (también en el perfil) | e2e |

Los datos de la prueba e2e son simulados y viven en una base temporal; nunca llegan a la base real.
| 15 | El roster de KOA viene precargado con main y SuperMajor, baja su historial solo y no revive a quien se quite | e2e |

## Fase 2

Primero se corre el plan de Fase 1 completo, sin cambios. Después:

```bash
node test/fase2.e2e.cjs
```

| # | Qué se prueba |
|---|---|
| 1 | Los sets solo se leen con sesión |
| 2 | Si start.gg falla con los sets, se avisa, se puede reintentar y el resto del perfil funciona |
| 3 | El historial de sets se baja completo, en tandas de 10 páginas |
| 4 | No cuentan DQ, sets sin terminar, dobles ni eventos que no sean singles de Ultimate del tracker |
| 5 | Récord por rival, buscador y "rivales que se le atoran" (2 sets o más y más derrotas que victorias) |
| 6 | Gráfica de SPR y mérito en orden cronológico; no se dibuja con menos de 2 torneos |
| 7 | Head to head y gráfica respetan el rango de fechas |
| 8 | El cron y el botón "Actualizar" traen sets nuevos sin duplicar |
| 9 | Sin scroll horizontal en celular; quitar un player borra sus sets |

## Fase 3

Primero los planes de Fase 1 y Fase 2 (en Fase 1 solo se ajustó la prueba de orden por mérito, porque el orden por defecto pasó a ser por puntos). Después:

```bash
node test/fase3.e2e.cjs
```

| # | Qué se prueba |
|---|---|
| 1 | Puntos por torneo: 70% posición y 30% mérito; ganar de seed 1 da 8.5; el peso se cambia desde Reglas |
| 2 | Ranking ordenado por puntos por defecto |
| 3 | Un torneo es de KOA si lo creó su cuenta o está en su calendario de start.gg, no por el nombre |
| 4 | Filtro "Solo torneos KOA" |
| 5 | Contendientes: se agregan aparte, muestran sus torneos KOA y a cuántos del roster les va mejor |
| 6 | Cambio de jugador: uno entra y otro sale en la misma operación, sin perder historial |
| 7 | Sin scroll horizontal en celular |

## Fase 4

Primero los planes de Fase 1, 2 y 3, sin cambios. Después:

```bash
node test/fase4.e2e.cjs
```

| # | Qué se prueba |
|---|---|
| 1 | La simulación solo se lee con sesión |
| 2 | Apagar posición deja el ranking solo por mérito y muestra cuántos lugares subió o bajó cada player |
| 3 | Apagar seed / SPR deja el ranking solo por posición y bloquea los multiplicadores de personaje |
| 4 | Tierlist, dificultad y honestidad se apagan por separado |
| 5 | El control de peso posición / mérito reordena el ranking |
| 6 | "Volver al ranking oficial" lo restaura; simular no guarda resultados ni reglas |
| 7 | Parámetros inválidos se rechazan (desconocidos, posición y seed a la vez, peso fuera de rango) |
| 8 | Sin scroll horizontal en celular |
| 9 | Cada parámetro muestra si está activo o apagado, y hay una explicación de Puntos, Mérito y SPR |
