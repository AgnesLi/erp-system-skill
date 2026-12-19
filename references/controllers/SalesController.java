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

    /** 销售单列表（支持状态 / 关键字过滤） */
    @GetMapping
    public List<SalesOrder> list(@RequestParam(required = false) String status,
                                 @RequestParam(required = false) String keyword) {
        return salesService.listSales(status, keyword);
    }

    /** 销售单详情 + 明细 */
    @GetMapping("/{id}")
    public Map<String, Object> detail(@PathVariable Long id) {
        SalesOrder order = salesService.getSales(id);
        return Map.of("order", order, "items", salesService.listSalesItems(id));
    }

    /** 新建销售单（下单不动库存） */
    @PostMapping
    public SalesOrder create(@RequestBody SalesOrderRequest request) {
        return salesService.createSales(request);
    }

    /** 销售出库 */
    @PostMapping("/{id}/ship")
    public Map<String, Object> ship(@PathVariable Long id) {
        salesService.shipSales(id);
        return Map.of("ok", true);
    }
}
