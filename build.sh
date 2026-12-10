#!/usr/bin/env bash
# Build the SPA and package it into the Mule application JAR.
# Needs Node 20+, Maven 3.9+ and a JDK 17 (the Mule Maven plugin rejects Java 21).
set -euo pipefail
cd "$(dirname "$0")"

(cd ui && npm ci && npm run build)

rm -rf mule/src/main/resources/dist
cp -r ui/dist mule/src/main/resources/dist

(cd mule && mvn -B clean package -DskipTests)
ls -l mule/target/*-mule-application.jar
