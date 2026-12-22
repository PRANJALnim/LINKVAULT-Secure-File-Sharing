# ---- Stage 1: install production dependencies ----
# Build tools are needed only here (bcrypt has a native part); they don't reach the final image.
FROM node:22-slim AS deps
WORKDIR /app
COPY package.json package-lock.json ./
RUN npm ci --omit=dev && npm cache clean --force

# ---- Stage 2: the image that runs ----
FROM node:22-slim
ENV NODE_ENV=production
WORKDIR /app
COPY --from=deps /app/node_modules ./node_modules
COPY package.json ./
COPY src ./src
COPY migrations ./migrations

# Don't run as root inside the container.
USER node
EXPOSE 3000

# Docker marks the container unhealthy if the API can't serve traffic.
HEALTHCHECK --interval=10s --timeout=3s --start-period=10s --retries=3 \
  CMD node -e "fetch('http://localhost:'+(process.env.PORT||3000)+'/health/ready').then(r=>process.exit(r.ok?0:1)).catch(()=>process.exit(1))"

# exec form, so the Node process receives SIGTERM directly and can shut down gracefully.
CMD ["node", "src/server.js"]
