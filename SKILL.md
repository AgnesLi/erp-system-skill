---
name: erp-java-builder
description: >
  Quickly scaffold a simple Java ERP system. Use when the user asks to create an
  ERP project, build an inventory/purchasing/sales backend, or needs Spring Boot
  + MyBatis-Plus item/purchase/inventory/sales modules.
  Database supports MySQL / PostgreSQL (no default; selected by the user).
  Triggers: ERP setup, Java inventory system, Spring Boot ERP, purchase receiving,
  sales shipping, low stock alert, PostgreSQL, pgsql.
---

# Simple Java ERP System Setup

## Goal
Build a minimal usable ERP with Spring Boot 3 + MyBatis-Plus, covering four modules:
**item master data, purchase receiving, inventory management, and sales shipping**,
forming a complete stock-in/stock-out loop.
The database is not fixed to MySQL: **MySQL 8.0** or **PostgreSQL 15+ (pgsql, optional)**
is supported and must be explicitly selected by the user; there is no default.

## Language Policy
All generated and reference content must be **English and ASCII-only**:
- Code comments, exception messages, logs, API messages, UI text, seed data, and SQL comments must be English.
- Do not use Chinese or other non-ASCII characters in file contents, especially SQL scripts, so they execute safely on Windows terminals with non-UTF8 code pages.
- Default values use English strings: item `unit` defaults to `pcs`; inventory `warehouse` defaults to `DEFAULT`.

## Tech Stack
- Java 17
- Spring Boot 3.3.x
- MyBatis-Plus 3.5.7 (**must use `mybatis-plus-spring-boot3-starter`**; the regular starter is not compatible with Spring Boot 3)
- Database (**must ask the user to choose before generating the project; do not default to MySQL**):
  - `mysql`: MySQL 8.0, driver `com.mysql:mysql-connector-j`
  - `pgsql`: PostgreSQL 15+ (optional), driver `org.postgresql:postgresql`
- Maven (database drivers are managed with Maven profiles `mysql` / `pgsql`; `pom.xml` must not hardcode MySQL)
- Visual frontend: native HTML + CSS + JavaScript single-page app (**no Node/npm build required**); static files live in `src/main/resources/static/` and are served by Spring Boot on the same port (8080); open `http://localhost:8080/`

---

## references Directory

Understand each reference file before generating code. **Read on demand; do not load everything at once:**

| Path | Purpose | When to read |
|------|---------|--------------|
| `references/schema-mysql.sql` | MySQL 8.0 schema script | Step 2 (user chose mysql) |
| `references/schema-pgsql.sql` | PostgreSQL 15+ schema script | Step 2 (user chose pgsql) |
| `references/Entities.md` | Entity field contract + stock_moves sign rules | Before generating entities |
| `references/services/ItemService.java` | Item CRUD reference | Generating item module |
| `references/services/PurchaseService.java` | Purchase receiving adds stock | Generating purchase module |
| `references/services/InventoryService.java` | Inventory adjustment + alert reference | Generating inventory module |
| `references/services/SalesService.java` | Sales shipping deducts stock | Generating sales module |
| `references/controllers/*.java` | API layer references (including GlobalExceptionHandler, Purchase/SalesController) | Generating controllers |
| `references/dto/*.java` | Create purchase/sales order request bodies | Generating purchase/sales controllers |
| `references/frontend/index.html` | Visual frontend page shell (sidebar + 5 page containers) | Generating frontend UI |
| `references/frontend/styles.css` | Frontend styles (cards, tables, modals, responsive) | Generating frontend UI |
| `references/frontend/i18n.js` | English / Chinese dictionaries (kept ASCII-safe with Unicode escapes) | Generating frontend UI |
| `references/frontend/app.js` | Frontend logic (dashboard/items/inventory/purchases/sales, calls `/api/**`, language switch) | Generating frontend UI |

> `references/pom-template.xml`, if present, is used in step 1 to generate `pom.xml`; if absent, `init-project.sh` has its own built-in template.
> The template separates `mysql` / `pgsql` drivers using Maven profiles. **Do not** put the MySQL driver as the only dependency.

---

## Steps

### Step 1: Choose the database and initialize the project skeleton
First confirm with the user which database to use (**no default; do not pick MySQL on your own**):
- `mysql`: MySQL 8.0
- `pgsql`: PostgreSQL 15+

