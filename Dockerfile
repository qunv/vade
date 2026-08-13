# syntax=docker/dockerfile:1.7
FROM golang:1.26.5-bookworm AS build
WORKDIR /workspace

COPY src/core/go.mod src/core/go.sum ./src/core/
COPY src/adapter/go.mod src/adapter/go.sum ./src/adapter/
COPY src/public/go.mod src/public/go.sum ./src/public/
RUN cd src/core && go mod download \
    && cd ../adapter && go mod download \
    && cd ../public && go mod download

COPY src/core ./src/core
COPY src/adapter ./src/adapter
COPY src/public ./src/public
RUN cd src/public \
    && CGO_ENABLED=0 go build -trimpath -buildvcs=false -ldflags='-s -w -buildid=' -o /out/vade-api ./cmd/api \
    && CGO_ENABLED=0 go build -trimpath -buildvcs=false -ldflags='-s -w -buildid=' -o /out/vade-migrate ./cmd/migrate \
    && CGO_ENABLED=0 go build -trimpath -buildvcs=false -ldflags='-s -w -buildid=' -o /out/vade-healthcheck ./cmd/healthcheck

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
