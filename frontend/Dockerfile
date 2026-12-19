# Contentor do frontend (React), em duas fases:
#   1. um contentor Node compila o React (o mesmo que "npm run build");
#   2. um Nginx pequeno só entrega os ficheiros compilados (pasta dist).

# ---------- Fase 1: compilar ----------
FROM node:22-alpine AS build
WORKDIR /app
COPY package.json package-lock.json ./
RUN npm ci
COPY . .
RUN npm run build

# ---------- Fase 2: servir ----------
FROM nginx:alpine
# Nome desta instância (o compose define frontend-1 ou frontend-2)
ENV INSTANCIA=frontend
# Ao arrancar, o Nginx da imagem troca ${INSTANCIA} pelo valor certo
COPY nginx.conf /etc/nginx/templates/default.conf.template
COPY --from=build /app/dist /usr/share/nginx/html
EXPOSE 80