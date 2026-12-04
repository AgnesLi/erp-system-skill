package com.example.erp.controller;

import org.slf4j.Logger;
import org.slf4j.LoggerFactory;
import org.springframework.http.HttpStatus;
import org.springframework.http.converter.HttpMessageNotReadableException;
import org.springframework.validation.FieldError;
import org.springframework.web.bind.MethodArgumentNotValidException;
import org.springframework.web.bind.MissingServletRequestParameterException;
import org.springframework.web.bind.annotation.ExceptionHandler;
import org.springframework.web.bind.annotation.ResponseStatus;
import org.springframework.web.bind.annotation.RestControllerAdvice;
import org.springframework.web.method.annotation.MethodArgumentTypeMismatchException;

import java.util.LinkedHashMap;
import java.util.Map;
import java.util.stream.Collectors;

/**
 * 全局异常处理器。
 *
 * <p>把 Service 层抛出的业务异常、以及 Spring MVC 参数绑定异常，
 * 统一转成 4xx/5xx + 友好 JSON，避免默认的 500 堆栈直接暴露给前端。
 *
 * <p>状态码约定：
 * <ul>
 *   <li>400 Bad Request  —— 参数缺失、类型错误、ID 不合法</li>
 *   <li>409 Conflict     —— 业务状态冲突（库存不足、SKU 重复、单据状态不允许）</li>
 *   <li>500 Internal     —— 兜底，不暴露堆栈细节</li>
 * </ul>
 *
 * <p>注意：本类只做"异常 → HTTP 响应"的转换，不吞异常。
 * 500 分支必须打印 error 日志，否则线上排错无迹可寻。
 */
@RestControllerAdvice
public class GlobalExceptionHandler {

    private static final Logger log = LoggerFactory.getLogger(GlobalExceptionHandler.class);

    // ============================================================
    // 业务异常（Service 层主动抛出）
    // ============================================================

    /** 参数/ID 不合法 → 400。 */
    @ExceptionHandler(IllegalArgumentException.class)
    @ResponseStatus(HttpStatus.BAD_REQUEST)
    public Map<String, Object> handleBadRequest(IllegalArgumentException e) {
        log.warn("参数不合法: {}", e.getMessage());
        return body("参数不合法: " + e.getMessage());
    }

    /** 业务状态冲突 → 409。库存不足、SKU 重复、单据状态不允许等都走这里。 */
    @ExceptionHandler(IllegalStateException.class)
    @ResponseStatus(HttpStatus.CONFLICT)
    public Map<String, Object> handleConflict(IllegalStateException e) {
        log.warn("业务状态冲突: {}", e.getMessage());
        return body(e.getMessage());
    }

    // ============================================================
    // Spring MVC 参数绑定异常（Agent 生成 Controller 后常见）
    // ============================================================

    /** 缺少必填请求参数 → 400。 */
    @ExceptionHandler(MissingServletRequestParameterException.class)
    @ResponseStatus(HttpStatus.BAD_REQUEST)
    public Map<String, Object> handleMissingParam(MissingServletRequestParameterException e) {
        log.warn("缺少请求参数: {}", e.getParameterName());
        return body("缺少必填参数: " + e.getParameterName());
    }

    /** 参数类型不匹配（如 id 传了字符串）→ 400。 */
    @ExceptionHandler(MethodArgumentTypeMismatchException.class)
    @ResponseStatus(HttpStatus.BAD_REQUEST)
    public Map<String, Object> handleTypeMismatch(MethodArgumentTypeMismatchException e) {
        log.warn("参数类型错误: {} = {}", e.getName(), e.getValue());
        return body("参数类型错误: " + e.getName());
    }

    /** 请求体不是合法 JSON → 400。 */
    @ExceptionHandler(HttpMessageNotReadableException.class)
    @ResponseStatus(HttpStatus.BAD_REQUEST)
    public Map<String, Object> handleNotReadable(HttpMessageNotReadableException e) {
        log.warn("请求体解析失败: {}", e.getMessage());
        return body("请求体格式错误，请检查 JSON");
    }

    /** @Valid 校验失败 → 400，收集所有字段错误。 */
    @ExceptionHandler(MethodArgumentNotValidException.class)
    @ResponseStatus(HttpStatus.BAD_REQUEST)
    public Map<String, Object> handleValidation(MethodArgumentNotValidException e) {
        String detail = e.getBindingResult().getFieldErrors().stream()
                .map(fe -> fe.getField() + ": " + fe.getDefaultMessage())
                .collect(Collectors.joining("; "));
        log.warn("参数校验失败: {}", detail);
        return body("参数校验失败: " + detail);
    }

    // ============================================================
    // 兜底
    // ============================================================

    /** 未知异常 → 500。打印 error 日志，但不把堆栈返回给前端。 */
    @ExceptionHandler(Exception.class)
    @ResponseStatus(HttpStatus.INTERNAL_SERVER_ERROR)
    public Map<String, Object> handleOther(Exception e) {
        log.error("服务器内部错误", e);
        return body("服务器内部错误，请联系管理员");
    }

    // ============================================================
    // 统一响应体
    // ============================================================

    /** 统一错误响应结构：{ ok: false, message: "..." }。 */
    private Map<String, Object> body(String message) {
        Map<String, Object> m = new LinkedHashMap<>();
        m.put("ok", false);
        m.put("message", message);
        return m;
    }
}