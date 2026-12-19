---
name: erp-java-builder
description: >
  快速搭建简易 Java ERP 系统。当用户要求创建 ERP 项目、搭建进销存后端、
  或需要 Spring Boot + MyBatis-Plus 的物料/采购/库存/销售模块时使用。
  数据库支持 MySQL / PostgreSQL（不设默认，按用户选择）。
  触发词：ERP搭建、Java进销存、Spring Boot ERP、采购收货入库、销售出库、库存预警、PostgreSQL、pgsql。
---

# 简易 Java ERP 系统搭建

## 目标
用 Spring Boot 3 + MyBatis-Plus 搭建最小可用 ERP，覆盖**物料主数据、采购收货、库存管理、销售出库**四个模块，形成完整进销存闭环。
数据库不再固定为 MySQL：支持 **MySQL 8.0** 或 **PostgreSQL 15+（pgsql，可选）**，由用户明确选择，不设默认值。

## 技术栈
- Java 17
- Spring Boot 3.3.x
- MyBatis-Plus 3.5.7（**必须用 `mybatis-plus-spring-boot3-starter`**，普通 starter 不兼容 Spring Boot 3）
- 数据库（**生成项目前必须让用户选择，不要默认 MySQL**）：
  - `mysql`：MySQL 8.0，驱动 `com.mysql:mysql-connector-j`
  - `pgsql`：PostgreSQL 15+（可选），驱动 `org.postgresql:postgresql`
- Maven（数据库驱动通过 Maven Profile `mysql` / `pgsql` 管理，`pom.xml` 不固定写死 MySQL）
- 前端可视化界面：原生 HTML + CSS + JavaScript 单页应用（**无需 Node/npm 构建**），静态文件放在 `src/main/resources/static/`，与 Spring Boot 同端口（8080）提供，直接访问 `http://localhost:8080/`

---

## references 目录说明

生成代码前先了解每个参考文件的用途，**按需读取，不要一次性全部加载**：

| 路径 | 用途 | 何时读取 |
|------|------|---------|
| `references/schema-mysql.sql` | MySQL 8.0 建表脚本 | 步骤 2（用户选 mysql） |
| `references/schema-pgsql.sql` | PostgreSQL 15+ 建表脚本 | 步骤 2（用户选 pgsql） |
| `references/Entities.md` | 实体字段契约 + stock_moves 符号规则 | 生成实体前 |
| `references/services/ItemService.java` | 物料 CRUD 参考 | 生成物料模块时 |
| `references/services/PurchaseService.java` | 采购收货加库存参考 | 生成采购模块时 |
| `references/services/InventoryService.java` | 库存调整 + 预警参考 | 生成库存模块时 |
| `references/services/SalesService.java` | 销售出库减库存参考 | 生成销售模块时 |
| `references/controllers/*.java` | 接口层参考（含 GlobalExceptionHandler、Purchase/SalesController） | 生成 Controller 时 |
| `references/dto/*.java` | 新建采购单 / 销售单请求体 | 生成采购、销售 Controller 时 |
| `references/frontend/index.html` | 可视化前端页面骨架（侧边栏 + 5 个页面容器） | 生成前端界面时 |
| `references/frontend/styles.css` | 前端样式（卡片、表格、弹窗、响应式） | 生成前端界面时 |
| `references/frontend/app.js` | 前端逻辑（概览/物料/库存/采购/销售，调用 `/api/**`） | 生成前端界面时 |

> `references/pom-template.xml` 若存在，用于步骤 1 生成 pom.xml；不存在则由 `init-project.sh` 自带模板。
> 该模板用 Maven Profile 区分 `mysql` / `pgsql` 驱动，**不要**把 MySQL 驱动写成唯一依赖。

---

## 执行步骤

### 步骤 1：选择数据库并初始化项目骨架
先确认用户使用哪种数据库（**不设默认，不要擅自选 MySQL**）：
- `mysql`：MySQL 8.0
- `pgsql`：PostgreSQL 15+

