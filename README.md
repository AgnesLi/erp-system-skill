# erp-java-builder - Simple Java ERP System Skill

[English](README.md) | [简体中文](README.zh-CN.md)

A Claude Code Skill for quickly scaffolding a Spring Boot 3 + MyBatis-Plus ERP backend.
The database is not fixed to MySQL: both **MySQL 8.0** and **PostgreSQL 15+ (pgsql, optional)** are supported, selected explicitly by the user (no default).
Covers four core modules - **item master data, purchase receiving, inventory management, and sales shipping** - forming a complete stock-in/stock-out loop.
Includes a native HTML/CSS/JS visual frontend (no Node build required); start the backend and open `http://localhost:8080/`. The topbar language button switches the entire UI between English and Chinese and remembers the choice in `localStorage`.

All generated code, comments, messages, UI text, seed data, and reference docs are in English/ASCII for maximum compatibility on Windows terminals with non-UTF8 code pages. A Chinese translation of this README is available at `README.zh-CN.md`.

---

## Directory Structure

```text
erp-java-builder/
|-- README.md                       # This file (for humans, not read by the Agent)
|-- README.zh-CN.md                 # Chinese translation of this file
|-- SKILL.md                        # Agent entry point (core instructions)
|-- references/                     # Reference resources (read on demand)
|   |-- schema-mysql.sql            # MySQL 8.0 schema script
|   |-- schema-pgsql.sql            # PostgreSQL 15+ schema script (ASCII-only)
|   |-- Entities.md                 # Entity field contract + stock_moves sign rules
|   |-- pom-template.xml            # Maven dependency template (mysql / pgsql driver profiles)
|   |-- services/                   # Reference business logic
|   |   |-- ItemService.java        # Item CRUD (unique SKU, delete reference checks)
|   |   |-- PurchaseService.java    # Purchase receiving adds stock
|   |   |-- InventoryService.java   # Inventory adjustment + low-stock alerts
|   |   `-- SalesService.java       # Sales shipping deducts stock (with stock validation)
|   |-- dto/                        # Request body references
|   |   |-- PurchaseOrderRequest.java
|   |   `-- SalesOrderRequest.java
|   |-- controllers/                # API layer references
|   |   |-- ItemController.java
|   |   |-- PurchaseController.java
|   |   |-- InventoryController.java
|   |   |-- SalesController.java
|   |   `-- GlobalExceptionHandler.java  # Global error handling (400/409/500)
|   `-- frontend/                   # Visual frontend (copied to src/main/resources/static/)
|       |-- index.html              # Page entry (sidebar + 5 views)
|       |-- styles.css              # UI styles
|       |-- i18n.js                 # English / Chinese dictionaries (Unicode-escaped)
|       `-- app.js                  # Interaction logic (fetch /api/**, language toggle)
`-- scripts/                        # Executable scripts (invoked by the Agent via bash)
    |-- init-project.sh             # Initialize Maven project skeleton (--db mysql|pgsql)
    `-- run-dev.sh                  # Start the Spring Boot dev server
```
