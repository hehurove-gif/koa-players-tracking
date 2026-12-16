# KOA Players Tracking

Seguimiento de los players de KOA eSports para el staff. Baja sus torneos de singles de Smash Ultimate desde start.gg y calcula:

- **SPR**: rondas por encima o por debajo de su seed.
- **Mérito**: el SPR ajustado por tier, dificultad y honestidad del personaje. Positivo se multiplica, negativo se divide.

Cloudflare Workers + D1, Hono y Tailwind.

## Publicar en Cloudflare

```bash
npm install
npx wrangler login
npm run deploy                              # crea el Worker y la base D1
npx wrangler secret put STAFF_PASSWORD      # la contraseña con la que entra el staff
npx wrangler secret put STARTGG_TOKEN       # https://start.gg/admin/profile/developer
```

Las tablas y las reglas iniciales se crean solas en la primera visita.

## Desarrollo local

```bash
cp .dev.vars.example .dev.vars   # y llena los dos valores
npm run dev
```

## Pruebas

Ver [PRUEBAS.md](PRUEBAS.md).
