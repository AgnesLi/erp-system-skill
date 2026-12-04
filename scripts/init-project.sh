#!/bin/bash
# ============================================================
# 初始化 Spring Boot + MyBatis-Plus 的 Maven 项目骨架
#
# 用法：
#   ./init-project.sh                    # 在当前目录创建 erp-java/
#   ./init-project.sh my-erp             # 创建 my-erp/
#   ./init-project.sh /abs/path/my-erp   # 创建到指定绝对路径
#
# 生成内容：
#   - Maven 标准目录结构（entity/mapper/service/controller/dto/config）
#   - pom.xml（Java 17 + Spring Boot 3.3 + MyBatis-Plus 3.5.7 + MySQL）
#   - application.yml（MySQL 连接占位，需用户填写密码）
#   - ErpApplication.java（启动类）
#   - .gitignore
#
# 注意：本脚本只生成骨架，不建表、不生成业务代码。
#       建表见 references/schema.sql，业务代码由 Agent 按 SKILL.md 生成。
# ============================================================

set -e  # 任一命令失败立即退出

PROJECT_DIR=${1:-"erp-java"}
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

# ---------- 3. 生成 pom.xml ----------
cat > "$PROJECT_DIR/pom.xml" <<'EOF'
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
    <description>简易 ERP 系统（Spring Boot + MyBatis-Plus）</description>

    <properties>
        <java.version>17</java.version>
        <mybatis-plus.version>3.5.7</mybatis-plus.version>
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
            <version>${mybatis-plus.version}</version>
        </dependency>

        <dependency>
            <groupId>com.mysql</groupId>
            <artifactId>mysql-connector-j</artifactId>
            <scope>runtime</scope>
        </dependency>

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

# ---------- 4. 生成 application.yml ----------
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

# ---------- 8. 输出结果 ----------
echo ""
echo "============================================================"
echo " 项目骨架已创建: $PROJECT_DIR"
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
echo "       └── resources/application.yml"
echo ""
echo " 下一步："
echo "   1. 编辑 application.yml 填写 MySQL 密码"
echo "   2. 执行 references/schema.sql 建表"
echo "   3. cd $PROJECT_DIR && mvn spring-boot:run"
echo "============================================================"