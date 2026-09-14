# 1. Use an official lightweight Linux image that has Node 20 pre-installed
FROM node:20-alpine

# 2. Set the working folder inside the container
WORKDIR /app

# 3. Copy only package files first and install dependencies
COPY package*.json ./
RUN npm install

# 4. Copy the rest of the backend code into the container
COPY . .

# 5. Tell Docker the app listens on port 3000
EXPOSE 3000

# 6. The command that starts our server
CMD ["npm", "start"]