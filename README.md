# erp-java-builder —— 简易 Java ERP 系统 Skill

一个 Claude Code Skill，用于快速搭建 Spring Boot 3 + MyBatis-Plus + MySQL 的简易 ERP 后端。
覆盖**物料主数据、采购收货、库存管理、销售出库**四个核心模块，形成完整进销存闭环。

---

## 目录结构

```text
.claude/skills/erp-java-builder/
├── README.md                       # 本文件（给人看，Agent 不读取）
├── SKILL.md                        # Agent 入口（核心指令）
├── references/                     # 参考资源（Agent 按需读取）
│   ├── schema.sql                  # MySQL 建表脚本
│   ├── Entities.md                 # 实体字段契约 + stock_moves 符号规则
│   ├── pom-template.xml            # Maven 依赖模板（可选）
│   ├── services/                   # 业务逻辑参考实现
│   │   ├── ItemService.java        # 物料 CRUD（SKU 唯一、删除引用检查）
│   │   ├── PurchaseService.java    # 采购收货加库存
│   │   ├── InventoryService.java   # 库存调整 + 低库存预警
│   │   └── SalesService.java       # 销售出库减库存（含库存校验）
│   └── controllers/                # 接口层参考实现
│       ├── ItemController.java
│       ├── PurchaseController.java
│       ├── InventoryController.java
│       ├── SalesController.java
│       └── GlobalExceptionHandler.java  # 全局异常处理（400/409/500）
└── scripts/                        # 可执行脚本（Agent 通过 bash 调用）
    ├── init-project.sh             # 初始化 Maven 项目骨架
    └── run-dev.sh                  # 启动 Spring Boot 开发服务