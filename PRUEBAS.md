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

Ranking estándar por sets (estilo Schustats), único por ahora, en una tabla tipo Excel con columnas que se encienden y apagan.
Primero los planes de Fase 1, 2 y 3. Después:

```bash
npm test                      # incluye test/rating.test.ts
node test/fase4.e2e.cjs
```

**Ajustes a planes anteriores por el cambio de ranking** (las demás pruebas siguen igual):

- Fase 1: se quitaron "ordenar por mérito" y "ordenar por SPR" porque la portada ya no tiene selector de orden. Las pruebas de rangos de fechas ahora comparan la columna Torneos contra los datos del API, en lugar de leer la columna SPR. Se agregó que sin sets el rating sale como "—".
- Fase 4 (columnas): ya no se recuerda en el navegador qué columnas se apagaron; al recargar vuelven todas activadas, y la prueba "se acuerda de lo apagado" pasó a comprobar eso.
- Fase 4 (orden por columna): los encabezados llevan ▲/▼ cuando son la columna activa, y las pruebas de columnas los ignoran al comparar nombres.
- Fase 4 (modificadores): la celda de Tierlist ahora trae el porcentaje junto a la letra, y la prueba "Total = Puntos estándar" pasó a comprobar el producto con los ajustes.
- Fase 3: el mock de start.gg ahora devuelve sets (6 por player, el Retador los gana todos) y la prueba los baja antes de mirar la portada, porque el ranking sale de los sets. "Ordena por puntos" pasó a "la tabla trae Puntos estándar". "Solo torneos KOA" lee la columna Torneos.

`test/rating.test.ts` (unitarias del rating por sets): sin sets no hay ratings; gana quien gana más; récords iguales dan fuerzas iguales; la media geométrica es 1; cuenta sets y victorias; ganarle a un rival fuerte vale más; transitividad; lo reciente pesa más; repetir rival más de 5 veces pesa menos; pocos sets no se disparan; caso Swain y Osha (7-0 directo con rivales parecidos); no depende del orden de los sets. Modificadores ligeros: sin personaje o sin columnas activas no cambian nada; atenúan el factor de las reglas; honestidad > tierlist > dificultad; se combinan multiplicando.

| # | Qué se prueba en `fase4.e2e.cjs` |
|---|---|
| 1 | Los sets del ranking piden sesión |
| 2 | La tabla trae Player, Personaje, Tierlist, Honestidad, Dificultad, Puntos estándar y Total, en ese orden |
| 3 | No hay selector de orden ni simulaciones: un solo ranking |
| 4 | El orden sale de los sets, no de los puntos por torneo (el de mejores puestos pero que pierde sus sets no queda primero) |
| 5 | El #1 del roster vale 5000 y los demás son proporcionales, en puntos enteros; sin sets suficientes sale "—" y al final |
| 6 | Total = Puntos estándar × (1 + la suma de los ajustes que muestran las columnas; los porcentajes se suman, no se multiplican); los ajustes son ligeros (honestidad ±5%, tierlist −2.7% a +4.8%, dificultad ±2.5%); Personaje solo se muestra; con las tres columnas apagadas Total = Puntos estándar |
| 6b | Clic en un encabezado ordena por esa columna (Sets de mayor a menor, otro clic invierte, Player de A a Z); solo una columna marca el orden; el # sigue siendo la posición oficial por Total; Total de mayor a menor restaura el orden original |
| 7 | Cada set cuenta una sola vez aunque los dos players estén en el tracker |
| 8 | Muestra personaje, tierlist, honestidad y dificultad |
| 9 | Cada columna de personaje se apaga y se enciende, y se acuerda al recargar |
| 10 | Mínimo de entrants, "Solo torneos KOA" y rango de fechas filtran también los sets |
| 11 | El API guarda el ID de start.gg de cada player y no repite sets |
| 12 | El perfil explica Puntos por torneo, Mérito y SPR |
| 13 | En celular la página no se desborda |
| 14 | Torneos de Ultimate singles que start.gg no incluye en los resultados del player entran al rating con su fecha y entrants (`events` del API); los de otro juego no |
| 15 | Al agregar un player responde con su primera tanda de sets ya bajada |
| 16 | Esa primera tanda empieza por el historial directo contra cada player del roster (`opponentId`) |
| 17 | Los sets del player nuevo están disponibles sin pedir nada más |
| 18 | El Head to Head del perfil también cuenta los torneos fuera de resultados (y no los de otro juego); `/api/sets` llena los datos de torneos faltantes al abrirse |
| 19 | No cuentan los sets de torneos online ni los ganados por DQ (marcador negativo, aunque el texto parezca normal), ni en el ranking ni en el Head to Head del perfil |
| 20 | Perder un set en un torneo donde el propio player quedó descalificado no cuenta (ganar otro set ahí sí); tampoco cuentan sets de resultados marcados como DQ |
| 21 | Excluir un set a mano (`POST /api/sets/:id/exclude`) lo saca del ranking y del Head to Head; `DELETE` lo regresa. Sirve para DQ que start.gg no marca en su API |
| 22 | En el Head to Head del perfil, tocar un rival despliega sus sets con botón Excluir/Incluir; el set excluido sale tachado, el marcador deja de contarlo y al incluirlo vuelve a ser el de antes |
| 23 | Doble clic en Personaje, Honestidad o Dificultad abre un selector en la celda y guarda: Personaje cambia el main del player; los otros dos cambian la regla del personaje (desde hoy, para todos los que lo juegan); el clic simple sigue abriendo el perfil. La tierlist NO se edita desde la tabla, solo en Reglas |
| 25 | Al cargar la página el periodo es 1 año y están activadas todas las columnas (no se recuerda lo apagado al recargar) |
| 24 | En el perfil, los enlaces a start.gg y SuperMajor llevan el icono de cada sitio |
| 26 | En Reglas, cuatro botones ordenan los personajes de mayor a menor por Tierlist, Honestidad, Dificultad o Total (empates por nombre); otro clic en el mismo botón invierte el orden (▼/▲), como en la tabla principal; cada fila muestra su Total neto; ordenar no borra ediciones sin guardar y el Total sigue a lo editado |