Then run `scripts/init-project.sh --db <mysql|pgsql> [project-directory]` to generate the standard Maven directory structure, `pom.xml` with the selected database driver, and `application.yml`.
**If the user already has a project, skip this step, go directly to step 2, and keep the project's existing database.**

### Step 2: Configure the datasource and create tables
1. Check `references/pom-template.xml` to confirm dependencies are complete; the database driver must come from the `mysql` or `pgsql` profile, never MySQL-only.
2. Configure the connection in `application.yml` according to the selected database (`map-underscore-to-camel-case: true` must be enabled):
   - MySQL: `jdbc:mysql://localhost:3306/erp_mvp?...`, driver `com.mysql.cj.jdbc.Driver`
   - PostgreSQL: `jdbc:postgresql://localhost:5432/erp_mvp`, driver `org.postgresql.Driver`
3. Read the corresponding schema script and **have the user run it manually**; do not use JPA auto-DDL:
   - MySQL: `references/schema-mysql.sql`
   - PostgreSQL: `references/schema-pgsql.sql` (run `createdb erp_mvp` first, then `psql -U postgres -d erp_mvp -f schema-pgsql.sql`; the script is ASCII-only and sets `client_encoding` on its first line. On Windows, run `psql -f` directly; do not pipe through PowerShell `Get-Content ... | psql`, which can corrupt characters and cause syntax errors)
4. If the user explicitly requires SQLite, explain that `DECIMAL` must become `NUMERIC`, `ENGINE` clauses must be removed, and the matching driver must be added; this project only maintains MySQL / PostgreSQL.
5. MySQL and PostgreSQL **share the same entity / mapper / service / controller code**; database differences only affect the `pom.xml` driver profiles, `application.yml` connection settings, and schema scripts. Do not generate two sets of business code.

### Step 3: Generate core code

Generate in the following order, **let the user confirm after each module before continuing**:

1. **Entities** (7 classes): `Item`, `Inventory`, `PurchaseOrder`, `PurchaseItem`, `SalesOrder`, `SalesItem`, `StockMove`
   - Fields strictly follow the contract in `references/Entities.md`
   - Global convention: `@Data` + `@TableName` + `@TableId(type = IdType.AUTO)`; amounts/quantities use `BigDecimal`

2. **Mapper interfaces**: extend `BaseMapper<T>`; no XML required

3. **Service layer**: reference the matching file per module
   - `ItemService` -> `references/services/ItemService.java`
     - `createItem` must validate SKU uniqueness; throw `IllegalStateException` on duplicates
     - `updateItem` forces `setId(path id)`; when SKU changes, exclude self before checking duplicates
     - `deleteItem` must first check references in `inventory` / `purchase_items` / `sales_items`; if referenced, throw an exception suggesting "disable" instead of deleting
     - Null price fields default to 0 to avoid NPE in later BigDecimal operations
   - `PurchaseService` -> `references/services/PurchaseService.java`
     - Keep `@Transactional` boundaries and private method split (`upsertInventory` / `writeStockMove`)
     - Only `draft` / `confirmed` orders can be received; receiving a `received` order throws
     - Keep `createPurchase` / `listPurchases` / `getPurchase` / `listPurchaseItems` methods used by the frontend
   - `InventoryService` -> `references/services/InventoryService.java`
     - `adjustInventory` must write an `adjust` stock move; `quantity` records the delta (may be negative)
     - `listLowStock` filters with `quantity < safety_stock AND safety_stock > 0`
     - Keep `getQuantity` for reuse by sales validation; do not duplicate it
   - `SalesService` -> `references/services/SalesService.java`
     - `shipSales` must **validate all stock first, then deduct (two passes)**; never validate and deduct in one pass
     - Insufficient stock throws `IllegalStateException`; negative stock is forbidden
     - Outbound stock move uses `moveType=out` and a positive `quantity`
     - Keep `createSales` / `listSales` / `getSales` / `listSalesItems` methods used by the frontend

