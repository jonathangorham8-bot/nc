FROM node:20-alpine

WORKDIR /app

# Install production deps only
COPY package.json package-lock.json* ./
RUN npm install --production || npm install --no-audit --no-fund

# Copy app
COPY . .

EXPOSE 3000
CMD ["node", "server.js"]
