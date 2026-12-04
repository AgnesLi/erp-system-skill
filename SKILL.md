---
name: erp-java-builder
description: >
  快速搭建简易 Java ERP 系统。当用户要求创建 ERP 项目、搭建进销存后端、
  或需要 Spring Boot + MyBatis-Plus 的物料/采购/库存/销售模块时使用。
  触发词：ERP搭建、Java进销存、Spring Boot ERP、采购收货入库、销售出库、库存预警。
---

# 简易 Java ERP 系统搭建

## 目标
用 Spring Boot 3 + MyBatis-Plus + MySQL 搭建最小可用 ERP，覆盖**物料主数据、采购收货、库存管理、销售出库**四个模块，形成完整进销存闭环。

## 技术栈（固定，不要替换）
- Java 17
- Spring Boot 3.3.x
- MyBatis-Plus 3.5.7（**必须用 `mybatis-plus-spring-boot3-starter`**，普通 starter 不兼容 Spring Boot 3）
- MySQL 8.0
- Maven

---

## references 目录说明

生成代码前先了解每个参考文件的用途，**按需读取，不要一次性全部加载**：

| 路径 | 用途 | 何时读取 |
|------|------|---------|
| `references/schema.sql` | MySQL 建表脚本 | 步骤 2 |
| `references/Entities.md` | 实体字段契约 + stock_moves 符号规则 | 生成实体前 |
| `references/services/ItemService.java` | 物料 CRUD 参考 | 生成物料模块时 |
| `references/services/PurchaseService.java` | 采购收货加库存参考 | 生成采购模块时 |
| `references/services/InventoryService.java` | 库存调整 + 预警参考 | 生成库存模块时 |
| `references/services/SalesService.java` | 销售出库减库存参考 | 生成销售模块时 |
| `references/controllers/*.java` | 接口层参考（含 GlobalExceptionHandler） | 生成 Controller 时 |

> `references/pom-template.xml` 若存在，用于步骤 1 生成 pom.xml；不存在则由 `init-project.sh` 自带模板。

---

## 执行步骤

### 步骤 1：初始化项目骨架
运行 `scripts/init-project.sh`，生成 Maven 标准目录结构和 `pom.xml`。
**如果用户已有项目，跳过此步，直接进入步骤 2。**

### 步骤 2：配置数据源与建表
1. 参考 `references/pom-template.xml` 确认依赖完整
2. 在 `application.yml` 中配置 MySQL 连接（`map-underscore-to-camel-case: true` 必须开启）
3. 读取 `references/schema.sql`，**让用户在 MySQL 中手动执行建表**，不要用 JPA 自动建表
4. 若用户用 SQLite，提示需把 `DECIMAL` 改为 `NUMERIC`、去掉 `ENGINE` 子句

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
   - `InventoryService` → `references/services/InventoryService.java`
     - `adjustInventory` 必须写 adjust 流水，`quantity` 记变动量（可为负）
     - `listLowStock` 用 `quantity < safety_stock AND safety_stock > 0` 过滤
     - `getQuantity` 供销售出库校验复用，不要重复实现
   - `SalesService` → `references/services/SalesService.java`
     - `shipSales` 必须**先全量校验库存再扣减（两轮循环）**，不可边校验边扣
     - 库存不足抛 `IllegalStateException`，禁止负库存
     - 出库流水 `moveType=out`、`quantity` 为正数

4. **Controller 层**：参考 `references/controllers/` 下对应文件
   - 路径统一以 `/api/` 开头，返回 JSON，**不包装 `Result<T>`**
   - Controller 只做参数接收和结果返回，业务逻辑全部委托给 Service
   - 必须生成 `GlobalExceptionHandler`，参考 `references/controllers/GlobalExceptionHandler.java`：
     - `IllegalArgumentException` → 400，`IllegalStateException` → 409
     - 补 4 个 Spring MVC 参数绑定异常（缺参/类型错/JSON 错/@Valid 失败）→ 400
     - 兜底 `Exception` → 500，**必须 log.error 打印堆栈**，但响应体不暴露堆栈
     - 统一响应体 `{ok: false, message}`，与 Controller 成功时的 `{ok: true}` 对齐

### 步骤 4：启动验证
运行 `scripts/run-dev.sh` 启动服务。确认 `http://localhost:8080/api/items` 返回空列表即成功。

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

---

## 输出格式
每次生成代码后，用一句话说明：**生成了哪些文件、下一步该做什么**。
例："已生成 Item 实体 + ItemMapper + ItemService + ItemController，下一步生成库存模块，请确认。"