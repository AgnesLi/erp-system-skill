SET client_encoding = 'UTF8';

-- ============================================================
-- Simple ERP schema (PostgreSQL 15+)
--
-- Run:
--   1) createdb -U postgres erp_mvp
--   2) psql -U postgres -d erp_mvp -f schema-pgsql.sql
--
-- Notes:
--   - This file is ASCII-only so it can be executed safely on Windows
--     terminals with non-UTF8 code pages (GBK / CP936 / WIN1252).
--   - Default values / seed data are plain English strings.
--   - Primary keys use BIGSERIAL, timestamps use TIMESTAMP.
--   - inventory.updated_at is maintained by a BEFORE UPDATE trigger.
-- ============================================================

-- 1. items
CREATE TABLE IF NOT EXISTS items (
  id          BIGSERIAL    PRIMARY KEY,
  sku         VARCHAR(64)  NOT NULL UNIQUE,
  name        VARCHAR(128) NOT NULL,
  category    VARCHAR(64)  DEFAULT NULL,
  unit        VARCHAR(16)  NOT NULL DEFAULT 'pcs',
  cost_price  DECIMAL(12,2) NOT NULL DEFAULT 0,
  sale_price  DECIMAL(12,2) NOT NULL DEFAULT 0,
  created_at  TIMESTAMP    NOT NULL DEFAULT CURRENT_TIMESTAMP
);

CREATE INDEX IF NOT EXISTS idx_items_category ON items (category);

COMMENT ON TABLE  items            IS 'item master data';
COMMENT ON COLUMN items.sku        IS 'stock keeping unit (unique)';
COMMENT ON COLUMN items.name       IS 'item name';
COMMENT ON COLUMN items.category   IS 'category';
COMMENT ON COLUMN items.unit       IS 'unit';
COMMENT ON COLUMN items.cost_price IS 'cost price';
COMMENT ON COLUMN items.sale_price IS 'sale price';

-- 2. inventory (unique by item + warehouse)
CREATE TABLE IF NOT EXISTS inventory (
  id           BIGSERIAL    PRIMARY KEY,
  item_id      BIGINT       NOT NULL,
  warehouse    VARCHAR(64)  NOT NULL DEFAULT 'DEFAULT',
  quantity     DECIMAL(14,3) NOT NULL DEFAULT 0,
  safety_stock DECIMAL(14,3) NOT NULL DEFAULT 0,
  updated_at   TIMESTAMP    NOT NULL DEFAULT CURRENT_TIMESTAMP,
  CONSTRAINT uk_inventory_item_wh UNIQUE (item_id, warehouse),
  CONSTRAINT fk_inventory_item FOREIGN KEY (item_id) REFERENCES items(id)
);

COMMENT ON TABLE  inventory              IS 'inventory';
COMMENT ON COLUMN inventory.item_id      IS 'item id';
COMMENT ON COLUMN inventory.warehouse    IS 'warehouse name';
COMMENT ON COLUMN inventory.quantity     IS 'current quantity';
COMMENT ON COLUMN inventory.safety_stock IS 'safety stock';

-- PostgreSQL has no ON UPDATE CURRENT_TIMESTAMP, maintain updated_at by trigger
CREATE OR REPLACE FUNCTION trg_set_updated_at()
RETURNS TRIGGER AS $$
BEGIN
  NEW.updated_at = CURRENT_TIMESTAMP;
  RETURN NEW;
END;
$$ LANGUAGE plpgsql;

DROP TRIGGER IF EXISTS trg_inventory_updated_at ON inventory;
CREATE TRIGGER trg_inventory_updated_at
BEFORE UPDATE ON inventory
FOR EACH ROW EXECUTE FUNCTION trg_set_updated_at();

-- 3. purchase orders
CREATE TABLE IF NOT EXISTS purchase_orders (
  id           BIGSERIAL    PRIMARY KEY,
  po_no        VARCHAR(64)  NOT NULL UNIQUE,
  supplier     VARCHAR(128) NOT NULL,
  status       VARCHAR(16)  NOT NULL DEFAULT 'draft',
  total_amount DECIMAL(14,2) NOT NULL DEFAULT 0,
  created_at   TIMESTAMP    NOT NULL DEFAULT CURRENT_TIMESTAMP
);

CREATE INDEX IF NOT EXISTS idx_po_status ON purchase_orders (status);

COMMENT ON TABLE  purchase_orders              IS 'purchase order';
COMMENT ON COLUMN purchase_orders.po_no        IS 'purchase order no';
COMMENT ON COLUMN purchase_orders.supplier     IS 'supplier';
COMMENT ON COLUMN purchase_orders.status       IS 'draft/confirmed/received/cancelled';
COMMENT ON COLUMN purchase_orders.total_amount IS 'total amount';