Nota (honestidad de Ken): la lista precargada pasó de 30 normal / 10 robón a 29 / 11 porque el staff definió a Ken como robón; `test/scoring.test.ts` cuenta eso.

## Fase 5

Login: contraseña pegada y ojito para verla. Primero los planes de Fase 1 a 4, sin cambios. Después:

```bash
node test/fase5.e2e.cjs
```

**Ajuste a planes anteriores:** en Fase 1 a 4 el clic de login ahora apunta a `#login-form .btn` (Entrar), porque el formulario tiene un segundo botón (el ojito). Lo que se prueba no cambia.

| # | Qué se prueba |
|---|---|
| 1 | Entra aunque la contraseña traiga espacios o saltos de línea al inicio o final, o caracteres invisibles |
| 2 | Una contraseña distinta (mayúsculas, espacio en medio, vacía) se sigue rechazando |
| 3 | El ojito muestra y oculta la contraseña |
| 4 | Pegada con Ctrl+V y enviada con Enter, entra |
| 5 | Al salir, el campo vuelve vacío y oculto |
| 6 | El login no se desborda en celular |

## Fase 6

Main automático con los personajes que cada torneo reporta por partida en start.gg, y editable por el staff. Primero los planes de Fase 1 a 5, sin cambios. Después:

```bash
node test/fase6.e2e.cjs
```

| # | Qué se prueba |
|---|---|
| 1 | Al agregar un player toma el personaje más usado en sus sets recientes (no cuenta al rival ni "Random") |
| 2 | Los mains precargados o puestos por el staff nunca se sobrescriben |
| 3 | El perfil avisa cuando el main fue detectado; guardar sin cambiarlo lo deja automático |
| 4 | Actualizar sigue al personaje nuevo; los personajes eco cuentan como su original |
| 5 | Elegir "Automático" vuelve a detectarlo |
| 6 | Sin reportes no borra ni inventa main (mínimo 2 partidas) |
| 7 | Si falla la consulta de personajes, el player se agrega igual |

## Fase 7

Indicador de carga en los botones de envío y esqueletos mientras llegan los datos. Primero los planes de Fase 1 a 6, sin cambios. Después:

```bash
node test/fase7.e2e.cjs
```

| # | Qué se prueba |
|---|---|
| 1 | El botón de entrar muestra un indicador mientras carga y vuelve a la normalidad si la contraseña es mala |
| 2 | Tras la contraseña aparece el esqueleto de la página |
| 3 | Mientras faltan los sets, la tabla es un esqueleto y no se ve ningún dato a medias |
| 4 | El esqueleto desaparece al llegar los datos y no se desborda en celular |
| 5 | Si fallan los sets, no se queda cargando: muestra la tabla y el aviso |

## Fase 8

Sección Asistencia: importar el CSV de asistentes de start.gg y ver quién vuelve. Primero los planes de Fase 1 a 7, sin cambios. Después:

```bash
npm test                      # incluye test/loyalty.test.ts
node test/fase8.e2e.cjs
```

| # | Qué se prueba |
|---|---|
| 1 | La asistencia pide sesión |
| 2 | Detecta las columnas de gamertag y referido, y muestra una vista previa antes de guardar |
| 3 | Solo se envían gamertag y referido; los correos del archivo no salen del navegador |
| 4 | Reconoce a la misma persona entre torneos; cuenta torneos, seguidos y quién ha vuelto |
| 5 | Volver a subir el mismo torneo (nombre y fecha) lo reemplaza |
| 6 | Desmarcar a quien no llegó, borrar un torneo y buscar una persona |
| 7 | Rechaza .xlsx y fechas inválidas; lee un CSV regrabado por Excel; el HTML de un tag se muestra como texto |
| 8 | Sin scroll horizontal en celular |

## Fase 9

Fidelidad: puntos por torneo y por temporada, evaluación mensual, referidos y unir nombres. Primero los planes de Fase 1 a 8, sin cambios. Después:

```bash
npm test
node test/fase9.e2e.cjs
```

| # | Qué se prueba |
|---|---|
| 1 | Por torneo 10 puntos y 5 extra desde la segunda vez (provisionales, editables) |
| 2 | Referidos: 5 por voto; 3 al primer invitador cada vez que su invitado vuelve; ni "Ninguno" ni el autovoto suman |
| 3 | Periodo por mes, temporada o todo; el historial completo decide quién es nuevo |
| 4 | Guardar puntos y fechas de temporada, se conservan al recargar; el API rechaza valores inválidos |
| 5 | Unir y separar nombres de la misma persona, sin contar doble |
| 6 | Sin scroll horizontal en celular |
