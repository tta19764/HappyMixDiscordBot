FROM mcr.microsoft.com/dotnet/sdk:10.0.402 AS build
WORKDIR /source

# Restore from project files first so NuGet packages remain cached when only source code changes.
COPY Directory.Build.props global.json nuget.config ./
COPY vendor/discord-net/packages/ vendor/discord-net/packages/
COPY src/HappyMix.Bot/HappyMix.Bot.csproj src/HappyMix.Bot/
COPY src/HappyMix.Application/HappyMix.Application.csproj src/HappyMix.Application/
COPY src/HappyMix.Domain/HappyMix.Domain.csproj src/HappyMix.Domain/
COPY src/HappyMix.Infrastructure/HappyMix.Infrastructure.csproj src/HappyMix.Infrastructure/
RUN dotnet restore src/HappyMix.Bot/HappyMix.Bot.csproj

COPY src/ src/
RUN dotnet publish src/HappyMix.Bot/HappyMix.Bot.csproj \
    --configuration Release \
    --output /app/publish \
    --no-restore \
    /p:UseAppHost=false

FROM mcr.microsoft.com/dotnet/aspnet:10.0.2 AS final
ARG TARGETARCH
WORKDIR /app

USER root
# Voice for the soundpad: opus and libsodium from the distribution (linked under the names Discord.Net loads), ffmpeg to
# convert and decode sounds, and Discord's prebuilt libdave for DAVE end-to-end voice encryption, checked by its SHA-256.
ARG LIBDAVE_RELEASE=v1.3.0%2Fcpp
ARG LIBDAVE_SHA256_ARM64=024bb556da335c884471256bcb30e4871e19b0a63aaaf9eec9898f83d8e5f81c
ARG LIBDAVE_SHA256_X64=096e2b4cb64f4c9a5551b954ff717a89db7c5fe94e901860c339dd98d6f2c15d
RUN set -eux; \
    apt-get update; \
    apt-get install -y --no-install-recommends libopus0 libsodium23 libstdc++6 ffmpeg ca-certificates curl unzip; \
    case "${TARGETARCH:-amd64}" in \
        arm64) asset=Linux-ARM64; sum="$LIBDAVE_SHA256_ARM64" ;; \
        amd64) asset=Linux-X64; sum="$LIBDAVE_SHA256_X64" ;; \
        *) echo "No libdave build for $TARGETARCH" >&2; exit 1 ;; \
    esac; \
    curl -fsSL -o /tmp/libdave.zip "https://github.com/discord/libdave/releases/download/$LIBDAVE_RELEASE/libdave-$asset-boringssl.zip"; \
    echo "$sum  /tmp/libdave.zip" | sha256sum -c -; \
    mkdir /tmp/libdave; unzip -q /tmp/libdave.zip -d /tmp/libdave; \
    cp "$(find /tmp/libdave -type f -name 'libdave*.so*' | head -n 1)" /app/libdave.so; \
    ln -s "$(ldconfig -p | awk '/libopus\.so\.0 /{print $NF; exit}')" /app/libopus.so; \
    ln -s "$(ldconfig -p | awk '/libsodium\.so\.[0-9]+ /{print $NF; exit}')" /app/libsodium.so; \
    test -s /app/libdave.so; test -e /app/libopus.so; test -e /app/libsodium.so; \
    apt-get purge -y curl unzip; apt-get autoremove -y; \
    rm -rf /tmp/libdave /tmp/libdave.zip /var/lib/apt/lists/*

# Named volumes inherit this writable directory on first creation.
RUN mkdir -p /app/data && chown app:app /app/data
ENV Storage__DatabasePath=/app/data/happymix.db

# The official .NET runtime image provides the non-root "app" user.
USER app
COPY --from=build --chown=app:app /app/publish ./

ENTRYPOINT ["dotnet", "HappyMix.Bot.dll"]
