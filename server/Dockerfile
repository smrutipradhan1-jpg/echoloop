FROM node:22-slim
WORKDIR /srv
COPY package.json package-lock.json ./
RUN npm ci --omit=dev
COPY src ./src
ENV NODE_ENV=production PORT=8080 DB_PATH=/data/echoloop.db
VOLUME /data
EXPOSE 8080
# Runs as the default user so it can write to the mounted disk at /data.
CMD ["node", "--disable-warning=ExperimentalWarning", "src/index.js"]
