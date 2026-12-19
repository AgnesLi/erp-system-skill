SET NAMES utf8mb4;

-- ============================================================
-- Simple ERP schema (MySQL 8.0)
-- Run: mysql -u root -p --default-character-set=utf8mb4 < schema-mysql.sql
-- Note: only used when --db mysql is selected.
--       For PostgreSQL use schema-pgsql.sql.
-- ============================================================

CREATE DATABASE IF NOT EXISTS erp_mvp
  DEFAULT CHARACTER SET utf8mb4
  COLLATE utf8mb4_general_ci;

USE erp_mvp;

-- 1. items (item master data)
CREATE TABLE IF NOT EXISTS items (
  id          BIGINT       PRIMARY KEY AUTO_INCREMENT,
  sku         VARCHAR(64)  NOT NULL UNIQUE COMMENT 'SKU',
  name        VARCHAR(128) NOT NULL COMMENT 'item name',
  category    VARCHAR(64)  DEFAULT NULL COMMENT 'category',
  unit        VARCHAR(16)  NOT NULL DEFAULT 'pcs' COMMENT 'unit',
  cost_price  DECIMAL(12,2) NOT NULL DEFAULT 0 COMMENT 'cost price',
  sale_price  DECIMAL(12,2) NOT NULL DEFAULT 0 COMMENT 'sale price',
  created_at  DATETIME     NOT NULL DEFAULT CURRENT_TIMESTAMP,
  INDEX idx_items_category (category)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COMMENT='items';

-- 2. inventory (unique by item + warehouse)
CREATE TABLE IF NOT EXISTS inventory (
  id           BIGINT       PRIMARY KEY AUTO_INCREMENT,
  item_id      BIGINT       NOT NULL COMMENT 'item id',
  warehouse    VARCHAR(64)  NOT NULL DEFAULT 'DEFAULT' COMMENT 'warehouse',
  quantity     DECIMAL(14,3) NOT NULL DEFAULT 0 COMMENT 'current quantity',
  safety_stock DECIMAL(14,3) NOT NULL DEFAULT 0 COMMENT 'safety stock',
  updated_at   DATETIME     NOT NULL DEFAULT CURRENT_TIMESTAMP
                            ON UPDATE CURRENT_TIMESTAMP,
  UNIQUE KEY uk_inventory_item_wh (item_id, warehouse),
  CONSTRAINT fk_inventory_item FOREIGN KEY (item_id) REFERENCES items(id)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COMMENT='inventory';

-- 3. purchase orders
CREATE TABLE IF NOT EXISTS purchase_orders (
  id           BIGINT       PRIMARY KEY AUTO_INCREMENT,
  po_no        VARCHAR(64)  NOT NULL UNIQUE COMMENT 'purchase order no',
  supplier     VARCHAR(128) NOT NULL COMMENT 'supplier',
  status       VARCHAR(16)  NOT NULL DEFAULT 'draft'
                            COMMENT 'draft/confirmed/received/cancelled',
  total_amount DECIMAL(14,2) NOT NULL DEFAULT 0 COMMENT 'total amount',
  created_at   DATETIME     NOT NULL DEFAULT CURRENT_TIMESTAMP,
  INDEX idx_po_status (status)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COMMENT='purchase order';

-- 4. purchase order lines
CREATE TABLE IF NOT EXISTS purchase_items (
  id       BIGINT       PRIMARY KEY AUTO_INCREMENT,
  po_id    BIGINT       NOT NULL COMMENT 'purchase order id',
  item_id  BIGINT       NOT NULL COMMENT 'item id',
  quantity DECIMAL(14,3) NOT NULL COMMENT 'purchase quantity',
  price    DECIMAL(12,2) NOT NULL COMMENT 'purchase unit price',
  CONSTRAINT fk_pi_po   FOREIGN KEY (po_id)   REFERENCES purchase_orders(id),
  CONSTRAINT fk_pi_item FOREIGN KEY (item_id) REFERENCES items(id),
  INDEX idx_pi_po (po_id)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COMMENT='purchase order lines';

-- 5. sales orders
CREATE TABLE IF NOT EXISTS sales_orders (
  id           BIGINT       PRIMARY KEY AUTO_INCREMENT,
  so_no        VARCHAR(64)  NOT NULL UNIQUE COMMENT 'sales order no',
  customer     VARCHAR(128) NOT NULL COMMENT 'customer',
  status       VARCHAR(16)  NOT NULL DEFAULT 'draft'
                            COMMENT 'draft/confirmed/shipped/cancelled',
  total_amount DECIMAL(14,2) NOT NULL DEFAULT 0 COMMENT 'total amount',
  created_at   DATETIME     NOT NULL DEFAULT CURRENT_TIMESTAMP,
  INDEX idx_so_status (status)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COMMENT='sales order';

-- 6. sales order lines
CREATE TABLE IF NOT EXISTS sales_items (
  id       BIGINT       PRIMARY KEY AUTO_INCREMENT,
  so_id    BIGINT       NOT NULL COMMENT 'sales order id',
  item_id  BIGINT       NOT NULL COMMENT 'item id',
  quantity DECIMAL(14,3) NOT NULL COMMENT 'sales quantity',
  price    DECIMAL(12,2) NOT NULL COMMENT 'sales unit price',
  CONSTRAINT fk_si_so   FOREIGN KEY (so_id)   REFERENCES sales_orders(id),
  CONSTRAINT fk_si_item FOREIGN KEY (item_id) REFERENCES items(id),
  INDEX idx_si_so (so_id)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COMMENT='sales order lines';

-- 7. stock moves (audit log; every inventory change must write one row)
CREATE TABLE IF NOT EXISTS stock_moves (
  id         BIGINT       PRIMARY KEY AUTO_INCREMENT,
  item_id    BIGINT       NOT NULL COMMENT 'item id',
  move_type  VARCHAR(8)   NOT NULL COMMENT 'in/out/adjust',
  quantity   DECIMAL(14,3) NOT NULL COMMENT 'signed quantity (in/out positive, adjust may be positive or negative)',
  ref_type   VARCHAR(16)  DEFAULT NULL COMMENT 'purchase/sales/manual',
  ref_id     BIGINT       DEFAULT NULL COMMENT 'related order id',
  created_at DATETIME     NOT NULL DEFAULT CURRENT_TIMESTAMP,
  CONSTRAINT fk_sm_item FOREIGN KEY (item_id) REFERENCES items(id),
  INDEX idx_sm_item (item_id),
  INDEX idx_sm_ref  (ref_type, ref_id)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COMMENT='stock movement log';

-- ============================================================
-- Seed data (optional, for quick verification)
-- ============================================================
INSERT INTO items (sku, name, category, unit, cost_price, sale_price)
VALUES ('SKU-001', 'Test Item A', 'Default Category', 'pcs', 10.00, 15.00)
ON DUPLICATE KEY UPDATE name = VALUES(name);