-- 4. purchase order lines
CREATE TABLE IF NOT EXISTS purchase_items (
  id       BIGSERIAL    PRIMARY KEY,
  po_id    BIGINT       NOT NULL,
  item_id  BIGINT       NOT NULL,
  quantity DECIMAL(14,3) NOT NULL,
  price    DECIMAL(12,2) NOT NULL,
  CONSTRAINT fk_pi_po   FOREIGN KEY (po_id)   REFERENCES purchase_orders(id),
  CONSTRAINT fk_pi_item FOREIGN KEY (item_id) REFERENCES items(id)
);

CREATE INDEX IF NOT EXISTS idx_pi_po ON purchase_items (po_id);

COMMENT ON TABLE  purchase_items          IS 'purchase order lines';
COMMENT ON COLUMN purchase_items.po_id    IS 'purchase order id';
COMMENT ON COLUMN purchase_items.item_id  IS 'item id';
COMMENT ON COLUMN purchase_items.quantity IS 'purchase quantity';
COMMENT ON COLUMN purchase_items.price    IS 'purchase unit price';

-- 5. sales orders
CREATE TABLE IF NOT EXISTS sales_orders (
  id           BIGSERIAL    PRIMARY KEY,
  so_no        VARCHAR(64)  NOT NULL UNIQUE,
  customer     VARCHAR(128) NOT NULL,
  status       VARCHAR(16)  NOT NULL DEFAULT 'draft',
  total_amount DECIMAL(14,2) NOT NULL DEFAULT 0,
  created_at   TIMESTAMP    NOT NULL DEFAULT CURRENT_TIMESTAMP
);

CREATE INDEX IF NOT EXISTS idx_so_status ON sales_orders (status);

COMMENT ON TABLE  sales_orders              IS 'sales order';
COMMENT ON COLUMN sales_orders.so_no        IS 'sales order no';
COMMENT ON COLUMN sales_orders.customer     IS 'customer';
COMMENT ON COLUMN sales_orders.status       IS 'draft/confirmed/shipped/cancelled';
COMMENT ON COLUMN sales_orders.total_amount IS 'total amount';

-- 6. sales order lines
CREATE TABLE IF NOT EXISTS sales_items (
  id       BIGSERIAL    PRIMARY KEY,
  so_id    BIGINT       NOT NULL,
  item_id  BIGINT       NOT NULL,
  quantity DECIMAL(14,3) NOT NULL,
  price    DECIMAL(12,2) NOT NULL,
  CONSTRAINT fk_si_so   FOREIGN KEY (so_id)   REFERENCES sales_orders(id),
  CONSTRAINT fk_si_item FOREIGN KEY (item_id) REFERENCES items(id)
);

CREATE INDEX IF NOT EXISTS idx_si_so ON sales_items (so_id);

COMMENT ON TABLE  sales_items          IS 'sales order lines';
COMMENT ON COLUMN sales_items.so_id    IS 'sales order id';
COMMENT ON COLUMN sales_items.item_id  IS 'item id';
COMMENT ON COLUMN sales_items.quantity IS 'sales quantity';
COMMENT ON COLUMN sales_items.price    IS 'sales unit price';

-- 7. stock moves (audit log, every inventory change must write one row)
CREATE TABLE IF NOT EXISTS stock_moves (
  id         BIGSERIAL    PRIMARY KEY,
  item_id    BIGINT       NOT NULL,
  move_type  VARCHAR(8)   NOT NULL,
  quantity   DECIMAL(14,3) NOT NULL,
  ref_type   VARCHAR(16)  DEFAULT NULL,
  ref_id     BIGINT       DEFAULT NULL,
  created_at TIMESTAMP    NOT NULL DEFAULT CURRENT_TIMESTAMP,
  CONSTRAINT fk_sm_item FOREIGN KEY (item_id) REFERENCES items(id)
);

CREATE INDEX IF NOT EXISTS idx_sm_item ON stock_moves (item_id);
CREATE INDEX IF NOT EXISTS idx_sm_ref  ON stock_moves (ref_type, ref_id);

COMMENT ON TABLE  stock_moves           IS 'stock movement log';
COMMENT ON COLUMN stock_moves.item_id   IS 'item id';
COMMENT ON COLUMN stock_moves.move_type IS 'in/out/adjust';
COMMENT ON COLUMN stock_moves.quantity  IS 'signed quantity (in/out positive, adjust may be positive or negative)';
COMMENT ON COLUMN stock_moves.ref_type  IS 'purchase/sales/manual';
COMMENT ON COLUMN stock_moves.ref_id    IS 'related order id';

-- ============================================================
-- Seed data (optional, for quick verification)
-- ============================================================
INSERT INTO items (sku, name, category, unit, cost_price, sale_price)
VALUES (
  'SKU-001',
  'Test Item A',
  'Default Category',
  'pcs',
  10.00,
  15.00
)
ON CONFLICT (sku) DO UPDATE SET name = EXCLUDED.name;
