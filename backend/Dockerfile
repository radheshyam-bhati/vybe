# =============================================================================
# Vybe Backend — Docker Image
# =============================================================================
# Multi-stage build:
#   Stage 1 (builder): Compile and package with Maven + JDK 21
#   Stage 2 (runtime): Run the JAR with JRE 21 (slim image)
#
# Usage:
#   docker build -t vybe-backend ./backend
#   docker run -p 8080:8080 \
#     -e SPRING_PROFILES_ACTIVE=prod \
#     -e DATABASE_URL=jdbc:postgresql://host.docker.internal:5432/vybe \
#     -e DATABASE_USERNAME=vybe_user \
#     -e DATABASE_PASSWORD=vybe_pass \
#     vybe-backend
#
# Or better: use docker-compose.yml at the project root.
# =============================================================================

# ── Stage 0: Build the React frontend ───────────────────────────────────────
FROM node:22-alpine AS frontend

WORKDIR /fe

# Install deps first for layer caching
COPY frontend/package.json frontend/package-lock.json* ./
RUN if [ -f package-lock.json ]; then npm ci; else npm install; fi

COPY frontend/ ./
RUN npm run build

# ── Stage 1: Build ───────────────────────────────────────────────────────────
FROM maven:3.9-eclipse-temurin-21-alpine AS builder

WORKDIR /build

# Copy only POM first to leverage Docker layer caching for dependencies
COPY backend/pom.xml backend/pom.xml
RUN mvn dependency:go-offline -B -q -f backend/pom.xml \
    -Dmaven.artifact.threads=2 -Daether.connector.basic.threads=2 -Dmaven.wagon.http.retryHandler.count=5 || true

# Copy source and the prebuilt frontend bundle (copied by maven-resources-plugin)
COPY backend/src backend/src
COPY --from=frontend /fe/dist frontend/dist

# Build from backend/ so ../frontend resolves correctly.
# frontend-build profile is disabled: dist already exists from the node stage.
RUN mvn clean package -DskipTests -B -q -f backend/pom.xml -P '!frontend-build' \
    -Dmaven.artifact.threads=2 -Daether.connector.basic.threads=2 -Dmaven.wagon.http.retryHandler.count=5

# ── Stage 2: Runtime ─────────────────────────────────────────────────────────
FROM eclipse-temurin:21-jre-alpine

WORKDIR /app

# Add non-root user for security
RUN addgroup -S vybe && adduser -S vybe -G vybe

# Copy the built JAR from Stage 1
COPY --from=builder /build/backend/target/vybe-backend-1.0.0-SNAPSHOT.jar app.jar

# Create uploads and quarantine directories with proper permissions
RUN mkdir -p /data/uploads /data/quarantine && chown -R vybe:vybe /data/uploads /data/quarantine

# Switch to non-root user
USER vybe:vybe

# Health check — bind to $PORT (Render injects it for web services; default
# 8080 matches docker-compose and local runs).
HEALTHCHECK --interval=15s --timeout=5s --retries=3 \
    CMD wget --no-verbose --tries=1 --spider http://localhost:${PORT:-8080}/api/health || exit 1

EXPOSE 8080

# Tune JVM for 512MB / low-CPU containers (fast startup, bounded RSS, prevents Render port-scan timeout)
ENTRYPOINT ["java", "-XX:+UseSerialGC", "-Xss512k", "-Xmx320m", "-XX:MaxMetaspaceSize=128m", "-XX:TieredStopAtLevel=1", "-Djava.security.egd=file:/dev/./urandom", "-jar", "app.jar"]
