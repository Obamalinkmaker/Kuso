# Kuso container. Build: docker build -t kuso .   Run: docker run -p 3000:3000 -v kuso-data:/data kuso
FROM node:22-slim
WORKDIR /app
ENV NODE_ENV=production PORT=3000 HOST=0.0.0.0 DB_PATH=/data/kuso.sqlite
COPY package.json ./
# The package manifest references local vendored tarballs, so they must exist before npm install.
COPY vendor ./vendor
# Build tools: some Scramjet/Wisp dependencies may compile native add-ons (the Scramjet demo's own Dockerfile installs the same).
RUN apt-get update && apt-get install -y --no-install-recommends python3 make g++ ca-certificates git && rm -rf /var/lib/apt/lists/*
# Installs the web proxy packages. The build fails loudly if they cannot be installed, so a deployed site never runs without the proxy.
RUN npm install --omit=dev --no-audit --no-fund
COPY . .
RUN mkdir -p /data && chown -R node:node /data /app
USER node
VOLUME ["/data"]
EXPOSE 3000
HEALTHCHECK --interval=30s --timeout=5s --start-period=40s CMD node -e "fetch('http://127.0.0.1:'+process.env.PORT+'/api/health').then(r=>process.exit(r.ok?0:1)).catch(()=>process.exit(1))"
CMD ["node", "--disable-warning=ExperimentalWarning", "server/index.js"]
