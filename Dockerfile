# Build stage
FROM node:22-alpine AS builder

WORKDIR /app

# Copy package files
COPY package*.json ./
# postinstall(patch-package)이 읽는 패치
COPY patches ./patches

# Install dependencies
RUN npm install

# Copy source code
COPY . .

# Copy .env file for build
COPY .env .env

# Build web app with base path
RUN npx expo export --platform web

# Production stage
FROM nginx:alpine

# Copy built files
COPY --from=builder /app/dist /usr/share/nginx/html

# Copy nginx config
COPY nginx.conf /etc/nginx/conf.d/default.conf

# Expose port
EXPOSE 80

# Start nginx
CMD ["nginx", "-g", "daemon off;"]
