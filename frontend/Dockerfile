# 1. Start with Node 20
FROM node:20-alpine

# 2. Set working folder
WORKDIR /app

# 3. Cache dependencies
COPY package*.json ./
RUN npm install

# 4. Copy frontend source code
COPY . .

# 5. Vite runs on port 5173
EXPOSE 5173

# 6. Start Vite server accepting connections from outside the container
CMD ["npm", "run", "dev", "--", "--host", "0.0.0.0"]