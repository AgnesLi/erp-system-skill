-- ============================================================
-- 简易 ERP 系统建表脚本（MySQL 8.0）
-- 执行方式：mysql -u root -p erp_mvp < schema-mysql.sql
-- 说明：仅在选择 --db mysql 时使用；PostgreSQL 请用 schema-pgsql.sql
-- ============================================================

CREATE DATABASE IF NOT EXISTS erp_mvp
  DEFAULT CHARACTER SET utf8mb4
  COLLATE utf8mb4_general_ci;

USE erp_mvp;

-- 1. 物料表
CREATE TABLE IF NOT EXISTS items (
  id          BIGINT       PRIMARY KEY AUTO_INCREMENT,
  sku         VARCHAR(64)  NOT NULL UNIQUE COMMENT '物料编码',
  name        VARCHAR(128) NOT NULL COMMENT '物料名称',
  category    VARCHAR(64)  DEFAULT NULL COMMENT '分类',
  unit        VARCHAR(16)  NOT NULL DEFAULT '个' COMMENT '单位',
  cost_price  DECIMAL(12,2) NOT NULL DEFAULT 0 COMMENT '成本价',
  sale_price  DECIMAL(12,2) NOT NULL DEFAULT 0 COMMENT '销售价',
  created_at  DATETIME     NOT NULL DEFAULT CURRENT_TIMESTAMP,
  INDEX idx_items_category (category)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COMMENT='物料主数据';

-- 2. 库存表（按 物料 + 仓库 唯一）
CREATE TABLE IF NOT EXISTS inventory (
  id           BIGINT       PRIMARY KEY AUTO_INCREMENT,
  item_id      BIGINT       NOT NULL COMMENT '物料ID',
  warehouse    VARCHAR(64)  NOT NULL DEFAULT '默认仓' COMMENT '仓库',
  quantity     DECIMAL(14,3) NOT NULL DEFAULT 0 COMMENT '当前库存',
  safety_stock DECIMAL(14,3) NOT NULL DEFAULT 0 COMMENT '安全库存',
  updated_at   DATETIME     NOT NULL DEFAULT CURRENT_TIMESTAMP
                            ON UPDATE CURRENT_TIMESTAMP,
  UNIQUE KEY uk_inventory_item_wh (item_id, warehouse),
  CONSTRAINT fk_inventory_item FOREIGN KEY (item_id) REFERENCES items(id)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COMMENT='库存';

-- 3. 采购单主表
CREATE TABLE IF NOT EXISTS purchase_orders (
  id           BIGINT       PRIMARY KEY AUTO_INCREMENT,
  po_no        VARCHAR(64)  NOT NULL UNIQUE COMMENT '采购单号',
  supplier     VARCHAR(128) NOT NULL COMMENT '供应商',
  status       VARCHAR(16)  NOT NULL DEFAULT 'draft'
                            COMMENT 'draft/confirmed/received/cancelled',
  total_amount DECIMAL(14,2) NOT NULL DEFAULT 0 COMMENT '总金额',
  created_at   DATETIME     NOT NULL DEFAULT CURRENT_TIMESTAMP,
  INDEX idx_po_status (status)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COMMENT='采购单';

-- 4. 采购明细
CREATE TABLE IF NOT EXISTS purchase_items (
  id       BIGINT       PRIMARY KEY AUTO_INCREMENT,
  po_id    BIGINT       NOT NULL COMMENT '采购单ID',
  item_id  BIGINT       NOT NULL COMMENT '物料ID',
  quantity DECIMAL(14,3) NOT NULL COMMENT '采购数量',
  price    DECIMAL(12,2) NOT NULL COMMENT '采购单价',
  CONSTRAINT fk_pi_po   FOREIGN KEY (po_id)   REFERENCES purchase_orders(id),
  CONSTRAINT fk_pi_item FOREIGN KEY (item_id) REFERENCES items(id),
  INDEX idx_pi_po (po_id)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COMMENT='采购明细';

-- 5. 销售单主表
CREATE TABLE IF NOT EXISTS sales_orders (
  id           BIGINT       PRIMARY KEY AUTO_INCREMENT,
  so_no        VARCHAR(64)  NOT NULL UNIQUE COMMENT '销售单号',
  customer     VARCHAR(128) NOT NULL COMMENT '客户',
  status       VARCHAR(16)  NOT NULL DEFAULT 'draft'
                            COMMENT 'draft/confirmed/shipped/cancelled',
  total_amount DECIMAL(14,2) NOT NULL DEFAULT 0 COMMENT '总金额',
  created_at   DATETIME     NOT NULL DEFAULT CURRENT_TIMESTAMP,
  INDEX idx_so_status (status)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COMMENT='销售单';

-- 6. 销售明细
CREATE TABLE IF NOT EXISTS sales_items (
  id       BIGINT       PRIMARY KEY AUTO_INCREMENT,
  so_id    BIGINT       NOT NULL COMMENT '销售单ID',
  item_id  BIGINT       NOT NULL COMMENT '物料ID',
  quantity DECIMAL(14,3) NOT NULL COMMENT '销售数量',
  price    DECIMAL(12,2) NOT NULL COMMENT '销售单价',
  CONSTRAINT fk_si_so   FOREIGN KEY (so_id)   REFERENCES sales_orders(id),
  CONSTRAINT fk_si_item FOREIGN KEY (item_id) REFERENCES items(id),
  INDEX idx_si_so (so_id)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COMMENT='销售明细';

-- 7. 库存流水（审计，所有库存变动必须写入）
CREATE TABLE IF NOT EXISTS stock_moves (
  id         BIGINT       PRIMARY KEY AUTO_INCREMENT,
  item_id    BIGINT       NOT NULL COMMENT '物料ID',
  move_type  VARCHAR(8)   NOT NULL COMMENT 'in/out/adjust',
  quantity   DECIMAL(14,3) NOT NULL COMMENT '变动数量（in/out 为正，adjust 可正可负）',
  ref_type   VARCHAR(16)  DEFAULT NULL COMMENT 'purchase/sales/manual',
  ref_id     BIGINT       DEFAULT NULL COMMENT '关联单据ID',
  created_at DATETIME     NOT NULL DEFAULT CURRENT_TIMESTAMP,
  CONSTRAINT fk_sm_item FOREIGN KEY (item_id) REFERENCES items(id),
  INDEX idx_sm_item (item_id),
  INDEX idx_sm_ref  (ref_type, ref_id)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COMMENT='库存流水';

-- ============================================================
-- 种子数据（可选，便于验证）
-- ============================================================
INSERT INTO items (sku, name, category, unit, cost_price, sale_price)
VALUES ('SKU-001', '测试物料A', '默认分类', '个', 10.00, 15.00)
ON DUPLICATE KEY UPDATE name = VALUES(name);