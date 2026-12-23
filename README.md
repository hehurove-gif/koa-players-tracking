# KOA Players Tracking

Seguimiento de los players de KOA eSports para el staff. Baja sus torneos de singles de Smash Ultimate desde start.gg y calcula:

- **SPR**: rondas por encima o por debajo de su seed.
- **Mérito**: el SPR ajustado por tier, dificultad y honestidad del personaje. Positivo se multiplica, negativo se divide.

Además, en **Asistencia** se importa el CSV de asistentes de start.gg (admin del torneo, Attendees, Export) para dar puntos de fidelidad y de referidos. Solo se guardan el gamertag y la respuesta de referido.

Cloudflare Workers + D1, Hono y Tailwind. El CSV se lee con PapaParse (MIT).

## Publicar en Cloudflare

Vive dentro de la web de KOA eSports, en **https://koa-hub.com/esports/tracker/**. Es un Worker aparte que toma esa ruta (ver `routes` en `wrangler.jsonc`); no hay que tocar el código de KOA-eSPORTS.

```bash
npm install
npx wrangler login                          # con la cuenta de Cloudflare que tiene koa-hub.com
npm run deploy                              # crea el Worker, la base D1 y la ruta
npx wrangler secret put STAFF_PASSWORD      # la contraseña con la que entra el staff
npx wrangler secret put STARTGG_TOKEN       # https://start.gg/admin/profile/developer
```

Las tablas, el roster y las reglas iniciales se inicializan automáticamente en la primera visita.

## Desarrollo local

```bash
cp .dev.vars.example .dev.vars   # y llena los dos valores
npm run dev
```

## Pruebas

Ver [PRUEBAS.md](PRUEBAS.md).
