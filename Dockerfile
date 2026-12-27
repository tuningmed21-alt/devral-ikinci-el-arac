FROM node:22-slim
WORKDIR /app
COPY package.json package-lock.json ./
RUN npm ci
COPY . .
RUN APP_SECRET=derleme-icin-gecici-deger-0000000000 DATABASE_URL=postgres://yok npx next build
EXPOSE 3000
CMD ["sh", "-c", "npx tsx scripts/migrate.ts && npx tsx scripts/seed.ts && npx next start -p 3000"]
