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

    /** 采购单列表（支持状态 / 关键字过滤） */
    @GetMapping
    public List<PurchaseOrder> list(@RequestParam(required = false) String status,
                                    @RequestParam(required = false) String keyword) {
        return purchaseService.listPurchases(status, keyword);
    }

    /** 采购单详情 + 明细 */
    @GetMapping("/{id}")
    public Map<String, Object> detail(@PathVariable Long id) {
        PurchaseOrder order = purchaseService.getPurchase(id);
        return Map.of("order", order, "items", purchaseService.listPurchaseItems(id));
    }

    /** 新建采购单（下单不动库存） */
    @PostMapping
    public PurchaseOrder create(@RequestBody PurchaseOrderRequest request) {
        return purchaseService.createPurchase(request);
    }

    /** 收货入库 */
    @PostMapping("/{id}/receive")
    public Map<String, Object> receive(@PathVariable Long id) {
        purchaseService.receivePurchase(id);
        return Map.of("ok", true);
    }
}
