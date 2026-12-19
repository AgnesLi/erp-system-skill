#!/bin/bash
# ============================================================
# 启动 Spring Boot 开发服务
#
# 用法：
#   ./run-dev.sh                    # 在项目根目录启动（默认）
#   ./run-dev.sh my-erp             # 在指定子目录启动
#   ./run-dev.sh /abs/path/my-erp   # 在指定绝对路径启动
#
# 做的事：
#   1. 定位项目根目录（含 pom.xml 的目录）
#   2. 检查 java / mvn 是否可用、Java 版本是否 ≥ 17
#   3. 检查 8080 端口是否被占用
#   4. 检查 application.yml 里的 CHANGE_ME 是否未改
#   5. 执行 mvn spring-boot:run
#
# 不做的事：不编译打包、不建表、不启动数据库（MySQL / PostgreSQL 均由用户自行启动）。
# ============================================================

set -e

# ---------- 1. 定位项目根目录 ----------
# 脚本在 .claude/skills/erp-java-builder/scripts/ 下，
# 项目根目录是调用者当前目录，或显式传入的参数。
TARGET_DIR=${1:-"."}

if [ ! -f "$TARGET_DIR/pom.xml" ]; then
  echo "[ERROR] 未找到 pom.xml: $TARGET_DIR" >&2
  echo "        请在项目根目录执行，或传入正确路径：" >&2
  echo "        ./run-dev.sh /path/to/your-project" >&2
  exit 1
fi

cd "$TARGET_DIR"

# ---------- 2. 环境检查 ----------
echo "[CHECK] 检查 Java 环境..."
if ! command -v java >/dev/null 2>&1; then
  echo "[ERROR] 未找到 java，请安装 JDK 17+" >&2
  exit 1
fi

# 提取主版本号（兼容 "17.0.2" 和 "17" 两种输出）
JAVA_VERSION=$(java -version 2>&1 | head -n1 | sed -E 's/.*version "([0-9]+).*/\1/')
if [ -z "$JAVA_VERSION" ] || [ "$JAVA_VERSION" -lt 17 ]; then
  echo "[ERROR] Java 版本过低（当前 $JAVA_VERSION，需要 17+）" >&2
  echo "        Spring Boot 3.x 不支持 Java 8/11" >&2
  exit 1
fi
echo "[OK] Java $JAVA_VERSION"

echo "[CHECK] 检查 Maven..."
if ! command -v mvn >/dev/null 2>&1; then
  echo "[ERROR] 未找到 mvn，请安装 Maven 3.8+" >&2
  exit 1
fi
echo "[OK] $(mvn -v 2>/dev/null | head -n1)"

# ---------- 3. 端口检查 ----------
PORT=$(grep -E '^\s*port:\s*[0-9]+' src/main/resources/application.yml 2>/dev/null \
       | head -n1 | sed -E 's/.*port:\s*([0-9]+).*/\1/')
PORT=${PORT:-8080}

if command -v lsof >/dev/null 2>&1; then
  if lsof -i ":$PORT" -sTCP:LISTEN -t >/dev/null 2>&1; then
    echo "[ERROR] 端口 $PORT 已被占用，占用进程：" >&2
    lsof -i ":$PORT" -sTCP:LISTEN >&2
    echo "        请先停止该进程，或修改 application.yml 的 server.port" >&2
    exit 1
  fi
  echo "[OK] 端口 $PORT 可用"
else
  echo "[WARN] 未找到 lsof，跳过端口检查"
fi

# ---------- 4. 配置检查 ----------
if grep -q "CHANGE_ME" src/main/resources/application.yml 2>/dev/null; then
  echo "[WARN] application.yml 中仍有 CHANGE_ME，请先填写数据库密码（MySQL / PostgreSQL）" >&2
  echo "       文件位置: src/main/resources/application.yml" >&2
  read -r -p "       仍要继续启动吗？[y/N] " ans
  if [ "$ans" != "y" ] && [ "$ans" != "Y" ]; then
    echo "已取消。"
    exit 1
  fi
fi

# ---------- 5. 启动 ----------
echo ""
echo "============================================================"
echo " 启动 Spring Boot 开发服务（端口 $PORT）"
echo " 可视化界面: http://localhost:$PORT/"
echo " 接口示例:   http://localhost:$PORT/api/items"
echo " 停止服务: Ctrl+C"
echo "============================================================"
echo ""

mvn spring-boot:run