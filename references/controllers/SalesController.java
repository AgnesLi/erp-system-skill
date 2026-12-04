package com.example.erp.controller;

import com.example.erp.service.SalesService;
import lombok.RequiredArgsConstructor;
import org.springframework.web.bind.annotation.*;

import java.util.Map;

@RestController
@RequestMapping("/api/sales")
@RequiredArgsConstructor
public class SalesController {

    private final SalesService salesService;

    /** 销售出库 */
    @PostMapping("/{soId}/ship")
    public Map<String, Object> ship(@PathVariable Long soId) {
        salesService.shipSales(soId);
        return Map.of("ok", true);
    }
}