然后运行 `scripts/init-project.sh --db <mysql|pgsql> [项目目录]`，生成 Maven 标准目录结构、对应数据库驱动的 `pom.xml` 和 `application.yml`。
**如果用户已有项目，跳过此步，直接进入步骤 2，并沿用项目现有数据库。**

### 步骤 2：配置数据源与建表
1. 参考 `references/pom-template.xml` 确认依赖完整；数据库驱动应来自 `mysql` 或 `pgsql` Profile，不能只保留 MySQL
2. 按所选数据库在 `application.yml` 中配置连接（`map-underscore-to-camel-case: true` 必须开启）：
   - MySQL：`jdbc:mysql://localhost:3306/erp_mvp?...`，驱动 `com.mysql.cj.jdbc.Driver`
   - PostgreSQL：`jdbc:postgresql://localhost:5432/erp_mvp`，驱动 `org.postgresql.Driver`
3. 读取对应建表脚本，**让用户手动执行建表**，不要用 JPA 自动建表：
   - MySQL：`references/schema-mysql.sql`
   - PostgreSQL：`references/schema-pgsql.sql`（先 `createdb erp_mvp`，再 `psql -d erp_mvp -f schema-pgsql.sql`）
4. 若用户明确用 SQLite，提示需把 `DECIMAL` 改为 `NUMERIC`、去掉 `ENGINE` 子句，并自行补充对应驱动；本项目默认只维护 MySQL / PostgreSQL
5. MySQL 与 PostgreSQL **共用同一套实体 / Mapper / Service / Controller 代码**，数据库差异只体现在 `pom.xml` 驱动 Profile、`application.yml` 连接配置和建表脚本，不要生成两套业务代码

### 步骤 3：生成核心代码

按以下顺序生成，**每完成一个模块让用户确认后再继续**：

1. **实体类**（7 个）：`Item`、`Inventory`、`PurchaseOrder`、`PurchaseItem`、`SalesOrder`、`SalesItem`、`StockMove`
   - 字段严格按 `references/Entities.md` 的契约生成
   - 全局约定：`@Data` + `@TableName` + `@TableId(type = IdType.AUTO)`，金额/数量用 `BigDecimal`

2. **Mapper 接口**：继承 `BaseMapper<T>`，无需写 XML

3. **Service 层**：按模块分别参考对应文件
   - `ItemService` → `references/services/ItemService.java`
     - `createItem` 必须校验 SKU 唯一，重复抛 `IllegalStateException`
     - `updateItem` 强制 `setId(路径id)`，SKU 变更时排除自身再查重
     - `deleteItem` 必须先查 `inventory` / `purchase_items` / `sales_items` 引用，有引用则抛异常提示"停用"，不可直接删
     - 价格字段 null 置 0，避免后续 BigDecimal 运算 NPE
   - `PurchaseService` → `references/services/PurchaseService.java`
     - 保持 `@Transactional` 边界、`upsertInventory` / `writeStockMove` 私有方法拆分
     - 只有 `draft` / `confirmed` 可收货，`received` 重复收货抛异常
     - 保留供前端页面调用的 `createPurchase` / `listPurchases` / `getPurchase` / `listPurchaseItems` 方法
   - `InventoryService` → `references/services/InventoryService.java`
     - `adjustInventory` 必须写 adjust 流水，`quantity` 记变动量（可为负）
     - `listLowStock` 用 `quantity < safety_stock AND safety_stock > 0` 过滤
     - `getQuantity` 供销售出库校验复用，不要重复实现
   - `SalesService` → `references/services/SalesService.java`
     - `shipSales` 必须**先全量校验库存再扣减（两轮循环）**，不可边校验边扣
     - 库存不足抛 `IllegalStateException`，禁止负库存
     - 出库流水 `moveType=out`、`quantity` 为正数
     - 保留供前端页面调用的 `createSales` / `listSales` / `getSales` / `listSalesItems` 方法

