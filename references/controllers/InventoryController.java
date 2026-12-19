package com.example.erp.controller;

import com.baomidou.mybatisplus.extension.plugins.pagination.Page;
import com.example.erp.entity.Inventory;
import com.example.erp.service.InventoryService;
import lombok.RequiredArgsConstructor;
import org.springframework.web.bind.annotation.*;

import java.math.BigDecimal;
import java.util.List;
import java.util.Map;

@RestController
@RequestMapping("/api/inventory")
@RequiredArgsConstructor
public class InventoryController {

    private final InventoryService inventoryService;

    /** Paginated inventory query */
    @GetMapping
    public Page<Inventory> page(@RequestParam(defaultValue = "1") long page,
                                @RequestParam(defaultValue = "20") long size,
                                @RequestParam(required = false) String keyword) {
        return inventoryService.pageInventory(page, size, keyword);
    }

    /** Inventory adjustment (manual surplus / shortage) */
    @PostMapping("/adjust")
    public Inventory adjust(@RequestParam Long itemId,
                            @RequestParam(required = false) String warehouse,
                            @RequestParam BigDecimal targetQty,
                            @RequestParam(required = false) String reason) {
        return inventoryService.adjustInventory(itemId, warehouse, targetQty, reason);
    }

    /** Low-stock alert list */
    @GetMapping("/low-stock")
    public List<Inventory> lowStock() {
        return inventoryService.listLowStock();
    }

    /** Inventory quantity for a single item */
    @GetMapping("/quantity")
    public Map<String, Object> quantity(@RequestParam Long itemId,
                                        @RequestParam(required = false) String warehouse) {
        BigDecimal q = inventoryService.getQuantity(itemId, warehouse);
        return Map.of("itemId", itemId, "quantity", q);
    }
}
