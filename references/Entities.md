# Entities.md

> Field and constraint contract for the Agent when generating entity classes (`@Data` + `@TableName`).
> This file is the **single source of truth** for fields; getters/setters in the Service reference implementations follow it.

---

## Global Conventions

| Convention | Rule |
|------------|------|
| Primary key | `@TableId(type = IdType.AUTO)`, type `Long`; MySQL uses `AUTO_INCREMENT`, PostgreSQL uses `BIGSERIAL` |
| Table name | Declare explicitly with `@TableName("xxx")`; do not rely on default camel-case mapping |
| Field mapping | Enable `map-underscore-to-camel-case: true`; Java camelCase <-> database snake_case |
| Amounts/quantities | Always `BigDecimal`; **never** `double`/`float` |
| Time | Always `LocalDateTime`; MySQL `DATETIME`, PostgreSQL `TIMESTAMP` |
| Lombok | Entities use `@Data`; do not add `@Builder` (avoids missing required field validation in generated code) |
| Database | Both MySQL 8.0 and PostgreSQL 15+ are supported; entity and mapper code stay identical; only schema scripts and connection config differ |

---

## 1. items (item master data)

| Field | Type | Description |
|-------|------|-------------|
| `id` | Long | Primary key, auto-increment |
| `sku` | String | Item code, **required, globally unique, max 64** |
| `name` | String | Item name, **required, max 128** |
| `category` | String | Category, nullable |
| `unit` | String | Unit, nullable, default `"pcs"` |
| `costPrice` | BigDecimal | Cost price, **nullable; defaults to 0 when null; must not be negative** |
| `salePrice` | BigDecimal | Sale price, **nullable; defaults to 0 when null; must not be negative** |
| `createdAt` | LocalDateTime | Created time, database default |

**Business constraints**
- Before deleting, check references in `inventory` / `purchase_items` / `sales_items`; if referenced, throw an exception suggesting "disable"
- If a "disable" feature is needed, add an `active` column first (MySQL `TINYINT` / PostgreSQL `SMALLINT`) and provide a `disable` endpoint; **do not directly delete** referenced items
- When changing SKU, exclude self before checking uniqueness

---

## 2. inventory (stock)

| Field | Type | Description |
|-------|------|-------------|
| `id` | Long | Primary key, auto-increment |
| `itemId` | Long | Item id, foreign key -> items.id |
| `warehouse` | String | Warehouse name, default `"DEFAULT"` |
| `quantity` | BigDecimal | Current stock, **default 0, must not be negative** (enforced by business layer) |
| `safetyStock` | BigDecimal | Safety stock, default 0 |
| `updatedAt` | LocalDateTime | Updated time; MySQL uses `ON UPDATE CURRENT_TIMESTAMP`; PostgreSQL uses a trigger |

**Business constraints**
- `(item_id, warehouse)` is unique together
- Inventory lookup always uses `item + DEFAULT warehouse`; the MVP does not support multiple warehouses
- Low-stock alert condition: `quantity < safety_stock AND safety_stock > 0`

---

## 3. purchase_orders (purchase order header)

| Field | Type | Description |
|-------|------|-------------|
| `id` | Long | Primary key, auto-increment |
| `poNo` | String | Purchase order no, **unique** |
| `supplier` | String | Supplier, required |
| `status` | String | Status: `draft` / `confirmed` / `received` / `cancelled`, default `draft` |
| `totalAmount` | BigDecimal | Total amount, default 0 |
| `createdAt` | LocalDateTime | Created time |

**Business constraints**
- Only `draft` / `confirmed` can be received; receiving `received` throws; `cancelled` cannot be received
- Receiving is handled by `PurchaseService.receivePurchase`; **creating an order does not change stock**

---

## 4. purchase_items (purchase order lines)

