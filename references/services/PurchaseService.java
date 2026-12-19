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
 * Purchase service.
 *
 * <p>Reference implementation: purchase receiving into inventory. Other modules
 * (sales shipping, inventory adjustment) should keep the same layered style
 * and transaction boundaries.
 */
@Service
@RequiredArgsConstructor
public class PurchaseService {

    private static final String DEFAULT_WAREHOUSE = "DEFAULT";

    private final PurchaseOrderMapper purchaseOrderMapper;
    private final PurchaseItemMapper purchaseItemMapper;
    private final InventoryMapper inventoryMapper;
    private final StockMoveMapper stockMoveMapper;
    private final ItemMapper itemMapper;

    // ============================================================
    // Purchase order create / query (used by the frontend UI)
    // ============================================================

    /** Create a purchase order: validate lines/items, compute total, status fixed to draft, no stock change. */
    @Transactional(rollbackFor = Exception.class)
    public PurchaseOrder createPurchase(PurchaseOrderRequest request) {
        if (request == null) {
            throw new IllegalArgumentException("Request body must not be empty");
        }
        if (request.getSupplier() == null || request.getSupplier().isBlank()) {
            throw new IllegalArgumentException("Supplier must not be empty");
        }
        if (request.getItems() == null || request.getItems().isEmpty()) {
            throw new IllegalArgumentException("Purchase order lines must not be empty");
        }

        String poNo = request.getPoNo() == null || request.getPoNo().isBlank()
                ? generateNo("PO")
                : request.getPoNo().trim();
        Long dup = purchaseOrderMapper.selectCount(
                new LambdaQueryWrapper<PurchaseOrder>().eq(PurchaseOrder::getPoNo, poNo));
        if (dup != null && dup > 0) {
            throw new IllegalStateException("Purchase order no already exists: " + poNo);
        }

        BigDecimal total = BigDecimal.ZERO;
        List<PurchaseItem> lines = new ArrayList<>();
        for (PurchaseOrderRequest.Line line : request.getItems()) {
            validateLine(line);
            Item item = itemMapper.selectById(line.getItemId());
            if (item == null) {
                throw new IllegalArgumentException("Item not found: " + line.getItemId());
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

    /** List purchase orders with optional status filter and keyword search on no/supplier. */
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

    /** Get a purchase order by id; throw if not found. */
    public PurchaseOrder getPurchase(Long poId) {
        PurchaseOrder po = purchaseOrderMapper.selectById(poId);
        if (po == null) {
            throw new IllegalArgumentException("Purchase order not found: " + poId);
        }
        return po;
    }

    /** List lines of a purchase order. */
    public List<PurchaseItem> listPurchaseItems(Long poId) {
        return purchaseItemMapper.selectList(
                new LambdaQueryWrapper<PurchaseItem>()
                        .eq(PurchaseItem::getPoId, poId)
                        .orderByAsc(PurchaseItem::getId));
    }

    private void validateLine(PurchaseOrderRequest.Line line) {
        if (line == null || line.getItemId() == null) {
            throw new IllegalArgumentException("Purchase line item id must not be null");
        }
        if (line.getQuantity() == null || line.getQuantity().compareTo(BigDecimal.ZERO) <= 0) {
            throw new IllegalArgumentException("Purchase quantity must be greater than 0");
        }
        if (line.getPrice() == null || line.getPrice().compareTo(BigDecimal.ZERO) < 0) {
            throw new IllegalArgumentException("Purchase unit price cannot be negative");
        }
    }

    private String generateNo(String prefix) {
        String timestamp = LocalDateTime.now().format(DateTimeFormatter.ofPattern("yyyyMMddHHmmssSSS"));
        int suffix = ThreadLocalRandom.current().nextInt(100, 1000);
        return prefix + timestamp + suffix;
    }

    /**
     * Receive a purchase order: add line quantities to inventory, write stock
     * moves, then mark the order as received.
     *
     * <p>Key constraints:
     * <ul>
     *   <li>Only draft/confirmed orders can be received; received/cancelled throw</li>
     *   <li>Create inventory row if absent, otherwise accumulate (item + DEFAULT warehouse)</li>
     *   <li>Every inventory change must write a stock_moves row</li>
     *   <li>The whole method runs in one transaction; any failure rolls back all</li>
     * </ul>
     */
    @Transactional(rollbackFor = Exception.class)
    public void receivePurchase(Long poId) {
        PurchaseOrder po = purchaseOrderMapper.selectById(poId);
        if (po == null) {
            throw new IllegalArgumentException("Purchase order not found: " + poId);
        }
        if ("received".equals(po.getStatus())) {
            throw new IllegalStateException("Purchase order already received: " + po.getPoNo());
        }
        if ("cancelled".equals(po.getStatus())) {
            throw new IllegalStateException("Purchase order is cancelled and cannot be received: " + po.getPoNo());
        }

        List<PurchaseItem> lines = purchaseItemMapper.selectList(
                new LambdaQueryWrapper<PurchaseItem>()
                        .eq(PurchaseItem::getPoId, poId));

        if (lines.isEmpty()) {
            throw new IllegalStateException("Purchase order has no lines and cannot be received: " + po.getPoNo());
        }

        for (PurchaseItem line : lines) {
            upsertInventory(line.getItemId(), line.getQuantity());
            writeStockMove(line.getItemId(), "in", line.getQuantity(), "purchase", poId);
        }

        po.setStatus("received");
        purchaseOrderMapper.updateById(po);
    }

    /** Locate inventory by item + DEFAULT warehouse; accumulate if present, insert if absent. */
    private void upsertInventory(Long itemId, BigDecimal qty) {
        Inventory inv = inventoryMapper.selectOne(
                new LambdaQueryWrapper<Inventory>()
                        .eq(Inventory::getItemId, itemId)
                        .eq(Inventory::getWarehouse, DEFAULT_WAREHOUSE));

        if (inv == null) {
            inv = new Inventory();
            inv.setItemId(itemId);
            inv.setWarehouse(DEFAULT_WAREHOUSE);
            inv.setQuantity(qty);
            inv.setSafetyStock(BigDecimal.ZERO);
            inventoryMapper.insert(inv);
        } else {
            inv.setQuantity(inv.getQuantity().add(qty));
            inventoryMapper.updateById(inv);
        }
    }

    /** Write one stock move for audit and reconciliation. */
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
