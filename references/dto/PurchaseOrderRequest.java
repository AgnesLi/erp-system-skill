package com.example.erp.dto;

import lombok.Data;

import java.math.BigDecimal;
import java.util.List;

/**
 * 新建采购单请求体。
 * 前端采购管理页面 POST /api/purchases 使用。
 */
@Data
public class PurchaseOrderRequest {

    /** 采购单号，可空；为空时由服务端自动生成 */
    private String poNo;

    /** 供应商，必填 */
    private String supplier;

    /** 采购明细行，至少一行 */
    private List<Line> items;

    @Data
    public static class Line {
        private Long itemId;
        private BigDecimal quantity;
        private BigDecimal price;
    }
}
