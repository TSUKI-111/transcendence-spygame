# Stage 1: Build the frontend
FROM node:22-alpine AS builder

WORKDIR /app

COPY frontend/package*.json ./

RUN npm ci

COPY frontend/ ./

RUN npm run build

# Stage 2: Production web server
FROM nginx:alpine

COPY --from=builder /app/dist/ /usr/share/nginx/html/
