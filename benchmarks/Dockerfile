FROM node:24.11.1-bookworm-slim@sha256:44b49d6e2d23f6754fb084ef9d34ff14590343ad1ee168f8acf8f7bc9fccde2f
ENV LANG=C.UTF-8 LC_ALL=C.UTF-8 TZ=UTC DISPLAY=:99
RUN node -e 'process.stdout.write(require("node:tls").rootCertificates.join("\n") + "\n")' > /tmp/apt-roots.pem \
    && rm /etc/apt/sources.list.d/debian.sources \
    && printf '%s\n' \
      'deb [check-valid-until=no] https://snapshot.debian.org/archive/debian/20251128T000000Z/ bookworm main' \
      'deb [check-valid-until=no] https://snapshot.debian.org/archive/debian-security/20251128T000000Z/ bookworm-security main' \
      > /etc/apt/sources.list \
    && apt-get -o Acquire::https::CaInfo=/tmp/apt-roots.pem update \
    && apt-get -o Acquire::https::CaInfo=/tmp/apt-roots.pem install -y --no-install-recommends \
      ca-certificates fonts-dejavu-core libasound2 libatk-bridge2.0-0 libatk1.0-0 libatspi2.0-0 \
      libcups2 libdbus-1-3 libdrm2 libegl1 libgbm1 libglib2.0-0 libgtk-3-0 libnspr4 libnss3 \
      libpango-1.0-0 libvulkan1 libx11-6 libx11-xcb1 libxcb1 libxcomposite1 libxdamage1 \
      libxext6 libxfixes3 libxkbcommon0 libxrandr2 unzip x11-utils xvfb \
    && rm -rf /var/lib/apt/lists/* /tmp/apt-roots.pem
ARG CFT_ZIP_SHA256
# Supply a named local context "cft" containing the pinned archive (not the download URL).
RUN --mount=type=bind,from=cft,source=/chrome-linux64.zip,target=/tmp/chrome-linux64.zip \
    test "${#CFT_ZIP_SHA256}" -eq 64 \
    && printf '%s  %s\n' "$CFT_ZIP_SHA256" /tmp/chrome-linux64.zip | sha256sum --check --strict \
    && unzip -q /tmp/chrome-linux64.zip -d /opt \
    && test "$(/opt/chrome-linux64/chrome --version | sed 's/[[:space:]]*$//')" = 'Google Chrome for Testing 158.0.8127.88'
WORKDIR /work/benchmarks
COPY benchmarks/package.json benchmarks/package-lock.json ./
RUN npm ci --ignore-scripts --no-audit --no-fund
COPY benchmarks/harness/ ./harness/
COPY benchmarks/fixtures/ ./fixtures/
COPY benchmarks/budgets.json ./budgets.json
USER node
ENTRYPOINT ["node", "harness/worker.mjs"]
CMD ["preflight"]
