FROM ghcr.io/zeroclaw-labs/zeroclaw:latest

# Copy agent configuration
COPY config.toml /app/config.toml
COPY identity.md /app/identity.md
COPY soul.md /app/soul.md
COPY AGENTS.md /app/AGENTS.md
COPY tools/ /app/tools/

# ZeroClaw uses SQLite memory by default — stored on Fly Volume
# Volume will be mounted at /data by Fly.io
ENV ZEROCLAW_DATA_DIR=/data
ENV ZEROCLAW_MEMORY_BACKEND=sqlite
ENV ZEROCLAW_GATEWAY_PORT=8080
ENV ZEROCLAW_GATEWAY_HOST=::  
# MUST bind IPv6 for Fly.io .internal DNS

EXPOSE 8080

CMD ["zeroclaw", "gateway", "start", "--config", "/app/config.toml"]
