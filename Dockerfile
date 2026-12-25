# Image cho Cloud Run. Không chứa bí mật: token, ID tài khoản, khoá ký đọc từ Secret Manager lúc chạy.
FROM node:20-slim
WORKDIR /app
ENV NODE_ENV=production
COPY package.json package-lock.json ./
RUN npm ci --omit=dev && npm cache clean --force
COPY src ./src
COPY rules ./rules
# Rule của tài khoản thử (RULES_ROOT=rules-test). Khi xoá thư mục rules-test thì xoá cả dòng này.
COPY rules-test ./rules-test
COPY templates ./templates
# gcloud builds submit giữ nguyên quyền file ở máy: file 600 (ví dụ ảnh logo) thì user node không đọc được và server không khởi động.
RUN chmod -R a+rX /app/src /app/rules /app/rules-test /app/templates
USER node
EXPOSE 8080
CMD ["node", "src/server.js"]
