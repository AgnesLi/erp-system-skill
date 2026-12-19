package com.example.erp.dto;

import lombok.Data;

import java.math.BigDecimal;
import java.util.List;

/**
 * 新建销售单请求体。
 * 前端销售管理页面 POST /api/sales 使用。
 */
@Data
public class SalesOrderRequest {

    /** 销售单号，可空；为空时由服务端自动生成 */
    private String soNo;

    /** 客户，必填 */
    private String customer;

    /** 销售明细行，至少一行 */
    private List<Line> items;

    @Data
    public static class Line {
        private Long itemId;
        private BigDecimal quantity;
        private BigDecimal price;
    }
}
