# Local setup

The application lives in `plu/web`. PostgreSQL 16 is expected on `localhost:5433`.

```
DATABASE_URL=postgresql://plu:plu-dev-password@localhost:5433/plu
AUTH_SECRET=dev-only-plu-auth-secret-change-me
```

Those values are the local development defaults already used by the seed and the compose file. Replace them before any shared environment. The application role is derived as `plu_app` with the local app password. Do not use the review database `plu` for fixtures. Tests use `plu_test`. Browser tests use `plu_e2e`. Load measurement uses `plu_load`.

```
cd plu/web
npm install
npx drizzle-kit migrate
npx tsx src/server/db/seed.ts
npm run dev
```

Seed accounts, all synthetic: `owner@plu.local` / `owner-plu-dev`, `finance@plu.local` / `finance-plu-dev`, `sales@plu.local` / `sales-plu-dev`, and the same pattern for marketing, manager, support, employee, and admin. The platform administrator has no organization membership.

`npm test` runs Vitest against `plu_test`. `npx playwright test` builds and serves `plu_e2e` on port 3100. `npm run worker` claims one job per organization and exits.
