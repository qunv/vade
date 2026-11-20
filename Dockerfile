# syntax=docker/dockerfile:1.7
FROM node:24-bookworm-slim AS web
WORKDIR /workspace/frontend
COPY frontend/package.json frontend/package-lock.json ./
RUN npm ci
COPY frontend/ ./
RUN npm run build:web

FROM golang:1.26.11-bookworm AS build
WORKDIR /workspace

COPY src/go.mod src/go.sum ./src/
RUN cd src && go mod download

COPY src/core ./src/core
COPY src/adapter ./src/adapter
COPY src/public ./src/public
COPY --from=web /workspace/frontend/dist/web ./src/public/webui/dist
RUN cd src \
    && CGO_ENABLED=0 go build -trimpath -buildvcs=false -ldflags='-s -w -buildid=' -o /out/vade-api ./public/cmd/api \
    && CGO_ENABLED=0 go build -trimpath -buildvcs=false -ldflags='-s -w -buildid=' -o /out/vade-migrate ./public/cmd/migrate \
    && CGO_ENABLED=0 go build -trimpath -buildvcs=false -ldflags='-s -w -buildid=' -o /out/vade-healthcheck ./public/cmd/healthcheck

FROM scratch
WORKDIR /app
COPY --from=build /etc/ssl/certs/ca-certificates.crt /etc/ssl/certs/ca-certificates.crt
COPY --from=build /usr/share/zoneinfo /usr/share/zoneinfo
COPY --from=build /out/vade-api /app/bin/vade-api
COPY --from=build /out/vade-migrate /app/bin/vade-migrate
COPY --from=build /out/vade-healthcheck /app/bin/vade-healthcheck
COPY src/public/config/default.yaml /app/config/default.yaml
COPY src/public/config/production.example.yaml /app/config/production.example.yaml
COPY src/migrations /app/migrations

USER 65532:65532
EXPOSE 18081
HEALTHCHECK --interval=30s --timeout=3s --start-period=5s --retries=3 CMD ["/app/bin/vade-healthcheck"]
ENTRYPOINT ["/app/bin/vade-api"]
