#!/bin/bash
# ============================================================
# 初始化 Spring Boot + MyBatis-Plus 的 Maven 项目骨架
#
# 用法：
#   ./init-project.sh --db mysql my-erp      # 使用 MySQL 8.0
#   ./init-project.sh --db pgsql my-erp      # 使用 PostgreSQL 15+
#   ./init-project.sh --db pgsql             # 在当前目录创建 erp-java/
#   ./init-project.sh --db pgsql /abs/path   # 创建到指定绝对路径
#
# 说明：
#   - 数据库不设默认值，必须显式选择 mysql 或 pgsql（--db 参数或 ERP_DB 环境变量）；
#     交互式终端下未指定时会提示选择，非交互环境未指定则直接报错退出。
#   - 生成的 pom.xml 通过 Maven Profile 管理数据库驱动，只激活所选数据库。
#
# 生成内容：
#   - Maven 标准目录结构（entity/mapper/service/controller/dto/config）
#   - pom.xml（Java 17 + Spring Boot 3.3 + MyBatis-Plus 3.5.7 + 所选数据库驱动）
#   - application.yml（所选数据库连接占位，需用户填写密码）
#   - src/main/resources/static/（可视化前端界面：index.html / styles.css / app.js）
#   - ErpApplication.java（启动类）
#   - .gitignore
#
# 注意：本脚本只生成骨架，不建表、不生成业务代码。
#       建表脚本见 references/schema-mysql.sql / references/schema-pgsql.sql，
#       业务代码由 Agent 按 SKILL.md 生成。
# ============================================================

set -e  # 任一命令失败立即退出

usage() {
  cat <<'EOF'
用法: ./init-project.sh --db <mysql|pgsql> [项目目录]

选项:
  --db <type>    数据库类型，必填（或通过 ERP_DB 环境变量指定）
                 mysql  = MySQL 8.0
                 pgsql  = PostgreSQL 15+（也可写作 postgres / postgresql）
  -h, --help     显示帮助

示例:
  ./init-project.sh --db mysql my-erp
  ./init-project.sh --db pgsql my-erp
  ERP_DB=pgsql ./init-project.sh my-erp
EOF
}

DB_TYPE="${ERP_DB:-}"
PROJECT_DIR=""

# ---------- 0. 解析参数 ----------
while [ $# -gt 0 ]; do
  case "$1" in
    --db)
      if [ $# -lt 2 ]; then
        echo "[ERROR] --db 缺少参数值（mysql 或 pgsql）" >&2
        exit 1
      fi
      DB_TYPE="$2"
      shift 2
      ;;
    --db=*)
      DB_TYPE="${1#*=}"
      shift
      ;;
    -h|--help)
      usage
      exit 0
      ;;
    -*)
      echo "[ERROR] 未知参数: $1" >&2
      usage >&2
      exit 1
      ;;
    *)
      if [ -n "$PROJECT_DIR" ]; then
        echo "[ERROR] 多余的位置参数: $1" >&2
        usage >&2
        exit 1
      fi
      PROJECT_DIR="$1"
      shift
      ;;
  esac
done

# 归一化数据库类型
DB_TYPE=$(echo "$DB_TYPE" | tr '[:upper:]' '[:lower:]')
case "$DB_TYPE" in
  mysql|mariadb)
    DB_TYPE="mysql"
    ;;
  pgsql|postgres|postgresql)
    DB_TYPE="pgsql"
    ;;
  "")
    # 交互式终端下提示选择；非交互环境必须显式指定（不设默认数据库）
    if [ -t 0 ]; then
      echo "请选择数据库类型（不设默认值）："
      echo "  1) mysql  - MySQL 8.0"
      echo "  2) pgsql  - PostgreSQL 15+"
      read -r -p "输入 1 或 2: " DB_CHOICE
      case "$DB_CHOICE" in
        1) DB_TYPE="mysql" ;;
        2) DB_TYPE="pgsql" ;;
        *)
          echo "[ERROR] 无效选择: $DB_CHOICE" >&2
          exit 1
          ;;
      esac
    else
      echo "[ERROR] 未指定数据库类型。请使用 --db mysql 或 --db pgsql（不设默认数据库）" >&2
      usage >&2
      exit 1
    fi
    ;;
  *)
    echo "[ERROR] 不支持的数据库类型: $DB_TYPE（仅支持 mysql 或 pgsql）" >&2
    exit 1
    ;;
esac

PROJECT_DIR=${PROJECT_DIR:-"erp-java"}
PKG_DIR="src/main/java/com/example/erp"
BASE_PKG="com.example.erp"

# ---------- 1. 防覆盖检查 ----------
if [ -d "$PROJECT_DIR" ] && [ -n "$(ls -A "$PROJECT_DIR" 2>/dev/null)" ]; then
  echo "[ERROR] 目录已存在且非空: $PROJECT_DIR" >&2
  echo "        请换一个目录名，或手动确认后删除该目录再重试。" >&2
  exit 1
fi

