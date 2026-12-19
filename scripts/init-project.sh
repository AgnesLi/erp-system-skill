#!/bin/bash
# ============================================================
# Initialize a Spring Boot + MyBatis-Plus Maven project skeleton
#
# Usage:
#   ./init-project.sh --db mysql my-erp      # MySQL 8.0
#   ./init-project.sh --db pgsql my-erp      # PostgreSQL 15+
#   ./init-project.sh --db pgsql             # creates erp-java/ in current dir
#   ./init-project.sh --db pgsql /abs/path   # create at absolute path
#
# Notes:
#   - No default database: mysql or pgsql must be selected explicitly
#     (--db option or ERP_DB environment variable). Interactive terminals
#     prompt for a choice; non-interactive runs fail without a selection.
#   - Generated pom.xml manages database drivers with Maven profiles and
#     activates only the selected database.
#
# Generated files:
#   - Standard Maven directories (entity/mapper/service/controller/dto/config)
#   - pom.xml (Java 17 + Spring Boot 3.3 + MyBatis-Plus 3.5.7 + selected DB driver)
#   - application.yml (selected database connection placeholder; set your password)
#   - src/main/resources/static/ (visual frontend: index.html / styles.css / i18n.js / app.js)
#   - ErpApplication.java (entry point)
#   - .gitignore
#
# Note: this script only creates the skeleton; it does not run SQL or generate
#       business code. See references/schema-mysql.sql / schema-pgsql.sql and
#       SKILL.md for the next steps.
# ============================================================

set -e  # exit immediately on any command failure

usage() {
  cat <<'EOF'
Usage: ./init-project.sh --db <mysql|pgsql> [project-dir]

Options:
  --db <type>    Database type, required (or use ERP_DB env var)
                 mysql  = MySQL 8.0
                 pgsql  = PostgreSQL 15+ (also accepts postgres / postgresql)
  -h, --help     Show this help

Examples:
  ./init-project.sh --db mysql my-erp
  ./init-project.sh --db pgsql my-erp
  ERP_DB=pgsql ./init-project.sh my-erp
EOF
}

DB_TYPE="${ERP_DB:-}"
PROJECT_DIR=""

# ---------- 0. Parse arguments ----------
while [ $# -gt 0 ]; do
  case "$1" in
    --db)
      if [ $# -lt 2 ]; then
        echo "[ERROR] --db requires a value (mysql or pgsql)" >&2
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
      echo "[ERROR] Unknown option: $1" >&2
      usage >&2
      exit 1
      ;;
    *)
      if [ -n "$PROJECT_DIR" ]; then
        echo "[ERROR] Unexpected extra argument: $1" >&2
        usage >&2
        exit 1
      fi
      PROJECT_DIR="$1"
      shift
      ;;
  esac
done

# Normalize database type
DB_TYPE=$(echo "$DB_TYPE" | tr '[:upper:]' '[:lower:]')
case "$DB_TYPE" in
  mysql|mariadb)
    DB_TYPE="mysql"
    ;;
  pgsql|postgres|postgresql)
    DB_TYPE="pgsql"
    ;;
  "")
    # Interactive terminals prompt; non-interactive runs must specify explicitly
    if [ -t 0 ]; then
      echo "Select database type (no default):"
      echo "  1) mysql  - MySQL 8.0"
      echo "  2) pgsql  - PostgreSQL 15+"
      read -r -p "Enter 1 or 2: " DB_CHOICE
      case "$DB_CHOICE" in
        1) DB_TYPE="mysql" ;;
        2) DB_TYPE="pgsql" ;;
        *)
          echo "[ERROR] Invalid choice: $DB_CHOICE" >&2
          exit 1
          ;;
      esac
    else
      echo "[ERROR] Database type not specified. Use --db mysql or --db pgsql (no default database)" >&2
      usage >&2
      exit 1
    fi
    ;;
  *)
    echo "[ERROR] Unsupported database type: $DB_TYPE (only mysql or pgsql)" >&2
    exit 1
    ;;
esac

PROJECT_DIR=${PROJECT_DIR:-"erp-java"}
PKG_DIR="src/main/java/com/example/erp"
BASE_PKG="com.example.erp"

# ---------- 1. Overwrite protection ----------
if [ -d "$PROJECT_DIR" ] && [ -n "$(ls -A "$PROJECT_DIR" 2>/dev/null)" ]; then
  echo "[ERROR] Directory already exists and is not empty: $PROJECT_DIR" >&2
  echo "        Choose another directory name, or remove it manually and retry." >&2
  exit 1