4. **Controller 层**：参考 `references/controllers/` 下对应文件
   - 路径统一以 `/api/` 开头，返回 JSON，**不包装 `Result<T>`**
   - Controller 只做参数接收和结果返回，业务逻辑全部委托给 Service
   - 采购、销售接口需支持前端页面所需端点：
     - 采购：`GET /api/purchases`、`GET /api/purchases/{id}`、`POST /api/purchases`、`POST /api/purchases/{id}/receive`
     - 销售：`GET /api/sales`、`GET /api/sales/{id}`、`POST /api/sales`、`POST /api/sales/{id}/ship`
     - 对应 DTO 参考 `references/dto/PurchaseOrderRequest.java`、`SalesOrderRequest.java`
   - 必须生成 `GlobalExceptionHandler`，参考 `references/controllers/GlobalExceptionHandler.java`：
     - `IllegalArgumentException` → 400，`IllegalStateException` → 409
     - 补 4 个 Spring MVC 参数绑定异常（缺参/类型错/JSON 错/@Valid 失败）→ 400
     - 兜底 `Exception` → 500，**必须 log.error 打印堆栈**，但响应体不暴露堆栈
     - 统一响应体 `{ok: false, message}`，与 Controller 成功时的 `{ok: true}` 对齐

5. **前端可视化界面**：复制 `references/frontend/` 下全部文件到项目 `src/main/resources/static/`
   - `index.html`（入口）、`styles.css`（样式）、`app.js`（交互逻辑）
   - `init-project.sh` 已自动复制；**如果用户已有项目或手动搭建，也必须补复制这一步**
   - 界面包含 5 个视图：**业务概览、物料管理、库存管理、采购管理、销售管理**
   - 前端通过同源 `fetch('/api/...')` 调用后端，后端错误响应 `{ok:false,message}` 直接转 Toast 提示
   - 不要改用需 Node 构建的框架（除非用户明确要求）；保持纯静态资源，`mvn spring-boot:run` 即可访问
   - 物料/库存分页字段对齐 MyBatis-Plus `Page`（`records` / `total` / `current` / `pages`）

### 步骤 4：启动验证
运行 `scripts/run-dev.sh` 启动服务。确认：
- `http://localhost:8080/` 打开可视化界面，可切换 5 个菜单
- `http://localhost:8080/api/items` 返回空列表即成功
- 若前端页面 404，检查 `src/main/resources/static/index.html` 是否已复制

---

## 关键约束（必须遵守）

### 事务与数据一致性
- 采购收货必须用 `@Transactional`，同时完成三件事：更新库存、写流水、改单据状态
- 销售出库同理，且必须**两轮循环**：第一轮全量校验，第二轮扣减+写流水
- 库存变动**必须写 `stock_moves` 表**，不可只改 `inventory.quantity`

### 数据类型
- 金额、数量字段统一用 `BigDecimal`，**禁止** `double` / `float`
- 库存流水 `quantity` **不要**加 `@Positive` 校验，数据库**不要**加 `CHECK(quantity > 0)`，否则 adjust 盘亏会失败

### 库存流水符号规则（三种 moveType 语义不同）
| moveType | 场景 | quantity 符号 |
|----------|------|--------------|
| `in` | 采购收货 | 恒为正 |
| `out` | 销售出库 | 恒为正（方向由 type 表达，**不要写成负数**） |
| `adjust` | 库存调整 | 记变动量：盘盈为正，盘亏为负 |

### 业务规则
- 销售出库前必须校验库存充足，不足时抛异常，**不允许负库存**
- 采购"收货"才增加库存，下单不动库存
- 库存低于 `safety_stock` 在预警查询中高亮

### 前端可视化界面
- 静态资源必须位于 `src/main/resources/static/`，访问根路径 `/` 直接打开，不依赖 Node/npm
- 必须覆盖：业务概览（统计卡片 + 低库存预警）、物料管理、库存管理（调整/预警）、采购管理（新建/收货）、销售管理（新建/出库）
- 前端错误必须读取后端 `{ok:false,message}` 并提示，不得吞掉失败
- 创建采购/销售单后状态为 `draft`，库存不变；只有点击"收货入库"/"销售出库"才变动库存

---

## 输出格式
每次生成代码后，用一句话说明：**生成了哪些文件、下一步该做什么**。
例："已生成 Item 实体 + ItemMapper + ItemService + ItemController，并复制前端可视化界面到 static/，下一步生成库存模块，请确认。"