package com.example.erp.service;

import com.baomidou.mybatisplus.core.conditions.query.LambdaQueryWrapper;
import com.example.erp.dto.SalesOrderRequest;
import com.example.erp.entity.Inventory;
import com.example.erp.entity.Item;
import com.example.erp.entity.SalesItem;
import com.example.erp.entity.SalesOrder;
import com.example.erp.entity.StockMove;
import com.example.erp.mapper.InventoryMapper;
import com.example.erp.mapper.ItemMapper;
import com.example.erp.mapper.SalesItemMapper;
import com.example.erp.mapper.SalesOrderMapper;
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
 * Sales service.
 *
 * <p>Reference implementation: sales shipping. Symmetric to PurchaseService:
 * purchase receiving adds stock, sales shipping subtracts stock, and stock
 * sufficiency must be checked before shipping; negative stock is forbidden.
 */
@Service
@RequiredArgsConstructor
public class SalesService {

    private static final String DEFAULT_WAREHOUSE = "DEFAULT";

    private final SalesOrderMapper salesOrderMapper;
    private final SalesItemMapper salesItemMapper;
    private final InventoryMapper inventoryMapper;
    private final StockMoveMapper stockMoveMapper;
    private final ItemMapper itemMapper;

    // ============================================================
    // Sales order create / query (used by the frontend UI)
    // ============================================================

    /** Create a sales order: validate lines/items, compute total, status fixed to draft, no stock change. */
    @Transactional(rollbackFor = Exception.class)
    public SalesOrder createSales(SalesOrderRequest request) {
        if (request == null) {
            throw new IllegalArgumentException("Request body must not be empty");
        }
        if (request.getCustomer() == null || request.getCustomer().isBlank()) {
            throw new IllegalArgumentException("Customer must not be empty");
        }
        if (request.getItems() == null || request.getItems().isEmpty()) {
            throw new IllegalArgumentException("Sales order lines must not be empty");
        }

        String soNo = request.getSoNo() == null || request.getSoNo().isBlank()
                ? generateNo("SO")
                : request.getSoNo().trim();
        Long dup = salesOrderMapper.selectCount(
                new LambdaQueryWrapper<SalesOrder>().eq(SalesOrder::getSoNo, soNo));
        if (dup != null && dup > 0) {
            throw new IllegalStateException("Sales order no already exists: " + soNo);
        }

        BigDecimal total = BigDecimal.ZERO;
        List<SalesItem> lines = new ArrayList<>();
        for (SalesOrderRequest.Line line : request.getItems()) {
            validateLine(line);
            Item item = itemMapper.selectById(line.getItemId());
            if (item == null) {
                throw new IllegalArgumentException("Item not found: " + line.getItemId());
            }
            total = total.add(line.getQuantity().multiply(line.getPrice()));
            SalesItem entity = new SalesItem();
            entity.setItemId(line.getItemId());
            entity.setQuantity(line.getQuantity());
            entity.setPrice(line.getPrice());
            lines.add(entity);
        }

        SalesOrder so = new SalesOrder();
        so.setSoNo(soNo);
        so.setCustomer(request.getCustomer().trim());
        so.setStatus("draft");
        so.setTotalAmount(total);
        salesOrderMapper.insert(so);

        for (SalesItem line : lines) {
            line.setSoId(so.getId());
            salesItemMapper.insert(line);
        }
        return salesOrderMapper.selectById(so.getId());
    }

    /** List sales orders with optional status filter and keyword search on no/customer. */
    public List<SalesOrder> listSales(String status, String keyword) {
        LambdaQueryWrapper<SalesOrder> wrapper = new LambdaQueryWrapper<>();
        if (status != null && !status.isBlank()) {
            wrapper.eq(SalesOrder::getStatus, status);
        }
        if (keyword != null && !keyword.isBlank()) {
            wrapper.and(w -> w.like(SalesOrder::getSoNo, keyword)
                    .or()
                    .like(SalesOrder::getCustomer, keyword));
        }
        wrapper.orderByDesc(SalesOrder::getId);
        return salesOrderMapper.selectList(wrapper);
    }