# ---------- 2. 创建目录结构 ----------
mkdir -p "$PROJECT_DIR/$PKG_DIR"/{entity,mapper,service,controller,dto,config}
mkdir -p "$PROJECT_DIR/src/main/resources"
mkdir -p "$PROJECT_DIR/src/test/java/$BASE_PKG"

# ---------- 3. 生成 pom.xml（按所选数据库激活对应驱动 Profile） ----------
if [ "$DB_TYPE" = "mysql" ]; then
  MYSQL_ACTIVATION="            <activation>
                <activeByDefault>true</activeByDefault>
            </activation>"
  MYSQL_DESC="MySQL 8.0（当前项目所选数据库）"
  PGSQL_ACTIVATION=""
  PGSQL_DESC="PostgreSQL 15+（可选，切换时使用 -Ppgsql）"
else
  MYSQL_ACTIVATION=""
  MYSQL_DESC="MySQL 8.0（可选，切换时使用 -Pmysql）"
  PGSQL_ACTIVATION="            <activation>
                <activeByDefault>true</activeByDefault>
            </activation>"
  PGSQL_DESC="PostgreSQL 15+（当前项目所选数据库）"
fi

cat > "$PROJECT_DIR/pom.xml" <<EOF
<?xml version="1.0" encoding="UTF-8"?>
<project xmlns="http://maven.apache.org/POM/4.0.0"
         xmlns:xsi="http://www.w3.org/2001/XMLSchema-instance"
         xsi:schemaLocation="http://maven.apache.org/POM/4.0.0
                             https://maven.apache.org/xsd/maven-4.0.0.xsd">
    <modelVersion>4.0.0</modelVersion>

    <parent>
        <groupId>org.springframework.boot</groupId>
        <artifactId>spring-boot-starter-parent</artifactId>
        <version>3.3.0</version>
        <relativePath/>
    </parent>

    <groupId>com.example</groupId>
    <artifactId>erp-mvp</artifactId>
    <version>0.0.1-SNAPSHOT</version>
    <name>erp-mvp</name>
    <description>简易 ERP 系统（Spring Boot + MyBatis-Plus，数据库：${DB_TYPE}）</description>

    <properties>
        <java.version>17</java.version>
        <mybatis-plus.version>3.5.7</mybatis-plus.version>
        <db.type>${DB_TYPE}</db.type>
    </properties>

    <dependencies>
        <dependency>
            <groupId>org.springframework.boot</groupId>
            <artifactId>spring-boot-starter-web</artifactId>
        </dependency>

        <dependency>
            <groupId>org.springframework.boot</groupId>
            <artifactId>spring-boot-starter-validation</artifactId>
        </dependency>

        <!-- MyBatis-Plus 必须用 spring-boot3 starter -->
        <dependency>
            <groupId>com.baomidou</groupId>
            <artifactId>mybatis-plus-spring-boot3-starter</artifactId>
            <version>\${mybatis-plus.version}</version>
        </dependency>

        <!-- 数据库驱动由下方 Maven Profile 按所选数据库引入 -->

        <dependency>
            <groupId>org.projectlombok</groupId>
            <artifactId>lombok</artifactId>
            <optional>true</optional>
        </dependency>

        <dependency>
            <groupId>org.springframework.boot</groupId>
            <artifactId>spring-boot-starter-test</artifactId>
            <scope>test</scope>
        </dependency>
    </dependencies>

    <profiles>
        <!-- ${MYSQL_DESC} -->
        <profile>
            <id>mysql</id>
${MYSQL_ACTIVATION}
            <dependencies>
                <dependency>
                    <groupId>com.mysql</groupId>
                    <artifactId>mysql-connector-j</artifactId>
                    <scope>runtime</scope>
                </dependency>
            </dependencies>
        </profile>

        <!-- ${PGSQL_DESC} -->
        <profile>
            <id>pgsql</id>
${PGSQL_ACTIVATION}
            <dependencies>
                <dependency>
                    <groupId>org.postgresql</groupId>
                    <artifactId>postgresql</artifactId>
                    <scope>runtime</scope>
                </dependency>
            </dependencies>
        </profile>
    </profiles>

    <build>
        <plugins>
            <plugin>
                <groupId>org.springframework.boot</groupId>
                <artifactId>spring-boot-maven-plugin</artifactId>
                <configuration>
                    <excludes>
                        <exclude>
                            <groupId>org.projectlombok</groupId>
                            <artifactId>lombok</artifactId>
                        </exclude>
                    </excludes>
                </configuration>
            </plugin>
        </plugins>
    </build>
</project>
EOF

# ---------- 4. 生成 application.yml（按所选数据库配置连接） ----------
if [ "$DB_TYPE" = "mysql" ]; then
  SCHEMA_FILE="references/schema-mysql.sql"
  cat > "$PROJECT_DIR/src/main/resources/application.yml" <<'EOF'
server:
  port: 8080

spring:
  application:
    name: erp-mvp
  datasource:
    url: jdbc:mysql://localhost:3306/erp_mvp?useUnicode=true&characterEncoding=utf8&serverTimezone=Asia/Shanghai
    username: root
    password: CHANGE_ME          # ← 改成你的 MySQL 密码
    driver-class-name: com.mysql.cj.jdbc.Driver

