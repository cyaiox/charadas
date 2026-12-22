FROM oven/bun:1.3.8 AS site
WORKDIR /app
COPY package.json bun.lock ./
RUN bun install --frozen-lockfile
COPY styles styles
COPY scripts scripts
COPY public public
RUN bun run build
RUN find public -type f \( -name '*.html' -o -name '*.css' -o -name '*.js' -o -name '*.svg' \) -exec gzip -9 --keep {} +

FROM golang:1.27-alpine AS server
WORKDIR /app
COPY go.mod go.sum ./
RUN go mod download
COPY server server
RUN CGO_ENABLED=0 go build -trimpath -ldflags="-s -w" -o /party ./server

FROM scratch
COPY --from=server /party /party
COPY --from=site /app/public /public
USER 65534
ENTRYPOINT ["/party"]