4. **Controller layer**: reference the matching files under `references/controllers/`
   - Paths start with `/api/`; return JSON directly, **do not wrap in `Result<T>`**
   - Controllers only receive parameters and return results; all business logic delegates to Services
   - Purchase and sales APIs must support the endpoints needed by the frontend:
     - Purchases: `GET /api/purchases`, `GET /api/purchases/{id}`, `POST /api/purchases`, `POST /api/purchases/{id}/receive`
     - Sales: `GET /api/sales`, `GET /api/sales/{id}`, `POST /api/sales`, `POST /api/sales/{id}/ship`
     - DTO references: `references/dto/PurchaseOrderRequest.java`, `SalesOrderRequest.java`
   - Must generate `GlobalExceptionHandler`, referencing `references/controllers/GlobalExceptionHandler.java`:
     - `IllegalArgumentException` -> 400; `IllegalStateException` -> 409
     - Cover 4 Spring MVC binding exceptions (missing param / type mismatch / invalid JSON / `@Valid` failure) -> 400
     - Fallback `Exception` -> 500; **must log.error with stack trace**, but never expose stack traces in the response
     - Unified error body `{ok: false, message}`, consistent with controller success responses like `{ok: true}`

5. **Visual frontend**: copy all files under `references/frontend/` to `src/main/resources/static/`
   - `index.html` (entry), `styles.css` (styles), `i18n.js` (English/Chinese dictionary), `app.js` (interaction logic)
   - `init-project.sh` copies them automatically; **if the user already has a project or built it manually, you must still copy them**
   - Includes 5 views: **Dashboard, Items, Inventory, Purchases, Sales**
   - Supports **English / Chinese switching** via the topbar button; the choice is saved in `localStorage` (`erp-lang`), defaults to English, updates static labels, page content, modals, validation messages, and known backend error messages
   - Keep `i18n.js` ASCII-only by storing Chinese strings as `\uXXXX` escapes; do not introduce raw non-ASCII bytes into static assets
   - Frontend calls the backend via same-origin `fetch('/api/...')`; backend errors `{ok:false,message}` are shown as toasts
   - Do not switch to a Node-built framework unless the user explicitly asks; keep static assets so `mvn spring-boot:run` is enough
   - Item/inventory pagination fields match MyBatis-Plus `Page` (`records` / `total` / `current` / `pages`)

### Step 4: Start and verify
Run `scripts/run-dev.sh` to start the server. Verify:
- `http://localhost:8080/` opens the visual UI and all 5 menus work
- `http://localhost:8080/api/items` returns an empty list/page on success
- If the frontend returns 404, check whether `src/main/resources/static/index.html` was copied

---

## Key Constraints (Must Follow)

### Transactions and Data Consistency
- Purchase receiving must use `@Transactional` and perform all three actions: update inventory, write stock moves, update order status
- Sales shipping does the same, and must use **two passes**: first pass validates all stock, second pass deducts and writes stock moves
- Every inventory change **must write a row to `stock_moves`**; never only update `inventory.quantity`

### Data Types
- Amount and quantity fields use `BigDecimal`; **never** `double` / `float`
- Do **not** add `@Positive` validation to stock move `quantity`, and do **not** add `CHECK(quantity > 0)` in the database; otherwise negative `adjust` moves would fail

### Stock Move Sign Rules (Three moveType Semantics)
| moveType | Scenario | quantity sign |
|----------|----------|---------------|
| `in` | Purchase receiving | Always positive |
| `out` | Sales shipping | Always positive (direction is expressed by type; **do not make it negative**) |
| `adjust` | Inventory adjustment | Delta: positive for surplus, negative for shortage |

### Business Rules
- Validate sufficient stock before sales shipping; throw on shortage; **negative stock is not allowed**
- Purchase stock increases only on "Receive"; creating an order does not change stock
- Inventory below `safety_stock` is highlighted in the low-stock alert query

### Visual Frontend
- Static assets must live in `src/main/resources/static/` and open at `/` without Node/npm
- Must cover: Dashboard (stat cards + low-stock alerts), Items, Inventory (adjust/alert), Purchases (create/receive), Sales (create/ship)
- Must provide English/Chinese language switching in the topbar, covering static labels, content, modals, validation toasts, and common backend errors; persist selection in `localStorage`
- Keep `i18n.js` ASCII-only (Chinese via `\uXXXX` escapes) to avoid Windows encoding issues
- Frontend must read backend `{ok:false,message}` errors and show them; never swallow failures
- Creating purchase/sales orders sets status to `draft` with no stock change; stock only changes when clicking "Receive" / "Ship"

---

## Output Format
After generating code, explain in one sentence: **which files were generated and what to do next**.
Example: "Generated Item entity + ItemMapper + ItemService + ItemController and copied the visual frontend to static/. Next, generate the inventory module; please confirm."
