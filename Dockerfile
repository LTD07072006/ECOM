# CI supplies a named context with the same standalone output tested by Playwright.
ARG APP_BUILD=build
FROM oven/bun:1.4.5@sha256:3aa040e5445efa09d75bb428a64ba50db13e2b3ac9b6b0c7f145615f62b2ee18 AS dependencies
WORKDIR /app
COPY package.json bun.lock bunfig.toml ./
RUN bun install --frozen-lockfile

FROM oven/bun:1.4.5@sha256:3aa040e5445efa09d75bb428a64ba50db13e2b3ac9b6b0c7f145615f62b2ee18 AS prod-dependencies
WORKDIR /app
COPY package.json bun.lock bunfig.toml ./
RUN bun install --frozen-lockfile --production

FROM dependencies AS build
COPY next.config.ts next-env.d.ts tsconfig.json drizzle.config.ts ./
COPY src ./src
COPY drizzle ./drizzle
COPY data ./data
COPY public ./public
ENV NEXT_TELEMETRY_DISABLED=1
# Next.js traces the TypeScript compiler, which the server never runs, and a second
# copy of public/, which the production stage copies in full, into the standalone server.
RUN bun run build && rm -rf .next/standalone/node_modules/typescript .next/standalone/public

FROM oven/bun:1.4.5@sha256:3aa040e5445efa09d75bb428a64ba50db13e2b3ac9b6b0c7f145615f62b2ee18 AS maintenance
WORKDIR /app
COPY --from=prod-dependencies /app/node_modules ./node_modules
COPY package.json bunfig.toml ./
COPY src ./src
COPY drizzle ./drizzle
COPY data ./data
COPY scripts ./scripts
USER bun
CMD ["bun", "run", "db:retention:scheduler"]

FROM ${APP_BUILD} AS bundle

FROM oven/bun:1.4.5-slim@sha256:b780593f3e10918cbdaec3d5a08d52224b9198069a65eb47812085c2ec007643 AS production
WORKDIR /app
ENV NODE_ENV=production NEXT_TELEMETRY_DISABLED=1 PORT=3000 HOSTNAME=0.0.0.0
COPY --from=bundle --chown=bun:bun /app/.next/standalone ./
COPY --from=bundle --chown=bun:bun /app/.next/static ./.next/static
COPY --from=bundle --chown=bun:bun /app/public ./public
USER bun
EXPOSE 3000
HEALTHCHECK --interval=30s --timeout=5s --start-period=20s --retries=3 \
  CMD bun -e "fetch('http://127.0.0.1:' + (process.env.PORT || '3000') + '/api/health').then((r) => process.exit(r.ok ? 0 : 1)).catch(() => process.exit(1))"
CMD ["bun", "server.js"]
