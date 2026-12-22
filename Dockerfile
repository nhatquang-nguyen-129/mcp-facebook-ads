# Image cho Cloud Run. Không chứa bí mật: token, ID tài khoản, khoá ký đọc từ Secret Manager lúc chạy.
FROM node:20-slim
WORKDIR /app
ENV NODE_ENV=production
COPY package.json package-lock.json ./
RUN npm ci --omit=dev && npm cache clean --force
COPY src ./src
COPY rules ./rules
COPY templates ./templates
USER node
EXPOSE 8080
CMD ["node", "src/server.js"]
