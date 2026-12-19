-- ============================================================
-- 简易 ERP 系统建表脚本（PostgreSQL 15+）
--
-- 执行方式：
--   1) 先创建数据库：createdb -U postgres erp_mvp
--   2) 再执行本脚本：psql -U postgres -d erp_mvp -f schema-pgsql.sql
--
-- 与 MySQL 版本的差异：
--   - 自增主键用 BIGSERIAL（MySQL 为 AUTO_INCREMENT）
--   - DATETIME 用 TIMESTAMP
--   - 索引用独立 CREATE INDEX（MySQL 可写在 CREATE TABLE 内）
--   - 表/字段注释用 COMMENT ON（MySQL 用内联 COMMENT）
--   - updated_at 由触发器维护（MySQL 用 ON UPDATE CURRENT_TIMESTAMP）
-- ============================================================

-- 1. 物料表
CREATE TABLE IF NOT EXISTS items (
  id          BIGSERIAL    PRIMARY KEY,
  sku         VARCHAR(64)  NOT NULL UNIQUE,
  name        VARCHAR(128) NOT NULL,
  category    VARCHAR(64)  DEFAULT NULL,
  unit        VARCHAR(16)  NOT NULL DEFAULT '个',
  cost_price  DECIMAL(12,2) NOT NULL DEFAULT 0,
  sale_price  DECIMAL(12,2) NOT NULL DEFAULT 0,
  created_at  TIMESTAMP    NOT NULL DEFAULT CURRENT_TIMESTAMP
);

CREATE INDEX IF NOT EXISTS idx_items_category ON items (category);

COMMENT ON TABLE  items            IS '物料主数据';
COMMENT ON COLUMN items.sku        IS '物料编码';
COMMENT ON COLUMN items.name       IS '物料名称';
COMMENT ON COLUMN items.category   IS '分类';
COMMENT ON COLUMN items.unit       IS '单位';
COMMENT ON COLUMN items.cost_price IS '成本价';
COMMENT ON COLUMN items.sale_price IS '销售价';

-- 2. 库存表（按 物料 + 仓库 唯一）
CREATE TABLE IF NOT EXISTS inventory (
  id           BIGSERIAL    PRIMARY KEY,
  item_id      BIGINT       NOT NULL,
  warehouse    VARCHAR(64)  NOT NULL DEFAULT '默认仓',
  quantity     DECIMAL(14,3) NOT NULL DEFAULT 0,
  safety_stock DECIMAL(14,3) NOT NULL DEFAULT 0,
  updated_at   TIMESTAMP    NOT NULL DEFAULT CURRENT_TIMESTAMP,
  CONSTRAINT uk_inventory_item_wh UNIQUE (item_id, warehouse),
  CONSTRAINT fk_inventory_item FOREIGN KEY (item_id) REFERENCES items(id)
);

COMMENT ON TABLE  inventory              IS '库存';
COMMENT ON COLUMN inventory.item_id      IS '物料ID';
COMMENT ON COLUMN inventory.warehouse    IS '仓库';
COMMENT ON COLUMN inventory.quantity     IS '当前库存';
COMMENT ON COLUMN inventory.safety_stock IS '安全库存';

-- PostgreSQL 没有 ON UPDATE CURRENT_TIMESTAMP，用触发器维护 updated_at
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

-- 3. 采购单主表
CREATE TABLE IF NOT EXISTS purchase_orders (
  id           BIGSERIAL    PRIMARY KEY,
  po_no        VARCHAR(64)  NOT NULL UNIQUE,
  supplier     VARCHAR(128) NOT NULL,
  status       VARCHAR(16)  NOT NULL DEFAULT 'draft',
  total_amount DECIMAL(14,2) NOT NULL DEFAULT 0,
  created_at   TIMESTAMP    NOT NULL DEFAULT CURRENT_TIMESTAMP
);

CREATE INDEX IF NOT EXISTS idx_po_status ON purchase_orders (status);

COMMENT ON TABLE  purchase_orders              IS '采购单';
COMMENT ON COLUMN purchase_orders.po_no        IS '采购单号';
COMMENT ON COLUMN purchase_orders.supplier     IS '供应商';
COMMENT ON COLUMN purchase_orders.status       IS 'draft/confirmed/received/cancelled';
COMMENT ON COLUMN purchase_orders.total_amount IS '总金额';

-- 4. 采购明细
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

COMMENT ON TABLE  purchase_items          IS '采购明细';
COMMENT ON COLUMN purchase_items.po_id    IS '采购单ID';
COMMENT ON COLUMN purchase_items.item_id  IS '物料ID';
COMMENT ON COLUMN purchase_items.quantity IS '采购数量';
COMMENT ON COLUMN purchase_items.price    IS '采购单价';

-- 5. 销售单主表
CREATE TABLE IF NOT EXISTS sales_orders (
  id           BIGSERIAL    PRIMARY KEY,
  so_no        VARCHAR(64)  NOT NULL UNIQUE,
  customer     VARCHAR(128) NOT NULL,
  status       VARCHAR(16)  NOT NULL DEFAULT 'draft',
  total_amount DECIMAL(14,2) NOT NULL DEFAULT 0,
  created_at   TIMESTAMP    NOT NULL DEFAULT CURRENT_TIMESTAMP
);

CREATE INDEX IF NOT EXISTS idx_so_status ON sales_orders (status);

COMMENT ON TABLE  sales_orders              IS '销售单';
COMMENT ON COLUMN sales_orders.so_no        IS '销售单号';
COMMENT ON COLUMN sales_orders.customer     IS '客户';
COMMENT ON COLUMN sales_orders.status       IS 'draft/confirmed/shipped/cancelled';
COMMENT ON COLUMN sales_orders.total_amount IS '总金额';

-- 6. 销售明细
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

COMMENT ON TABLE  sales_items          IS '销售明细';
COMMENT ON COLUMN sales_items.so_id    IS '销售单ID';
COMMENT ON COLUMN sales_items.item_id  IS '物料ID';
COMMENT ON COLUMN sales_items.quantity IS '销售数量';
COMMENT ON COLUMN sales_items.price    IS '销售单价';

-- 7. 库存流水（审计，所有库存变动必须写入）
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

COMMENT ON TABLE  stock_moves           IS '库存流水';
COMMENT ON COLUMN stock_moves.item_id   IS '物料ID';
COMMENT ON COLUMN stock_moves.move_type IS 'in/out/adjust';
COMMENT ON COLUMN stock_moves.quantity  IS '变动数量（in/out 为正，adjust 可正可负）';
COMMENT ON COLUMN stock_moves.ref_type  IS 'purchase/sales/manual';
COMMENT ON COLUMN stock_moves.ref_id    IS '关联单据ID';

-- ============================================================
-- 种子数据（可选，便于验证）
-- ============================================================
INSERT INTO items (sku, name, category, unit, cost_price, sale_price)
VALUES ('SKU-001', '测试物料A', '默认分类', '个', 10.00, 15.00)
ON CONFLICT (sku) DO UPDATE SET name = EXCLUDED.name;
