FROM node:22-slim AS build
WORKDIR /app
COPY package.json package-lock.json ./
# Install-time analytics of @scarf/scarf (a CopilotKit dependency): off.
ENV SCARF_ANALYTICS=false
RUN npm ci
COPY . .
# Expo inlines EXPO_PUBLIC_* into the bundle at export time: they are build args, not
# runtime env. All public by design (see .env.example).
ARG EXPO_PUBLIC_SUPABASE_URL EXPO_PUBLIC_SUPABASE_PUBLISHABLE_KEY EXPO_PUBLIC_API_URL EXPO_PUBLIC_COPILOT_URL EXPO_PUBLIC_TURNSTILE_SITE_KEY EXPO_PUBLIC_POSTHOG_KEY
RUN npm run export:web

FROM nginx:1.29-alpine
COPY nginx.conf /etc/nginx/conf.d/default.conf
COPY --from=build /app/dist /usr/share/nginx/html
