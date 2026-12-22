# ---- Stage 1: build the React app ----
FROM node:22-slim AS build
WORKDIR /app
COPY package.json package-lock.json ./
RUN npm ci
COPY . .
# The API is reached on the same origin, through Nginx.
ENV VITE_API_URL=/api
RUN npm run build

# ---- Stage 2: Nginx serves the built files and load-balances /api ----
FROM nginx:1.27-alpine
COPY nginx.conf /etc/nginx/conf.d/default.conf
COPY --from=build /app/dist /usr/share/nginx/html
EXPOSE 80
