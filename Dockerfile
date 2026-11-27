# Builds the Garage Log image: stage 1 compiles the app, stage 2 is a small runtime
# image that runs it as a non-root user with all data in the /data volume.

# ---- Stage 1: build ----
FROM node:26-slim AS build
WORKDIR /app

# Install dependencies first so Docker can reuse this layer when only source code changes.
COPY package.json package-lock.json .npmrc ./
# --ignore-scripts: better-sqlite3 ships prebuilt binaries, so there is nothing to compile,
# and skipping package install scripts is safer.
RUN npm ci --ignore-scripts

COPY . .
RUN npm run build \
	# Drop dev-only packages (compilers, test tools) so they are not copied to the runtime image.
	&& npm prune --omit=dev

# ---- Stage 2: runtime ----
FROM node:26-slim
WORKDIR /app

ENV NODE_ENV=production \
	PORT=3000 \
	DATA_DIR=/data

COPY --from=build /app/package.json ./
COPY --from=build /app/node_modules ./node_modules
COPY --from=build /app/build ./build
COPY --from=build /app/drizzle ./drizzle
COPY --from=build /app/server.js ./

# The official Node image includes a "node" user (uid 1000). /data must belong to it
# so a new Docker volume starts out writable.
RUN mkdir -p /data && chown node:node /data
USER node
VOLUME /data
EXPOSE 3000

HEALTHCHECK --interval=30s --timeout=5s --start-period=20s --retries=3 \
	CMD ["node", "-e", "fetch('http://127.0.0.1:'+process.env.PORT+'/healthz').then(r=>process.exit(r.ok?0:1),()=>process.exit(1))"]

CMD ["node", "server.js"]
