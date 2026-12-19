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
 * Inventory service.
 *
 * <p>Reference implementation: inventory adjustment + low-stock alert query.
 * Generated inventory code should keep the same layered style, transaction
 * boundaries and BigDecimal usage.
 */
@Service
@RequiredArgsConstructor
public class InventoryService {

    private static final String DEFAULT_WAREHOUSE = "DEFAULT";

    private final InventoryMapper inventoryMapper;
    private final ItemMapper itemMapper;
    private final StockMoveMapper stockMoveMapper;

    // ============================================================
    // 1. Inventory adjustment (manual surplus / shortage)
    // ============================================================

    /**
     * Adjust inventory to a target quantity for an item in a warehouse,
     * and write an adjust stock move.
     *
     * <p>Key constraints:
     * <ul>
     *   <li>Create the inventory record if absent (starts from 0, then adjusts)</li>
     *   <li>Target quantity cannot be negative</li>
     *   <li>Stock move quantity records the delta (positive surplus, negative shortage), moveType=adjust</li>
     *   <li>The whole method runs in one transaction</li>
     * </ul>
     *
     * @param itemId    item id
     * @param warehouse warehouse name; null/blank falls back to "DEFAULT"
     * @param targetQty target quantity after adjustment
     * @param reason    adjustment reason (stored in refType for audit, optional)
     */
    @Transactional(rollbackFor = Exception.class)
    public Inventory adjustInventory(Long itemId, String warehouse,
                                     BigDecimal targetQty, String reason) {
        if (itemId == null) {
            throw new IllegalArgumentException("Item id must not be null");
        }
        if (targetQty == null || targetQty.compareTo(BigDecimal.ZERO) < 0) {
            throw new IllegalArgumentException("Target quantity cannot be negative: " + targetQty);
        }

        Item item = itemMapper.selectById(itemId);
        if (item == null) {
            throw new IllegalArgumentException("Item not found: " + itemId);
        }

        String wh = (warehouse == null || warehouse.isBlank()) ? DEFAULT_WAREHOUSE : warehouse;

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
                // No change, do not write a stock move
                return inv;
            }
            inv.setQuantity(targetQty);
            inventoryMapper.updateById(inv);
        }

        // Write adjust stock move: quantity is the delta (positive surplus, negative shortage)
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
    // 2. Low-stock alert query (below safety stock)
    // ============================================================

    /**
     * Query all inventory records below safety stock.
     *
     * <p>Alert rule: quantity < safety_stock AND safety_stock > 0
     * (records without a configured safety stock are ignored).
     * Sorted by shortage ratio (quantity / safety_stock) ascending,
     * so the most urgent shortage comes first.
     */
    public List<Inventory> listLowStock() {
        // Native condition via apply: quantity < safety_stock AND safety_stock > 0
        List<Inventory> list = inventoryMapper.selectList(
                new LambdaQueryWrapper<Inventory>()
                        .apply("quantity < safety_stock AND safety_stock > 0"));

        // Sort by shortage ratio ascending (lower quantity/safety_stock is more urgent)
        list.sort((a, b) -> {
            BigDecimal ra = ratio(a.getQuantity(), a.getSafetyStock());
            BigDecimal rb = ratio(b.getQuantity(), b.getSafetyStock());
            return ra.compareTo(rb);
        });
        return list;
    }

    /** Safety ratio = quantity / safety_stock; returns 1 when safety_stock <= 0 (not urgent). */
    private BigDecimal ratio(BigDecimal qty, BigDecimal safety) {
        if (safety == null || safety.compareTo(BigDecimal.ZERO) <= 0) {
            return BigDecimal.ONE;
        }
        BigDecimal q = qty == null ? BigDecimal.ZERO : qty;
        return q.divide(safety, 4, java.math.RoundingMode.HALF_UP);
    }

    /**
     * Paginated inventory query with optional item name / SKU keyword filter,
     * used by the inventory page.
     *
     * @param page    page number (starts from 1)
     * @param size    page size
     * @param keyword item name or SKU keyword, optional
     */
    public Page<Inventory> pageInventory(long page, long size, String keyword) {
        Page<Inventory> p = new Page<>(page, size);
        LambdaQueryWrapper<Inventory> wrapper = new LambdaQueryWrapper<>();
        if (keyword != null && !keyword.isBlank()) {
            // Find matching item ids first, then filter with IN (avoids complex join XML)
            List<Item> items = itemMapper.selectList(
                    new LambdaQueryWrapper<Item>()
                            .like(Item::getName, keyword)
                            .or()
                            .like(Item::getSku, keyword));
            if (items.isEmpty()) {
                return p; // no matching items, return empty page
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
    // 3. Single item inventory query (reused by sales shipping check)
    // ============================================================

    /** Get current quantity for an item in a warehouse; returns 0 if absent. */
    public BigDecimal getQuantity(Long itemId, String warehouse) {
        String wh = (warehouse == null || warehouse.isBlank()) ? DEFAULT_WAREHOUSE : warehouse;
        Inventory inv = inventoryMapper.selectOne(
                new LambdaQueryWrapper<Inventory>()
                        .eq(Inventory::getItemId, itemId)
                        .eq(Inventory::getWarehouse, wh));
        return inv == null ? BigDecimal.ZERO : inv.getQuantity();
    }
}