    /** Get a sales order by id; throw if not found. */
    public SalesOrder getSales(Long soId) {
        SalesOrder so = salesOrderMapper.selectById(soId);
        if (so == null) {
            throw new IllegalArgumentException("Sales order not found: " + soId);
        }
        return so;
    }

    /** List lines of a sales order. */
    public List<SalesItem> listSalesItems(Long soId) {
        return salesItemMapper.selectList(
                new LambdaQueryWrapper<SalesItem>()
                        .eq(SalesItem::getSoId, soId)
                        .orderByAsc(SalesItem::getId));
    }

    private void validateLine(SalesOrderRequest.Line line) {
        if (line == null || line.getItemId() == null) {
            throw new IllegalArgumentException("Sales line item id must not be null");
        }
        if (line.getQuantity() == null || line.getQuantity().compareTo(BigDecimal.ZERO) <= 0) {
            throw new IllegalArgumentException("Sales quantity must be greater than 0");
        }
        if (line.getPrice() == null || line.getPrice().compareTo(BigDecimal.ZERO) < 0) {
            throw new IllegalArgumentException("Sales unit price cannot be negative");
        }
    }

    private String generateNo(String prefix) {
        String timestamp = LocalDateTime.now().format(DateTimeFormatter.ofPattern("yyyyMMddHHmmssSSS"));
        int suffix = ThreadLocalRandom.current().nextInt(100, 1000);
        return prefix + timestamp + suffix;
    }

    /**
     * Ship a sales order: subtract inventory, write out stock moves, then mark
     * the order as shipped.
     *
     * <p>Key constraints (symmetric to purchase receiving):
     * <ul>
     *   <li>Only draft/confirmed orders can ship; shipped/cancelled throw</li>
     *   <li>Validate every line first: inventory.quantity < required throws; no negative stock</li>
     *   <li>Inventory located by item + DEFAULT warehouse; write stock_moves with moveType=out</li>
     *   <li>The whole method runs in one transaction; any shortage rolls back all</li>
     * </ul>
     */
    @Transactional(rollbackFor = Exception.class)
    public void shipSales(Long soId) {
        SalesOrder so = salesOrderMapper.selectById(soId);
        if (so == null) {
            throw new IllegalArgumentException("Sales order not found: " + soId);
        }
        if ("shipped".equals(so.getStatus())) {
            throw new IllegalStateException("Sales order already shipped: " + so.getSoNo());
        }
        if ("cancelled".equals(so.getStatus())) {
            throw new IllegalStateException("Sales order is cancelled and cannot ship: " + so.getSoNo());
        }

        List<SalesItem> lines = salesItemMapper.selectList(
                new LambdaQueryWrapper<SalesItem>()
                        .eq(SalesItem::getSoId, soId));

        if (lines.isEmpty()) {
            throw new IllegalStateException("Sales order has no lines and cannot ship: " + so.getSoNo());
        }

        // First pass: validate all lines; any shortage fails before any stock change
        for (SalesItem line : lines) {
            Inventory inv = findInventory(line.getItemId());
            BigDecimal available = inv == null ? BigDecimal.ZERO : inv.getQuantity();
            if (available.compareTo(line.getQuantity()) < 0) {
                throw new IllegalStateException(
                        "Insufficient stock for itemId=" + line.getItemId()
                                + ", available=" + available
                                + ", required=" + line.getQuantity());
            }
        }

        // Second pass: subtract all quantities and write stock moves
        for (SalesItem line : lines) {
            Inventory inv = findInventory(line.getItemId());
            inv.setQuantity(inv.getQuantity().subtract(line.getQuantity()));
            inventoryMapper.updateById(inv);
            writeStockMove(line.getItemId(), "out", line.getQuantity(), "sales", soId);
        }

        so.setStatus("shipped");
        salesOrderMapper.updateById(so);
    }

    /** Locate inventory by item + DEFAULT warehouse; returns null if absent. */
    private Inventory findInventory(Long itemId) {
        return inventoryMapper.selectOne(
                new LambdaQueryWrapper<Inventory>()
                        .eq(Inventory::getItemId, itemId)
                        .eq(Inventory::getWarehouse, DEFAULT_WAREHOUSE));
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
