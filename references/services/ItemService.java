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
 * 物料主数据服务。
 *
 * <p>参考实现：物料 CRUD。与采购/销售/库存 Service 保持相同的分层风格。
 * 物料是全部业务的源头，因此额外承担 SKU 唯一性校验和删除引用检查。
 */
@Service
@RequiredArgsConstructor
public class ItemService {

    private final ItemMapper itemMapper;
    private final InventoryMapper inventoryMapper;
    private final PurchaseItemMapper purchaseItemMapper;
    private final SalesItemMapper salesItemMapper;

    // ============================================================
    // 一、新增
    // ============================================================

    /**
     * 新增物料。
     *
     * <p>关键约束：
     * <ul>
     *   <li>SKU 必填且全局唯一，重复抛异常（DB 有唯一索引，但提前校验给友好提示）</li>
     *   <li>name 必填</li>
     *   <li>价格字段为 null 时置 0，避免后续计算 NPE</li>
     * </ul>
     */
    @Transactional(rollbackFor = Exception.class)
    public Item createItem(Item item) {
        if (item == null || item.getSku() == null || item.getSku().isBlank()) {
            throw new IllegalArgumentException("物料 SKU 不能为空");
        }
        if (item.getName() == null || item.getName().isBlank()) {
            throw new IllegalArgumentException("物料名称不能为空");
        }
        Long exists = itemMapper.selectCount(
                new LambdaQueryWrapper<Item>().eq(Item::getSku, item.getSku()));
        if (exists != null && exists > 0) {
            throw new IllegalStateException("物料 SKU 已存在: " + item.getSku());
        }

        if (item.getUnit() == null || item.getUnit().isBlank()) {
            item.setUnit("个");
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
    // 二、修改
    // ============================================================

    /**
     * 修改物料。
     *
     * <p>关键约束：
     * <ul>
     *   <li>物料必须存在</li>
     *   <li>若修改了 SKU，需重新校验唯一性（排除自身）</li>
     *   <li>id 不允许被覆盖，以路径参数为准</li>
     * </ul>
     */
    @Transactional(rollbackFor = Exception.class)
    public Item updateItem(Long id, Item item) {
        if (id == null) {
            throw new IllegalArgumentException("物料ID不能为空");
        }
        Item existing = itemMapper.selectById(id);
        if (existing == null) {
            throw new IllegalArgumentException("物料不存在: " + id);
        }
        if (item == null) {
            throw new IllegalArgumentException("请求体不能为空");
        }

        // SKU 若变更，校验唯一性
        if (item.getSku() != null && !item.getSku().isBlank()
                && !item.getSku().equals(existing.getSku())) {
            Long dup = itemMapper.selectCount(
                    new LambdaQueryWrapper<Item>()
                            .eq(Item::getSku, item.getSku())
                            .ne(Item::getId, id));
            if (dup != null && dup > 0) {
                throw new IllegalStateException("物料 SKU 已存在: " + item.getSku());
            }
        }

        item.setId(id); // 强制以路径 id 为准，防止请求体篡改主键
        itemMapper.updateById(item);
        return itemMapper.selectById(id);
    }

    // ============================================================
    // 三、删除（带引用检查）
    // ============================================================

    /**
     * 删除物料。
     *
     * <p>关键约束：物料被库存、采购明细或销售明细引用时禁止删除，
     * 否则会破坏外键或留下孤儿数据。应先清理引用或改为停用。
     *
     * <p>注：schema 中 items 未设 is_active 字段；若需要"停用"能力，
     * 应先在 items 表加 active TINYINT，再提供 disable 接口，而不是直接删。
     */
    @Transactional(rollbackFor = Exception.class)
    public void deleteItem(Long id) {
        if (id == null) {
            throw new IllegalArgumentException("物料ID不能为空");
        }
        Item existing = itemMapper.selectById(id);
        if (existing == null) {
            throw new IllegalArgumentException("物料不存在: " + id);
        }

        Long invRef = inventoryMapper.selectCount(
                new LambdaQueryWrapper<Inventory>().eq(Inventory::getItemId, id));
        if (invRef != null && invRef > 0) {
            throw new IllegalStateException(
                    "物料存在库存记录，不可删除，请先清零或停用: " + existing.getSku());
        }

        Long poRef = purchaseItemMapper.selectCount(
                new LambdaQueryWrapper<PurchaseItem>().eq(PurchaseItem::getItemId, id));
        if (poRef != null && poRef > 0) {
            throw new IllegalStateException(
                    "物料被采购明细引用，不可删除: " + existing.getSku());
        }

        Long soRef = salesItemMapper.selectCount(
                new LambdaQueryWrapper<SalesItem>().eq(SalesItem::getItemId, id));
        if (soRef != null && soRef > 0) {
            throw new IllegalStateException(
                    "物料被销售明细引用，不可删除: " + existing.getSku());
        }

        itemMapper.deleteById(id);
    }

    // ============================================================
    // 四、查询
    // ============================================================

    /** 按ID查询，不存在抛异常。 */
    public Item getById(Long id) {
        Item item = itemMapper.selectById(id);
        if (item == null) {
            throw new IllegalArgumentException("物料不存在: " + id);
        }
        return item;
    }

    /** 分页查询，支持按名称/SKU/分类模糊过滤。 */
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