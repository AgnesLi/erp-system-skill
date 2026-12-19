package com.example.erp.controller;

import com.example.erp.dto.SalesOrderRequest;
import com.example.erp.entity.SalesOrder;
import com.example.erp.service.SalesService;
import lombok.RequiredArgsConstructor;
import org.springframework.web.bind.annotation.*;

import java.util.List;
import java.util.Map;

@RestController
@RequestMapping("/api/sales")
@RequiredArgsConstructor
public class SalesController {

    private final SalesService salesService;

    /** Sales order list (filter by status / keyword) */
    @GetMapping
    public List<SalesOrder> list(@RequestParam(required = false) String status,
                                 @RequestParam(required = false) String keyword) {
        return salesService.listSales(status, keyword);
    }

    /** Sales order detail + lines */
    @GetMapping("/{id}")
    public Map<String, Object> detail(@PathVariable Long id) {
        SalesOrder order = salesService.getSales(id);
        return Map.of("order", order, "items", salesService.listSalesItems(id));
    }

    /** Create sales order (no stock change) */
    @PostMapping
    public SalesOrder create(@RequestBody SalesOrderRequest request) {
        return salesService.createSales(request);
    }

    /** Ship sales order from inventory */
    @PostMapping("/{id}/ship")
    public Map<String, Object> ship(@PathVariable Long id) {
        salesService.shipSales(id);
        return Map.of("ok", true);
    }
}
