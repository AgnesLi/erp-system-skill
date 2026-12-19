package com.example.erp.controller;

import com.example.erp.dto.PurchaseOrderRequest;
import com.example.erp.entity.PurchaseOrder;
import com.example.erp.service.PurchaseService;
import lombok.RequiredArgsConstructor;
import org.springframework.web.bind.annotation.*;

import java.util.List;
import java.util.Map;

@RestController
@RequestMapping("/api/purchases")
@RequiredArgsConstructor
public class PurchaseController {

    private final PurchaseService purchaseService;

    /** Purchase order list (filter by status / keyword) */
    @GetMapping
    public List<PurchaseOrder> list(@RequestParam(required = false) String status,
                                    @RequestParam(required = false) String keyword) {
        return purchaseService.listPurchases(status, keyword);
    }

    /** Purchase order detail + lines */
    @GetMapping("/{id}")
    public Map<String, Object> detail(@PathVariable Long id) {
        PurchaseOrder order = purchaseService.getPurchase(id);
        return Map.of("order", order, "items", purchaseService.listPurchaseItems(id));
    }

    /** Create purchase order (no stock change) */
    @PostMapping
    public PurchaseOrder create(@RequestBody PurchaseOrderRequest request) {
        return purchaseService.createPurchase(request);
    }

    /** Receive purchase order into inventory */
    @PostMapping("/{id}/receive")
    public Map<String, Object> receive(@PathVariable Long id) {
        purchaseService.receivePurchase(id);
        return Map.of("ok", true);
    }
}
