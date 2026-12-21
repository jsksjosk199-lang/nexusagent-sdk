# Standalone one-off probe. Does not inherit the service image or credentials.
FROM node:24-alpine AS sdk-deps
WORKDIR /check
COPY package.json package-lock.json ./
RUN npm ci --ignore-scripts --no-fund --no-audit

FROM node:24-alpine
WORKDIR /check
COPY --from=sdk-deps /check/node_modules ./node_modules
COPY check.mjs ./
USER node
CMD ["node","check.mjs"]
