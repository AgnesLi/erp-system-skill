package com.example.erp.service;

import com.baomidou.mybatisplus.core.conditions.query.LambdaQueryWrapper;
import com.example.erp.dto.PurchaseOrderRequest;
import com.example.erp.entity.Inventory;
import com.example.erp.entity.Item;
import com.example.erp.entity.PurchaseItem;
import com.example.erp.entity.PurchaseOrder;
import com.example.erp.entity.StockMove;
import com.example.erp.mapper.InventoryMapper;
import com.example.erp.mapper.ItemMapper;
import com.example.erp.mapper.PurchaseItemMapper;
import com.example.erp.mapper.PurchaseOrderMapper;
import com.example.erp.mapper.StockMoveMapper;
import lombok.RequiredArgsConstructor;
import org.springframework.stereotype.Service;
import org.springframework.transaction.annotation.Transactional;

import java.math.BigDecimal;
import java.time.LocalDateTime;
import java.time.format.DateTimeFormatter;
import java.util.ArrayList;
import java.util.List;
import java.util.concurrent.ThreadLocalRandom;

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
    private final ItemMapper itemMapper;

    // ============================================================
    // 采购单创建 / 查询（供前端可视化管理页面使用）
    // ============================================================

    /** 新建采购单：校验明细与物料，计算总金额，初始状态固定为 draft，下单不动库存。 */
    @Transactional(rollbackFor = Exception.class)
    public PurchaseOrder createPurchase(PurchaseOrderRequest request) {
        if (request == null) {
            throw new IllegalArgumentException("请求体不能为空");
        }
        if (request.getSupplier() == null || request.getSupplier().isBlank()) {
            throw new IllegalArgumentException("供应商不能为空");
        }
        if (request.getItems() == null || request.getItems().isEmpty()) {
            throw new IllegalArgumentException("采购明细不能为空");
        }

        String poNo = request.getPoNo() == null || request.getPoNo().isBlank()
                ? generateNo("PO")
                : request.getPoNo().trim();
        Long dup = purchaseOrderMapper.selectCount(
                new LambdaQueryWrapper<PurchaseOrder>().eq(PurchaseOrder::getPoNo, poNo));
        if (dup != null && dup > 0) {
            throw new IllegalStateException("采购单号已存在: " + poNo);
        }

        BigDecimal total = BigDecimal.ZERO;
        List<PurchaseItem> lines = new ArrayList<>();
        for (PurchaseOrderRequest.Line line : request.getItems()) {
            validateLine(line);
            Item item = itemMapper.selectById(line.getItemId());
            if (item == null) {
                throw new IllegalArgumentException("物料不存在: " + line.getItemId());
            }
            total = total.add(line.getQuantity().multiply(line.getPrice()));
            PurchaseItem entity = new PurchaseItem();
            entity.setItemId(line.getItemId());
            entity.setQuantity(line.getQuantity());
            entity.setPrice(line.getPrice());
            lines.add(entity);
        }

        PurchaseOrder po = new PurchaseOrder();
        po.setPoNo(poNo);
        po.setSupplier(request.getSupplier().trim());
        po.setStatus("draft");
        po.setTotalAmount(total);
        purchaseOrderMapper.insert(po);

        for (PurchaseItem line : lines) {
            line.setPoId(po.getId());
            purchaseItemMapper.insert(line);
        }
        return purchaseOrderMapper.selectById(po.getId());
    }

    /** 查询采购单列表，支持按状态过滤、按单号/供应商模糊搜索。 */
    public List<PurchaseOrder> listPurchases(String status, String keyword) {
        LambdaQueryWrapper<PurchaseOrder> wrapper = new LambdaQueryWrapper<>();
        if (status != null && !status.isBlank()) {
            wrapper.eq(PurchaseOrder::getStatus, status);
        }
        if (keyword != null && !keyword.isBlank()) {
            wrapper.and(w -> w.like(PurchaseOrder::getPoNo, keyword)
                    .or()
                    .like(PurchaseOrder::getSupplier, keyword));
        }
        wrapper.orderByDesc(PurchaseOrder::getId);
        return purchaseOrderMapper.selectList(wrapper);
    }

    /** 查询采购单详情，不存在抛异常。 */
    public PurchaseOrder getPurchase(Long poId) {
        PurchaseOrder po = purchaseOrderMapper.selectById(poId);
        if (po == null) {
            throw new IllegalArgumentException("采购单不存在: " + poId);
        }
        return po;
    }

    /** 查询采购单明细行。 */
    public List<PurchaseItem> listPurchaseItems(Long poId) {
        return purchaseItemMapper.selectList(
                new LambdaQueryWrapper<PurchaseItem>()
                        .eq(PurchaseItem::getPoId, poId)
                        .orderByAsc(PurchaseItem::getId));
    }

    private void validateLine(PurchaseOrderRequest.Line line) {
        if (line == null || line.getItemId() == null) {
            throw new IllegalArgumentException("采购明细物料ID不能为空");
        }
        if (line.getQuantity() == null || line.getQuantity().compareTo(BigDecimal.ZERO) <= 0) {
            throw new IllegalArgumentException("采购数量必须大于 0");
        }
        if (line.getPrice() == null || line.getPrice().compareTo(BigDecimal.ZERO) < 0) {
            throw new IllegalArgumentException("采购单价不能为负数");
        }
    }

    private String generateNo(String prefix) {
        String timestamp = LocalDateTime.now().format(DateTimeFormatter.ofPattern("yyyyMMddHHmmssSSS"));
        int suffix = ThreadLocalRandom.current().nextInt(100, 1000);
        return prefix + timestamp + suffix;
    }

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