mybatis-plus:
  configuration:
    map-underscore-to-camel-case: true
    log-impl: org.apache.ibatis.logging.stdout.StdOutImpl
  global-config:
    db-config:
      id-type: auto
EOF
else
  SCHEMA_FILE="references/schema-pgsql.sql"
  cat > "$PROJECT_DIR/src/main/resources/application.yml" <<'EOF'
server:
  port: 8080

spring:
  application:
    name: erp-mvp
  datasource:
    url: jdbc:postgresql://localhost:5432/erp_mvp
    username: postgres
    password: CHANGE_ME          # ← 改成你的 PostgreSQL 密码
    driver-class-name: org.postgresql.Driver

mybatis-plus:
  configuration:
    map-underscore-to-camel-case: true
    log-impl: org.apache.ibatis.logging.stdout.StdOutImpl
  global-config:
    db-config:
      id-type: auto
EOF
fi

# ---------- 5. 生成启动类 ----------
cat > "$PROJECT_DIR/$PKG_DIR/ErpApplication.java" <<EOF
package $BASE_PKG;

import org.mybatis.spring.annotation.MapperScan;
import org.springframework.boot.SpringApplication;
import org.springframework.boot.autoconfigure.SpringBootApplication;

@SpringBootApplication
@MapperScan("$BASE_PKG.mapper")
public class ErpApplication {
    public static void main(String[] args) {
        SpringApplication.run(ErpApplication.class, args);
    }
}
EOF

# ---------- 6. 生成 MyBatis-Plus 分页配置 ----------
cat > "$PROJECT_DIR/$PKG_DIR/config/MybatisPlusConfig.java" <<EOF
package $BASE_PKG.config;

import com.baomidou.mybatisplus.extension.plugins.MybatisPlusInterceptor;
import com.baomidou.mybatisplus.extension.plugins.inner.PaginationInnerInterceptor;
import org.springframework.context.annotation.Bean;
import org.springframework.context.annotation.Configuration;

/**
 * MyBatis-Plus 配置：注册分页插件。
 * 不注册分页插件时，selectPage 会返回全量数据（分页失效）。
 * 分页方言由 MyBatis-Plus 根据 JDBC URL 自动识别（MySQL / PostgreSQL 均支持）。
 */
@Configuration
public class MybatisPlusConfig {

    @Bean
    public MybatisPlusInterceptor mybatisPlusInterceptor() {
        MybatisPlusInterceptor interceptor = new MybatisPlusInterceptor();
        interceptor.addInnerInterceptor(new PaginationInnerInterceptor());
        return interceptor;
    }
}
EOF

# ---------- 7. 生成 .gitignore ----------
cat > "$PROJECT_DIR/.gitignore" <<'EOF'
target/
!.mvn/wrapper/maven-wrapper.jar
!**/src/main/**/target/
!**/src/test/**/target/

.idea/
*.iml
.vscode/
.DS_Store

*.log
application-local.yml
EOF

# ---------- 8. 复制前端可视化界面（静态资源，随 Spring Boot 同端口提供） ----------
SCRIPT_DIR="$(cd "$(dirname "$0")" && pwd)"
FRONTEND_DIR="$SCRIPT_DIR/../references/frontend"
if [ -d "$FRONTEND_DIR" ]; then
  mkdir -p "$PROJECT_DIR/src/main/resources/static"
  cp -R "$FRONTEND_DIR/." "$PROJECT_DIR/src/main/resources/static/"
  FRONTEND_STATUS="已复制 references/frontend/ -> src/main/resources/static/"
else
  echo "[WARN] 未找到前端模板目录: $FRONTEND_DIR" >&2
  FRONTEND_STATUS="未复制（请手动复制 references/frontend/* 到 src/main/resources/static/）"
fi

# ---------- 9. 输出结果 ----------
echo ""
echo "============================================================"
echo " 项目骨架已创建: $PROJECT_DIR"
echo " 数据库类型: $DB_TYPE"
echo " 前端界面: $FRONTEND_STATUS"
echo "============================================================"
echo " 目录结构："
echo "   $PROJECT_DIR/"
echo "   ├── pom.xml"
echo "   ├── .gitignore"
echo "   └── src/main/"
echo "       ├── java/$BASE_PKG/"
echo "       │   ├── ErpApplication.java"
echo "       │   ├── config/MybatisPlusConfig.java"
echo "       │   ├── entity/  mapper/  service/  controller/  dto/"
echo "       └── resources/"
echo "           ├── application.yml"
echo "           └── static/  (index.html / styles.css / app.js)"
echo ""
echo " 下一步："
echo "   1. 编辑 application.yml 填写 $DB_TYPE 密码"
echo "   2. 执行建表脚本: $SCHEMA_FILE"
echo "   3. cd $PROJECT_DIR && mvn spring-boot:run"
echo "   4. 浏览器打开可视化界面: http://localhost:8080/"
echo "============================================================"
