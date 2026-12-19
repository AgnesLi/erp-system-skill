# Entities.md

> Agent 生成实体类（`@Data` + `@TableName`）时的字段与约束契约。
> 本文件是**唯一的字段真相来源**，Service 参考实现中的 getter/setter 均以此为准。

---

## 全局约定

| 约定 | 规则 |
|------|------|
| 主键 | `@TableId(type = IdType.AUTO)`，类型 `Long`；MySQL 用 `AUTO_INCREMENT`，PostgreSQL 用 `BIGSERIAL` |
| 表名 | 用 `@TableName("xxx")` 显式声明，不依赖默认驼峰映射 |
| 字段映射 | 开启 `map-underscore-to-camel-case: true`，Java 驼峰 ↔ 数据库下划线 |
| 金额/数量 | 统一用 `BigDecimal`，**禁止** `double`/`float` |
| 时间 | 统一用 `LocalDateTime`；MySQL `DATETIME`，PostgreSQL `TIMESTAMP` |
| Lombok | 实体类用 `@Data`，不加 `@Builder`（避免 Agent 生成时遗漏必填字段校验） |
| 数据库 | MySQL 8.0 / PostgreSQL 15+ 均支持，实体与 Mapper 代码保持一致，仅建表脚本和连接配置不同 |

---

## 一、items（物料主数据）

| 字段 | 类型 | 说明 |
|------|------|------|
| `id` | Long | 主键，自增 |
| `sku` | String | 物料编码，**必填，全局唯一，最长 64** |
| `name` | String | 物料名称，**必填，最长 128** |
| `category` | String | 分类，可空 |
| `unit` | String | 单位，可空，默认 `"个"` |
| `costPrice` | BigDecimal | 成本价，**可空，为 null 时置 0，不允许负值** |
| `salePrice` | BigDecimal | 销售价，**可空，为 null 时置 0，不允许负值** |
| `createdAt` | LocalDateTime | 创建时间，数据库默认值 |

**业务约束**
- 删除前必须检查 `inventory` / `purchase_items` / `sales_items` 是否有引用，有引用则抛异常提示"停用"
- 若需"停用"语义，先在表加 `active` 字段（MySQL `TINYINT` / PostgreSQL `SMALLINT`），提供 `disable` 接口，**不要直接删**有引用的物料
- SKU 变更时需排除自身再查重

---

## 二、inventory（库存）

| 字段 | 类型 | 说明 |
|------|------|------|
| `id` | Long | 主键，自增 |
| `itemId` | Long | 物料ID，外键 → items.id |
| `warehouse` | String | 仓库名，默认 `"默认仓"` |
| `quantity` | BigDecimal | 当前库存，**默认 0，不允许负值**（业务层保证） |
| `safetyStock` | BigDecimal | 安全库存，默认 0 |
| `updatedAt` | LocalDateTime | 更新时间，MySQL `ON UPDATE CURRENT_TIMESTAMP`；PostgreSQL 由触发器维护 |

**业务约束**
- `(item_id, warehouse)` 联合唯一
- 库存定位统一按 `物料 + 默认仓`，MVP 不做多仓
- 低库存预警条件：`quantity < safety_stock AND safety_stock > 0`

---

## 三、purchase_orders（采购单主表）

| 字段 | 类型 | 说明 |
|------|------|------|
| `id` | Long | 主键，自增 |
| `poNo` | String | 采购单号，**唯一** |
| `supplier` | String | 供应商，必填 |
| `status` | String | 状态：`draft` / `confirmed` / `received` / `cancelled`，默认 `draft` |
| `totalAmount` | BigDecimal | 总金额，默认 0 |
| `createdAt` | LocalDateTime | 创建时间 |

**业务约束**
- 只有 `draft` / `confirmed` 可收货；`received` 重复收货抛异常；`cancelled` 不可收货
- 收货动作由 `PurchaseService.receivePurchase` 承担，**下单不动库存**

---

## 四、purchase_items（采购明细）

| 字段 | 类型 | 说明 |
|------|------|------|
| `id` | Long | 主键，自增 |
| `poId` | Long | 采购单ID，外键 → purchase_orders.id |
| `itemId` | Long | 物料ID，外键 → items.id |
| `quantity` | BigDecimal | 采购数量，必填 |
| `price` | BigDecimal | 采购单价，必填 |

---

## 五、sales_orders（销售单主表）

