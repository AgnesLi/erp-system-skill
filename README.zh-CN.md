# erp-java-builder - 简易 Java ERP 系统 Skill

[English](README.md) | [简体中文](README.zh-CN.md)

一个用于快速搭建 Spring Boot 3 + MyBatis-Plus ERP 后端的 Claude Code Skill。
数据库不固定为 MySQL：同时支持 **MySQL 8.0** 和 **PostgreSQL 15+（pgsql，可选）**，由用户显式选择（不设默认值）。
覆盖四个核心模块——**物料主数据、采购收货、库存管理、销售出库**——形成完整的进销存闭环。
内置原生 HTML/CSS/JS 可视化前端（无需 Node 构建），启动后端后访问 `http://localhost:8080/` 即可使用。顶部栏语言按钮可在中英文之间切换整个界面，并通过 `localStorage` 记住用户选择。

所有生成的代码、注释、消息、界面文本、种子数据和参考文档均使用英文/ASCII，以最大程度兼容 Windows 下非 UTF8 代码页的终端。本 README 提供中文翻译版 `README.zh-CN.md`。

---

## 目录结构

```text
erp-java-builder/
|-- README.md                       # 英文说明（供人阅读，Agent 不读取）
|-- README.zh-CN.md                 # 中文说明（本文件）
|-- SKILL.md                        # Agent 入口（核心指令）
|-- references/                     # 参考资源（按需读取）
|   |-- schema-mysql.sql            # MySQL 8.0 建表脚本
|   |-- schema-pgsql.sql            # PostgreSQL 15+ 建表脚本（纯 ASCII）
|   |-- Entities.md                 # 实体字段契约 + stock_moves 符号规则
|   |-- pom-template.xml            # Maven 依赖模板（mysql / pgsql 驱动 Profile）
|   |-- services/                   # 业务逻辑参考实现
|   |   |-- ItemService.java        # 物料 CRUD（SKU 唯一、删除引用检查）
|   |   |-- PurchaseService.java    # 采购收货增加库存
|   |   |-- InventoryService.java   # 库存调整 + 低库存预警
|   |   `-- SalesService.java       # 销售出库扣减库存（含库存校验）
|   |-- dto/                        # 请求体参考
|   |   |-- PurchaseOrderRequest.java
|   |   `-- SalesOrderRequest.java
|   |-- controllers/                # 接口层参考实现
|   |   |-- ItemController.java
|   |   |-- PurchaseController.java
|   |   |-- InventoryController.java
|   |   |-- SalesController.java
|   |   `-- GlobalExceptionHandler.java  # 全局异常处理（400/409/500）
|   `-- frontend/                   # 可视化前端（复制到 src/main/resources/static/）
|       |-- index.html              # 页面入口（侧边栏 + 5 个视图）
|       |-- styles.css              # 界面样式
|       |-- i18n.js                 # 中英文词典（Unicode 转义保存）
|       `-- app.js                  # 交互逻辑（fetch /api/**、语言切换）
`-- scripts/                        # 可执行脚本（Agent 通过 bash 调用）
    |-- init-project.sh             # 初始化 Maven 项目骨架（--db mysql|pgsql）
    `-- run-dev.sh                  # 启动 Spring Boot 开发服务
```
