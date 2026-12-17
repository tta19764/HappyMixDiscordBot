#!/usr/bin/env bash
# Builds Discord.Net 3.20.2 with two voice-encryption (DAVE) fixes that no release has yet, as 3.20.3-hm.1 packages
# in vendor/discord-net/packages. Without them the bot joins voice but nobody can hear it:
#  - discord-net/Discord.Net#3288 (merged after 3.20.2): the MLS welcome is rejected ("unrecognized user ID").
#  - discord-net/Discord.Net#3306 (open): transition ids are read in the wrong byte order ("Unexpected transition id").
# Drop this (and vendor/discord-net, nuget.config) once a Discord.Net release has both.
set -euo pipefail
root="$(cd "$(dirname "$0")/.." && pwd)"
work="$(mktemp -d)"
trap 'rm -rf "$work"' EXIT
git clone -q --depth 1 --branch 3.20.2 https://github.com/discord-net/Discord.Net.git "$work/src"
cd "$work/src"
for patch in "$root"/vendor/discord-net/patches/*.diff; do git apply "$patch"; done
out="$root/vendor/discord-net/packages"
rm -f "$out"/*.nupkg
for project in src/Discord.Net.Core src/Discord.Net.Rest tools/Discord.Net.Dave src/Discord.Net.WebSocket src/Discord.Net.Interactions; do
  dotnet pack "$project" -c Release -o "$out" -p:Version=3.20.3-hm.1 -p:ContinuousIntegrationBuild=true -p:Deterministic=true -nologo -v q
done
ls -l "$out"