| 字段 | 类型 | 说明 |
|------|------|------|
| `id` | Long | 主键，自增 |
| `soNo` | String | 销售单号，**唯一** |
| `customer` | String | 客户，必填 |
| `status` | String | 状态：`draft` / `confirmed` / `shipped` / `cancelled`，默认 `draft` |
| `totalAmount` | BigDecimal | 总金额，默认 0 |
| `createdAt` | LocalDateTime | 创建时间 |

**业务约束**
- 只有 `draft` / `confirmed` 可出库；`shipped` 重复出库抛异常；`cancelled` 不可出库
- 出库前必须**两轮循环**：第一轮全量校验库存，第二轮扣减，禁止边校验边扣

---

## 六、sales_items（销售明细）

| 字段 | 类型 | 说明 |
|------|------|------|
| `id` | Long | 主键，自增 |
| `soId` | Long | 销售单ID，外键 → sales_orders.id |
| `itemId` | Long | 物料ID，外键 → items.id |
| `quantity` | BigDecimal | 销售数量，必填 |
| `price` | BigDecimal | 销售单价，必填 |

---

## 七、stock_moves（库存流水）

| 字段 | 类型 | 说明 |
|------|------|------|
| `id` | Long | 主键，自增 |
| `itemId` | Long | 物料ID，外键 → items.id |
| `moveType` | String | 变动类型：`in` / `out` / `adjust` |
| `quantity` | BigDecimal | 变动量，**符号规则见下表** |
| `refType` | String | 关联类型：`purchase` / `sales` / `manual` / `adjust:原因` |
| `refId` | Long | 关联单据ID，可空 |
| `createdAt` | LocalDateTime | 创建时间 |

### ⚠️ quantity 符号规则（三种 moveType 语义不同，务必区分）

| moveType | 场景 | quantity 符号 | 方向表达方式 |
|----------|------|--------------|-------------|
| `in` | 采购收货 | **恒为正**，表示入库量 | 由 moveType 表达"入库" |
| `out` | 销售出库 | **恒为正**，表示出库量 | 由 moveType 表达"出库" |
| `adjust` | 库存调整 | **记变动量**：盘盈为正，盘亏为负 | 符号本身表达方向 |

**硬性约束**
- `out` 的 quantity **不要**写成负数，与 `adjust` 的负数语义不同
- 数据库**不要**给 `quantity` 加 `CHECK(quantity > 0)` 约束，否则 `adjust` 盘亏会失败
- 实体类**不要**在 `quantity` 字段加 `@Positive` 校验，原因同上

---

## 八、实体类生成模板

Agent 生成每个实体时，按以下模板套用：

```java
package com.example.erp.entity;

import com.baomidou.mybatisplus.annotation.IdType;
import com.baomidou.mybatisplus.annotation.TableId;
import com.baomidou.mybatisplus.annotation.TableName;
import lombok.Data;

import java.math.BigDecimal;
import java.time.LocalDateTime;

@Data
@TableName("inventory")
public class Inventory {

    @TableId(type = IdType.AUTO)
    private Long id;

    private Long itemId;
    private String warehouse;
    private BigDecimal quantity;
    private BigDecimal safetyStock;
    private LocalDateTime updatedAt;
}
```

> 上例以 `Inventory` 为例，其余实体按对应字段表套用同一模板。`@Data` 自动生成 getter/setter，Service 参考实现中的 `getXxx()` / `setXxx()` 即来源于此。

---

## 九、Service 参考实现的字段依赖索引

方便 Agent 交叉核对，以下是各 Service 引用到的实体字段：

| Service | 引用实体.字段 |
|---------|-------------|
| `ItemService` | `Item.sku/name/unit/costPrice/salePrice`；`Inventory.itemId`；`PurchaseItem.itemId`；`SalesItem.itemId` |
| `PurchaseService` | `PurchaseOrder.status/poNo`；`PurchaseItem.poId/itemId/quantity`；`Inventory.itemId/warehouse/quantity/safetyStock`；`StockMove.*` |
| `InventoryService` | `Inventory.itemId/warehouse/quantity/safetyStock`；`Item.name/sku`；`StockMove.itemId/moveType/quantity/refType/refId` |
| `SalesService` | `SalesOrder.status/soNo`；`SalesItem.soId/itemId/quantity`；`Inventory.itemId/warehouse/quantity`；`StockMove.*` |
