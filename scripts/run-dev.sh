#!/bin/bash
# ============================================================
# Start the Spring Boot development server
#
# Usage:
#   ./run-dev.sh                    # start from project root (default)
#   ./run-dev.sh my-erp             # start from a sub-directory
#   ./run-dev.sh /abs/path/my-erp   # start from an absolute path
#
# What it does:
#   1. Locate project root (directory containing pom.xml)
#   2. Check java / mvn availability and Java version >= 17
#   3. Check whether port 8080 is already in use
#   4. Warn if application.yml still contains CHANGE_ME
#   5. Run mvn spring-boot:run
#
# What it does NOT do: compile/package, run SQL, start the database
# (start MySQL / PostgreSQL yourself).
# ============================================================

set -e

# ---------- 1. Locate project root ----------
# Script lives under .claude/skills/erp-java-builder/scripts/;
# project root is the caller's current directory or an explicit argument.
TARGET_DIR=${1:-"."}

if [ ! -f "$TARGET_DIR/pom.xml" ]; then
  echo "[ERROR] pom.xml not found: $TARGET_DIR" >&2
  echo "        Run from the project root, or pass the correct path:" >&2
  echo "        ./run-dev.sh /path/to/your-project" >&2
  exit 1
fi

cd "$TARGET_DIR"

# ---------- 2. Environment checks ----------
echo "[CHECK] Checking Java..."
if ! command -v java >/dev/null 2>&1; then
  echo "[ERROR] java not found; please install JDK 17+" >&2
  exit 1
fi

# Extract major version (supports both "17.0.2" and "17")
JAVA_VERSION=$(java -version 2>&1 | head -n1 | sed -E 's/.*version "([0-9]+).*/\1/')
if [ -z "$JAVA_VERSION" ] || [ "$JAVA_VERSION" -lt 17 ]; then
  echo "[ERROR] Java version too old (current $JAVA_VERSION, need 17+)" >&2
  echo "        Spring Boot 3.x does not support Java 8/11" >&2
  exit 1
fi
echo "[OK] Java $JAVA_VERSION"

echo "[CHECK] Checking Maven..."
if ! command -v mvn >/dev/null 2>&1; then
  echo "[ERROR] mvn not found; please install Maven 3.8+" >&2
  exit 1
fi
echo "[OK] $(mvn -v 2>/dev/null | head -n1)"

# ---------- 3. Port check ----------
PORT=$(grep -E '^\s*port:\s*[0-9]+' src/main/resources/application.yml 2>/dev/null \
       | head -n1 | sed -E 's/.*port:\s*([0-9]+).*/\1/')
PORT=${PORT:-8080}

if command -v lsof >/dev/null 2>&1; then
  if lsof -i ":$PORT" -sTCP:LISTEN -t >/dev/null 2>&1; then
    echo "[ERROR] Port $PORT is already in use by:" >&2
    lsof -i ":$PORT" -sTCP:LISTEN >&2
    echo "        Stop that process first, or change server.port in application.yml" >&2
    exit 1
  fi
  echo "[OK] Port $PORT is available"
else
  echo "[WARN] lsof not found; skipping port check"
fi

# ---------- 4. Config check ----------
if grep -q "CHANGE_ME" src/main/resources/application.yml 2>/dev/null; then
  echo "[WARN] application.yml still contains CHANGE_ME; set your database password first" >&2
  echo "       File: src/main/resources/application.yml" >&2
  read -r -p "       Continue anyway? [y/N] " ans
  if [ "$ans" != "y" ] && [ "$ans" != "Y" ]; then
    echo "Cancelled."
    exit 1
  fi
fi

# ---------- 5. Start ----------
echo ""
echo "============================================================"
echo " Starting Spring Boot dev server (port $PORT)"
echo " Visual UI:  http://localhost:$PORT/"
echo " API sample: http://localhost:$PORT/api/items"
echo " Stop server: Ctrl+C"
echo "============================================================"
echo ""

mvn spring-boot:run
