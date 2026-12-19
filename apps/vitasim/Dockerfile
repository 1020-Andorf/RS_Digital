FROM node:24-bookworm-slim
WORKDIR /app
COPY --chown=node:node . .
USER node
ENV PORT=3000 VITASIM_DATA_DIR=/app/data VITASIM_CLOUD_PREVIEW=1
EXPOSE 3000
CMD ["node","app/server.js"]
