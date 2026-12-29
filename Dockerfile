# The public demo. Every visitor gets an own database in memory.
FROM node:24-slim
WORKDIR /app
ENV NEXT_PUBLIC_DEMO=1 NEXT_TELEMETRY_DISABLED=1 TZ=Asia/Kuala_Lumpur ALLOWED_HOSTS=*
COPY package.json package-lock.json ./
RUN npm ci
COPY . .
RUN npm run build && chown -R node:node .next
USER node
EXPOSE 7860
CMD ["node_modules/.bin/next", "start", "-H", "0.0.0.0", "-p", "7860"]
