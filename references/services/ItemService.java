package com.example.erp.service;

import com.baomidou.mybatisplus.core.conditions.query.LambdaQueryWrapper;
import com.baomidou.mybatisplus.extension.plugins.pagination.Page;
import com.example.erp.entity.Inventory;
import com.example.erp.entity.Item;
import com.example.erp.entity.PurchaseItem;
import com.example.erp.entity.SalesItem;
import com.example.erp.mapper.InventoryMapper;
import com.example.erp.mapper.ItemMapper;
import com.example.erp.mapper.PurchaseItemMapper;
import com.example.erp.mapper.SalesItemMapper;
import lombok.RequiredArgsConstructor;
import org.springframework.stereotype.Service;
import org.springframework.transaction.annotation.Transactional;

/**
 * Item master data service.
 *
 * <p>Reference implementation: item CRUD. Keeps the same layered style and
 * transaction boundaries as the purchase/sales/inventory services.
 * Items are the source of all business data, so this service also enforces
 * SKU uniqueness and reference checks before deletion.
 */
@Service
@RequiredArgsConstructor
public class ItemService {

    private final ItemMapper itemMapper;
    private final InventoryMapper inventoryMapper;
    private final PurchaseItemMapper purchaseItemMapper;
    private final SalesItemMapper salesItemMapper;

    // ============================================================
    // 1. Create
    // ============================================================

    /**
     * Create an item.
     *
     * <p>Key constraints:
     * <ul>
     *   <li>SKU is required and globally unique; duplicates throw an exception
     *       (DB has a unique index, but pre-check gives a friendly message)</li>
     *   <li>name is required</li>
     *   <li>null prices are defaulted to 0 to avoid NPE in later calculations</li>
     * </ul>
     */
    @Transactional(rollbackFor = Exception.class)
    public Item createItem(Item item) {
        if (item == null || item.getSku() == null || item.getSku().isBlank()) {
            throw new IllegalArgumentException("Item SKU must not be empty");
        }
        if (item.getName() == null || item.getName().isBlank()) {
            throw new IllegalArgumentException("Item name must not be empty");
        }
        Long exists = itemMapper.selectCount(
                new LambdaQueryWrapper<Item>().eq(Item::getSku, item.getSku()));
        if (exists != null && exists > 0) {
            throw new IllegalStateException("Item SKU already exists: " + item.getSku());
        }

        if (item.getUnit() == null || item.getUnit().isBlank()) {
            item.setUnit("pcs");
        }
        if (item.getCostPrice() == null) {
            item.setCostPrice(java.math.BigDecimal.ZERO);
        }
        if (item.getSalePrice() == null) {
            item.setSalePrice(java.math.BigDecimal.ZERO);
        }
        itemMapper.insert(item);
        return item;
    }

    // ============================================================
    // 2. Update
    // ============================================================

    /**
     * Update an item.
     *
     * <p>Key constraints:
     * <ul>
     *   <li>Item must exist</li>
     *   <li>If SKU changes, re-check uniqueness excluding itself</li>
     *   <li>id cannot be overwritten; the path id always wins</li>
     * </ul>
     */
    @Transactional(rollbackFor = Exception.class)
    public Item updateItem(Long id, Item item) {
        if (id == null) {
            throw new IllegalArgumentException("Item id must not be null");
        }
        Item existing = itemMapper.selectById(id);
        if (existing == null) {
            throw new IllegalArgumentException("Item not found: " + id);
        }
        if (item == null) {
            throw new IllegalArgumentException("Request body must not be empty");
        }

        // If SKU changes, check uniqueness
        if (item.getSku() != null && !item.getSku().isBlank()
                && !item.getSku().equals(existing.getSku())) {
            Long dup = itemMapper.selectCount(
                    new LambdaQueryWrapper<Item>()
                            .eq(Item::getSku, item.getSku())
                            .ne(Item::getId, id));
            if (dup != null && dup > 0) {
                throw new IllegalStateException("Item SKU already exists: " + item.getSku());
            }
        }

        item.setId(id); // force path id to prevent primary key tampering
        itemMapper.updateById(item);
        return itemMapper.selectById(id);
    }

    // ============================================================
    // 3. Delete (with reference checks)
    // ============================================================

    /**
     * Delete an item.
     *
     * <p>Key constraints: an item referenced by inventory, purchase lines or
     * sales lines cannot be deleted; otherwise foreign keys break or orphan
     * data remains. Clear references first or disable the item instead.
     *
     * <p>Note: schema has no is_active column on items. If a "disable" feature
     * is needed, add an active column first and expose a disable endpoint
     * instead of deleting referenced items directly.
     */
    @Transactional(rollbackFor = Exception.class)
    public void deleteItem(Long id) {
        if (id == null) {
            throw new IllegalArgumentException("Item id must not be null");
        }
        Item existing = itemMapper.selectById(id);
        if (existing == null) {
            throw new IllegalArgumentException("Item not found: " + id);
        }

        Long invRef = inventoryMapper.selectCount(
                new LambdaQueryWrapper<Inventory>().eq(Inventory::getItemId, id));
        if (invRef != null && invRef > 0) {
            throw new IllegalStateException(
                    "Item has inventory records and cannot be deleted; clear stock or disable it first: "
                            + existing.getSku());
        }

        Long poRef = purchaseItemMapper.selectCount(
                new LambdaQueryWrapper<PurchaseItem>().eq(PurchaseItem::getItemId, id));
        if (poRef != null && poRef > 0) {
            throw new IllegalStateException(
                    "Item is referenced by purchase order lines and cannot be deleted: "
                            + existing.getSku());
        }

        Long soRef = salesItemMapper.selectCount(
                new LambdaQueryWrapper<SalesItem>().eq(SalesItem::getItemId, id));
        if (soRef != null && soRef > 0) {
            throw new IllegalStateException(
                    "Item is referenced by sales order lines and cannot be deleted: "
                            + existing.getSku());
        }

        itemMapper.deleteById(id);
    }

    // ============================================================
    // 4. Query
    // ============================================================

    /** Get item by id; throw if not found. */
    public Item getById(Long id) {
        Item item = itemMapper.selectById(id);
        if (item == null) {
            throw new IllegalArgumentException("Item not found: " + id);
        }
        return item;
    }

    /** Paginated query with optional keyword (name/SKU) and category filters. */
    public Page<Item> pageItems(long page, long size, String keyword, String category) {
        Page<Item> p = new Page<>(page, size);
        LambdaQueryWrapper<Item> wrapper = new LambdaQueryWrapper<>();
        if (keyword != null && !keyword.isBlank()) {
            wrapper.and(w -> w.like(Item::getName, keyword)
                              .or()
                              .like(Item::getSku, keyword));
        }
        if (category != null && !category.isBlank()) {
            wrapper.eq(Item::getCategory, category);
        }
        wrapper.orderByDesc(Item::getId);
        return itemMapper.selectPage(p, wrapper);
    }
}
