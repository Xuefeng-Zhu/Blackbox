FROM node:24.14.1-bookworm-slim
ENV NEXT_TELEMETRY_DISABLED=1
WORKDIR /replay
RUN npm init -y && npm install --ignore-scripts --no-fund --no-audit --save-exact next@16.5.3 react@19.3.1 react-dom@19.3.1 typescript@6.0.3 @types/react@19 @types/node@24 && npm cache clean --force