| Field | Type | Description |
|-------|------|-------------|
| `id` | Long | Primary key, auto-increment |
| `poId` | Long | Purchase order id, foreign key -> purchase_orders.id |
| `itemId` | Long | Item id, foreign key -> items.id |
| `quantity` | BigDecimal | Purchase quantity, required |
| `price` | BigDecimal | Purchase unit price, required |

---

## 5. sales_orders (sales order header)

| Field | Type | Description |
|-------|------|-------------|
| `id` | Long | Primary key, auto-increment |
| `soNo` | String | Sales order no, **unique** |
| `customer` | String | Customer, required |
| `status` | String | Status: `draft` / `confirmed` / `shipped` / `cancelled`, default `draft` |
| `totalAmount` | BigDecimal | Total amount, default 0 |
| `createdAt` | LocalDateTime | Created time |

**Business constraints**
- Only `draft` / `confirmed` can be shipped; shipping `shipped` throws; `cancelled` cannot be shipped
- Before shipping, use **two passes**: first pass validates all stock, second pass deducts; never validate and deduct in one pass

---

## 6. sales_items (sales order lines)

| Field | Type | Description |
|-------|------|-------------|
| `id` | Long | Primary key, auto-increment |
| `soId` | Long | Sales order id, foreign key -> sales_orders.id |
| `itemId` | Long | Item id, foreign key -> items.id |
| `quantity` | BigDecimal | Sales quantity, required |
| `price` | BigDecimal | Sales unit price, required |

---

## 7. stock_moves (stock movement log)

| Field | Type | Description |
|-------|------|-------------|
| `id` | Long | Primary key, auto-increment |
| `itemId` | Long | Item id, foreign key -> items.id |
| `moveType` | String | Move type: `in` / `out` / `adjust` |
| `quantity` | BigDecimal | Movement quantity, **see sign rules below** |
| `refType` | String | Reference type: `purchase` / `sales` / `manual` / `adjust:reason` |
| `refId` | Long | Related order id, nullable |
| `createdAt` | LocalDateTime | Created time |

### WARNING: quantity Sign Rules (three moveType semantics)

| moveType | Scenario | quantity sign | Direction expressed by |
|----------|----------|---------------|-----------------------|
| `in` | Purchase receiving | **Always positive**, the received quantity | moveType itself ("in") |
| `out` | Sales shipping | **Always positive**, the shipped quantity | moveType itself ("out") |
| `adjust` | Inventory adjustment | **Delta**: positive for surplus, negative for shortage | The sign itself |

**Hard constraints**
- `out` quantity must **not** be negative; it is semantically different from negative `adjust`
- Do **not** add a database `CHECK(quantity > 0)` on `quantity`; otherwise negative `adjust` moves fail
- Do **not** add `@Positive` to the entity `quantity` field, for the same reason

---

## 8. Entity Class Template

When generating each entity, follow this template:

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

> The example uses `Inventory`; apply the same template to other entities based on their field tables. `@Data` generates getters/setters, which are the `getXxx()` / `setXxx()` methods used by the Service reference implementations.

---

## 9. Service Reference Field Dependency Index

For cross-checking, here are the entity fields referenced by each Service:

| Service | Referenced entity fields |
|---------|--------------------------|
| `ItemService` | `Item.sku/name/unit/costPrice/salePrice`; `Inventory.itemId`; `PurchaseItem.itemId`; `SalesItem.itemId` |
| `PurchaseService` | `PurchaseOrder.status/poNo`; `PurchaseItem.poId/itemId/quantity`; `Inventory.itemId/warehouse/quantity/safetyStock`; `StockMove.*` |
| `InventoryService` | `Inventory.itemId/warehouse/quantity/safetyStock`; `Item.name/sku`; `StockMove.itemId/moveType/quantity/refType/refId` |
| `SalesService` | `SalesOrder.status/soNo`; `SalesItem.soId/itemId/quantity`; `Inventory.itemId/warehouse/quantity`; `StockMove.*` |
