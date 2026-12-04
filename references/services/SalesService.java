package com.example.erp.service;

import com.baomidou.mybatisplus.core.conditions.query.LambdaQueryWrapper;
import com.example.erp.entity.Inventory;
import com.example.erp.entity.SalesItem;
import com.example.erp.entity.SalesOrder;
import com.example.erp.entity.StockMove;
import com.example.erp.mapper.InventoryMapper;
import com.example.erp.mapper.SalesItemMapper;
import com.example.erp.mapper.SalesOrderMapper;
import com.example.erp.mapper.StockMoveMapper;
import lombok.RequiredArgsConstructor;
import org.springframework.stereotype.Service;
import org.springframework.transaction.annotation.Transactional;

import java.math.BigDecimal;
import java.util.List;

/**
 * 销售业务服务。
 *
 * <p>参考实现：销售出库。与 PurchaseService 对称——采购收货加库存，销售出库减库存，
 * 且出库前必须校验库存充足，禁止负库存。
 */
@Service
@RequiredArgsConstructor
public class SalesService {

    private final SalesOrderMapper salesOrderMapper;
    private final SalesItemMapper salesItemMapper;
    private final InventoryMapper inventoryMapper;
    private final StockMoveMapper stockMoveMapper;

    /**
     * 销售出库：扣减库存、写 out 流水，最后把单据置为 shipped。
     *
     * <p>关键约束（与采购收货对称）：
     * <ul>
     *   <li>只有 draft/confirmed 状态可出库，已出库或已取消抛异常</li>
     *   <li>出库前逐行校验库存：inventory.quantity < 出库数量则抛异常，禁止负库存</li>
     *   <li>库存按 物料 + 默认仓 定位，扣减后写 stock_moves 流水（moveType=out）</li>
     *   <li>整个方法在一个事务内，任一行库存不足则全部回滚</li>
     * </ul>
     */
    @Transactional(rollbackFor = Exception.class)
    public void shipSales(Long soId) {
        SalesOrder so = salesOrderMapper.selectById(soId);
        if (so == null) {
            throw new IllegalArgumentException("销售单不存在: " + soId);
        }
        if ("shipped".equals(so.getStatus())) {
            throw new IllegalStateException("销售单已出库，不可重复操作: " + so.getSoNo());
        }
        if ("cancelled".equals(so.getStatus())) {
            throw new IllegalStateException("销售单已取消，不可出库: " + so.getSoNo());
        }

        List<SalesItem> lines = salesItemMapper.selectList(
                new LambdaQueryWrapper<SalesItem>()
                        .eq(SalesItem::getSoId, soId));

        if (lines.isEmpty()) {
            throw new IllegalStateException("销售单无明细，无法出库: " + so.getSoNo());
        }

        // 第一轮：全部校验，任何一行不足立即失败，不产生任何库存变动
        for (SalesItem line : lines) {
            Inventory inv = findInventory(line.getItemId());
            BigDecimal available = inv == null ? BigDecimal.ZERO : inv.getQuantity();
            if (available.compareTo(line.getQuantity()) < 0) {
                throw new IllegalStateException(
                        "库存不足，物料ID=" + line.getItemId()
                                + "，可用=" + available
                                + "，需求=" + line.getQuantity());
            }
        }

        // 第二轮：全部扣减并写流水
        for (SalesItem line : lines) {
            Inventory inv = findInventory(line.getItemId());
            inv.setQuantity(inv.getQuantity().subtract(line.getQuantity()));
            inventoryMapper.updateById(inv);
            writeStockMove(line.getItemId(), "out", line.getQuantity(), "sales", soId);
        }

        so.setStatus("shipped");
        salesOrderMapper.updateById(so);
    }

    /** 按 物料 + 默认仓 定位库存记录，不存在返回 null。 */
    private Inventory findInventory(Long itemId) {
        return inventoryMapper.selectOne(
                new LambdaQueryWrapper<Inventory>()
                        .eq(Inventory::getItemId, itemId)
                        .eq(Inventory::getWarehouse, "默认仓"));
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