fi

# ---------- 2. Create directory structure ----------
mkdir -p "$PROJECT_DIR/$PKG_DIR"/{entity,mapper,service,controller,dto,config}
mkdir -p "$PROJECT_DIR/src/main/resources"
mkdir -p "$PROJECT_DIR/src/test/java/$BASE_PKG"

# ---------- 3. Generate pom.xml (activate driver profile for selected database) ----------
if [ "$DB_TYPE" = "mysql" ]; then
  MYSQL_ACTIVATION="            <activation>
                <activeByDefault>true</activeByDefault>
            </activation>"
  MYSQL_DESC="MySQL 8.0 (selected database)"
  PGSQL_ACTIVATION=""
  PGSQL_DESC="PostgreSQL 15+ (optional; switch with -Ppgsql)"
else
  MYSQL_ACTIVATION=""
  MYSQL_DESC="MySQL 8.0 (optional; switch with -Pmysql)"
  PGSQL_ACTIVATION="            <activation>
                <activeByDefault>true</activeByDefault>
            </activation>"
  PGSQL_DESC="PostgreSQL 15+ (selected database)"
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
    <description>Simple ERP system (Spring Boot + MyBatis-Plus, database: ${DB_TYPE})</description>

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

        <!-- MyBatis-Plus must use the spring-boot3 starter -->
        <dependency>
            <groupId>com.baomidou</groupId>
            <artifactId>mybatis-plus-spring-boot3-starter</artifactId>
            <version>\${mybatis-plus.version}</version>
        </dependency>

        <!-- Database driver is provided by the Maven profile below -->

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

# ---------- 4. Generate application.yml (connection config for selected database) ----------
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
    password: CHANGE_ME          # <- replace with your MySQL password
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
    password: CHANGE_ME          # <- replace with your PostgreSQL password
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

# ---------- 5. Generate application entry point ----------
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

# ---------- 6. Generate MyBatis-Plus pagination config ----------
cat > "$PROJECT_DIR/$PKG_DIR/config/MybatisPlusConfig.java" <<EOF
package $BASE_PKG.config;

import com.baomidou.mybatisplus.extension.plugins.MybatisPlusInterceptor;
import com.baomidou.mybatisplus.extension.plugins.inner.PaginationInnerInterceptor;
import org.springframework.context.annotation.Bean;
import org.springframework.context.annotation.Configuration;

/**
 * MyBatis-Plus config: register pagination plugin.
 * Without this plugin selectPage returns all rows (pagination has no effect).
 * Pagination dialect is auto-detected from JDBC URL (MySQL / PostgreSQL).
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

# ---------- 7. Generate .gitignore ----------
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

# ---------- 8. Copy visual frontend (static assets served by Spring Boot) ----------
SCRIPT_DIR="$(cd "$(dirname "$0")" && pwd)"
FRONTEND_DIR="$SCRIPT_DIR/../references/frontend"
if [ -d "$FRONTEND_DIR" ]; then
  mkdir -p "$PROJECT_DIR/src/main/resources/static"
  cp -R "$FRONTEND_DIR/." "$PROJECT_DIR/src/main/resources/static/"
  FRONTEND_STATUS="copied references/frontend/ -> src/main/resources/static/"
else
  echo "[WARN] Frontend template directory not found: $FRONTEND_DIR" >&2
  FRONTEND_STATUS="not copied (manually copy references/frontend/* to src/main/resources/static/)"
fi

# ---------- 9. Print result ----------
echo ""
echo "============================================================"
echo " Project skeleton created: $PROJECT_DIR"
echo " Database type: $DB_TYPE"
echo " Frontend UI: $FRONTEND_STATUS"
echo "============================================================"
echo " Directory structure:"
echo "   $PROJECT_DIR/"
echo "   |-- pom.xml"
echo "   |-- .gitignore"
echo "   +-- src/main/"
echo "       |-- java/$BASE_PKG/"
echo "       |   |-- ErpApplication.java"
echo "       |   |-- config/MybatisPlusConfig.java"
echo "       |   +-- entity/  mapper/  service/  controller/  dto/"
echo "       +-- resources/"
echo "           |-- application.yml"
echo "           +-- static/  (index.html / styles.css / i18n.js / app.js)"
echo ""
echo " Next steps:"
echo "   1. Edit application.yml and set the $DB_TYPE password"
echo "   2. Run schema script: $SCHEMA_FILE"
echo "   3. cd $PROJECT_DIR && mvn spring-boot:run"
echo "   4. Open visual UI: http://localhost:8080/"
echo "============================================================"
