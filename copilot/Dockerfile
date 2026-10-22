FROM node:22-slim

ENV NODE_ENV=production \
    COPILOTKIT_TELEMETRY_DISABLED=true

WORKDIR /app

# Dependencies first, in their own layer. SCARF_ANALYTICS=false: no install-time analytics
# from @scarf/scarf, a dependency of the CopilotKit packages.
COPY package.json package-lock.json ./
RUN SCARF_ANALYTICS=false npm ci --omit=dev && npm cache clean --force

COPY server.mjs ./

# Nothing here needs root.
USER node

EXPOSE 4000
CMD ["node", "server.mjs"]
