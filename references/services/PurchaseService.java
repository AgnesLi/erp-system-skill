package com.example.erp.service;

import com.baomidou.mybatisplus.core.conditions.query.LambdaQueryWrapper;
import com.example.erp.entity.Inventory;
import com.example.erp.entity.PurchaseItem;
import com.example.erp.entity.PurchaseOrder;
import com.example.erp.entity.StockMove;
import com.example.erp.mapper.InventoryMapper;
import com.example.erp.mapper.PurchaseItemMapper;
import com.example.erp.mapper.PurchaseOrderMapper;
import com.example.erp.mapper.StockMoveMapper;
import lombok.RequiredArgsConstructor;
import org.springframework.stereotype.Service;
import org.springframework.transaction.annotation.Transactional;

import java.math.BigDecimal;
import java.util.List;

/**
 * 采购业务服务。
 *
 * <p>参考实现：采购收货入库。Agent 生成其他模块（销售出库、库存调整）时，
 * 应保持与此类相同的分层风格和事务边界。
 */
@Service
@RequiredArgsConstructor
public class PurchaseService {

    private final PurchaseOrderMapper purchaseOrderMapper;
    private final PurchaseItemMapper purchaseItemMapper;
    private final InventoryMapper inventoryMapper;
    private final StockMoveMapper stockMoveMapper;

    /**
     * 采购收货：把采购明细数量累加进库存，写流水，最后把单据置为 received。
     *
     * <p>关键约束：
     * <ul>
     *   <li>只有 draft/confirmed 状态可收货，已收货或已取消抛异常</li>
     *   <li>库存不存在则新建，存在则累加（按 物料 + 默认仓 定位）</li>
     *   <li>每次库存变动必须写一条 stock_moves 流水</li>
     *   <li>整个方法在一个事务内，任一步失败全部回滚</li>
     * </ul>
     */
    @Transactional(rollbackFor = Exception.class)
    public void receivePurchase(Long poId) {
        PurchaseOrder po = purchaseOrderMapper.selectById(poId);
        if (po == null) {
            throw new IllegalArgumentException("采购单不存在: " + poId);
        }
        if ("received".equals(po.getStatus())) {
            throw new IllegalStateException("采购单已收货，不可重复操作: " + po.getPoNo());
        }
        if ("cancelled".equals(po.getStatus())) {
            throw new IllegalStateException("采购单已取消，不可收货: " + po.getPoNo());
        }

        List<PurchaseItem> lines = purchaseItemMapper.selectList(
                new LambdaQueryWrapper<PurchaseItem>()
                        .eq(PurchaseItem::getPoId, poId));

        if (lines.isEmpty()) {
            throw new IllegalStateException("采购单无明细，无法收货: " + po.getPoNo());
        }

        for (PurchaseItem line : lines) {
            upsertInventory(line.getItemId(), line.getQuantity());
            writeStockMove(line.getItemId(), "in", line.getQuantity(), "purchase", poId);
        }

        po.setStatus("received");
        purchaseOrderMapper.updateById(po);
    }

    /** 按 物料 + 默认仓 定位库存，存在则累加，不存在则插入。 */
    private void upsertInventory(Long itemId, BigDecimal qty) {
        Inventory inv = inventoryMapper.selectOne(
                new LambdaQueryWrapper<Inventory>()
                        .eq(Inventory::getItemId, itemId)
                        .eq(Inventory::getWarehouse, "默认仓"));

        if (inv == null) {
            inv = new Inventory();
            inv.setItemId(itemId);
            inv.setWarehouse("默认仓");
            inv.setQuantity(qty);
            inv.setSafetyStock(BigDecimal.ZERO);
            inventoryMapper.insert(inv);
        } else {
            inv.setQuantity(inv.getQuantity().add(qty));
            inventoryMapper.updateById(inv);
        }
    }

    /** 写一条库存流水，供审计与对账使用。 */
    private void writeStockMove(Long itemId, String moveType, BigDecimal qty,
                                String refType, Long refId) {
        StockMove move = new StockMove();
        move.setItemId(itemId);
        move.setMoveType(moveType);
        move.setQuantity(qty);
        move.setRefType(refType);
        move.setRefId(refId);
        stockMoveMapper.insert(move);
    }
}