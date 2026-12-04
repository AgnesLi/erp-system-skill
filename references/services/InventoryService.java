package com.example.erp.service;

import com.baomidou.mybatisplus.core.conditions.query.LambdaQueryWrapper;
import com.baomidou.mybatisplus.extension.plugins.pagination.Page;
import com.example.erp.entity.Inventory;
import com.example.erp.entity.Item;
import com.example.erp.entity.StockMove;
import com.example.erp.mapper.InventoryMapper;
import com.example.erp.mapper.ItemMapper;
import com.example.erp.mapper.StockMoveMapper;
import lombok.RequiredArgsConstructor;
import org.springframework.stereotype.Service;
import org.springframework.transaction.annotation.Transactional;

import java.math.BigDecimal;
import java.util.ArrayList;
import java.util.List;

/**
 * 库存业务服务。
 *
 * <p>参考实现：库存调整 + 库存预警查询。Agent 生成库存相关代码时应保持与此类
 * 相同的分层风格、事务边界和 BigDecimal 用法。
 */
@Service
@RequiredArgsConstructor
public class InventoryService {

    private final InventoryMapper inventoryMapper;
    private final ItemMapper itemMapper;
    private final StockMoveMapper stockMoveMapper;

    // ============================================================
    // 一、库存调整（手动盘盈 / 盘亏）
    // ============================================================

    /**
     * 库存调整：把某个物料在指定仓库的库存直接设置为目标值，并写一条 adjust 流水。
     *
     * <p>关键约束：
     * <ul>
     *   <li>库存记录不存在则新建（quantity 初始为 0，再调整）</li>
     *   <li>目标数量不能为负，否则抛异常</li>
     *   <li>流水 quantity 记“变动量”（正为盘盈，负为盘亏），moveType=adjust</li>
     *   <li>整个方法在一个事务内</li>
     * </ul>
     *
     * @param itemId    物料ID
     * @param warehouse 仓库名，传 null 时用"默认仓"
     * @param targetQty 调整后的目标库存
     * @param reason    调整原因（写入流水 refType 便于追溯，可空）
     */
    @Transactional(rollbackFor = Exception.class)
    public Inventory adjustInventory(Long itemId, String warehouse,
                                     BigDecimal targetQty, String reason) {
        if (itemId == null) {
            throw new IllegalArgumentException("物料ID不能为空");
        }
        if (targetQty == null || targetQty.compareTo(BigDecimal.ZERO) < 0) {
            throw new IllegalArgumentException("目标库存不能为负: " + targetQty);
        }

        Item item = itemMapper.selectById(itemId);
        if (item == null) {
            throw new IllegalArgumentException("物料不存在: " + itemId);
        }

        String wh = (warehouse == null || warehouse.isBlank()) ? "默认仓" : warehouse;

        Inventory inv = inventoryMapper.selectOne(
                new LambdaQueryWrapper<Inventory>()
                        .eq(Inventory::getItemId, itemId)
                        .eq(Inventory::getWarehouse, wh));

        BigDecimal diff;
        if (inv == null) {
            inv = new Inventory();
            inv.setItemId(itemId);
            inv.setWarehouse(wh);
            inv.setQuantity(targetQty);
            inv.setSafetyStock(BigDecimal.ZERO);
            inventoryMapper.insert(inv);
            diff = targetQty;
        } else {
            diff = targetQty.subtract(inv.getQuantity());
            if (diff.compareTo(BigDecimal.ZERO) == 0) {
                // 无变化，不写流水
                return inv;
            }
            inv.setQuantity(targetQty);
            inventoryMapper.updateById(inv);
        }

        // 写调整流水：quantity 记为变动量（盘盈为正，盘亏为负）
        StockMove move = new StockMove();
        move.setItemId(itemId);
        move.setMoveType("adjust");
        move.setQuantity(diff);
        move.setRefType(reason == null || reason.isBlank() ? "manual" : "adjust:" + reason);
        move.setRefId(null);
        stockMoveMapper.insert(move);

        return inv;
    }

    // ============================================================
    // 二、库存预警查询（低于安全库存）
    // ============================================================

    /**
     * 查询所有低于安全库存的物料记录。
     *
     * <p>预警规则：quantity < safety_stock，且 safety_stock > 0（未设安全库存的不预警）。
     * 按缺口比例（quantity / safety_stock）升序，缺口越大越靠前。
     */
    public List<Inventory> listLowStock() {
        // 用 apply 写原生条件：quantity < safety_stock AND safety_stock > 0
        List<Inventory> list = inventoryMapper.selectList(
                new LambdaQueryWrapper<Inventory>()
                        .apply("quantity < safety_stock AND safety_stock > 0"));

        // 按缺口比例升序（quantity/safety_stock 越小越紧急）
        list.sort((a, b) -> {
            BigDecimal ra = ratio(a.getQuantity(), a.getSafetyStock());
            BigDecimal rb = ratio(b.getQuantity(), b.getSafetyStock());
            return ra.compareTo(rb);
        });
        return list;
    }

    /** 安全比例 = quantity / safety_stock，safety_stock 为 0 时返回 1（视为不紧急）。 */
    private BigDecimal ratio(BigDecimal qty, BigDecimal safety) {
        if (safety == null || safety.compareTo(BigDecimal.ZERO) <= 0) {
            return BigDecimal.ONE;
        }
        BigDecimal q = qty == null ? BigDecimal.ZERO : qty;
        return q.divide(safety, 4, java.math.RoundingMode.HALF_UP);
    }

    /**
     * 分页查询库存，支持按物料名/SKU 模糊过滤，供库存页面使用。
     *
     * @param page     页码（从 1 开始）
     * @param size     每页条数
     * @param keyword  物料名或 SKU 关键字，可空
     */
    public Page<Inventory> pageInventory(long page, long size, String keyword) {
        Page<Inventory> p = new Page<>(page, size);
        LambdaQueryWrapper<Inventory> wrapper = new LambdaQueryWrapper<>();
        if (keyword != null && !keyword.isBlank()) {
            // 先按关键字查出物料ID，再用 in 过滤（避免跨表 join 的复杂 XML）
            List<Item> items = itemMapper.selectList(
                    new LambdaQueryWrapper<Item>()
                            .like(Item::getName, keyword)
                            .or()
                            .like(Item::getSku, keyword));
            if (items.isEmpty()) {
                return p; // 无匹配物料，返回空页
            }
            List<Long> ids = new ArrayList<>();
            for (Item it : items) {
                ids.add(it.getId());
            }
            wrapper.in(Inventory::getItemId, ids);
        }
        wrapper.orderByAsc(Inventory::getItemId);
        return inventoryMapper.selectPage(p, wrapper);
    }

    // ============================================================
    // 三、单物料库存查询（供销售出库校验复用）
    // ============================================================

    /** 查询某物料在某仓库的当前库存，不存在返回 0。 */
    public BigDecimal getQuantity(Long itemId, String warehouse) {
        String wh = (warehouse == null || warehouse.isBlank()) ? "默认仓" : warehouse;
        Inventory inv = inventoryMapper.selectOne(
                new LambdaQueryWrapper<Inventory>()
                        .eq(Inventory::getItemId, itemId)
                        .eq(Inventory::getWarehouse, wh));
        return inv == null ? BigDecimal.ZERO : inv.getQuantity();
    }
}