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
 * Global exception handler.
 *
 * <p>Converts service-layer business exceptions and Spring MVC parameter
 * binding exceptions into 4xx/5xx JSON responses, so default 500 stack traces
 * are never exposed to the frontend.
 *
 * <p>Status code conventions:
 * <ul>
 *   <li>400 Bad Request  - missing/invalid params, bad id</li>
 *   <li>409 Conflict     - business state conflict (insufficient stock, duplicate SKU, invalid order status)</li>
 *   <li>500 Internal     - fallback; never expose stack trace details</li>
 * </ul>
 *
 * <p>Note: this class only converts exceptions to HTTP responses; it never
 * swallows them. The 500 branch must log at error level with stack trace.
 */
@RestControllerAdvice
public class GlobalExceptionHandler {

    private static final Logger log = LoggerFactory.getLogger(GlobalExceptionHandler.class);

    // ============================================================
    // Business exceptions (thrown by the service layer)
    // ============================================================

    /** Invalid argument / id -> 400. */
    @ExceptionHandler(IllegalArgumentException.class)
    @ResponseStatus(HttpStatus.BAD_REQUEST)
    public Map<String, Object> handleBadRequest(IllegalArgumentException e) {
        log.warn("Invalid argument: {}", e.getMessage());
        return body("Invalid argument: " + e.getMessage());
    }

    /** Business state conflict -> 409. Insufficient stock, duplicate SKU, invalid order status. */
    @ExceptionHandler(IllegalStateException.class)
    @ResponseStatus(HttpStatus.CONFLICT)
    public Map<String, Object> handleConflict(IllegalStateException e) {
        log.warn("Business conflict: {}", e.getMessage());
        return body(e.getMessage());
    }

    // ============================================================
    // Spring MVC parameter binding exceptions
    // ============================================================

    /** Missing required request parameter -> 400. */
    @ExceptionHandler(MissingServletRequestParameterException.class)
    @ResponseStatus(HttpStatus.BAD_REQUEST)
    public Map<String, Object> handleMissingParam(MissingServletRequestParameterException e) {
        log.warn("Missing request parameter: {}", e.getParameterName());
        return body("Missing required parameter: " + e.getParameterName());
    }

    /** Parameter type mismatch (e.g. non-numeric id) -> 400. */
    @ExceptionHandler(MethodArgumentTypeMismatchException.class)
    @ResponseStatus(HttpStatus.BAD_REQUEST)
    public Map<String, Object> handleTypeMismatch(MethodArgumentTypeMismatchException e) {
        log.warn("Parameter type mismatch: {} = {}", e.getName(), e.getValue());
        return body("Invalid parameter type: " + e.getName());
    }

    /** Request body is not valid JSON -> 400. */
    @ExceptionHandler(HttpMessageNotReadableException.class)
    @ResponseStatus(HttpStatus.BAD_REQUEST)
    public Map<String, Object> handleNotReadable(HttpMessageNotReadableException e) {
        log.warn("Request body parse failed: {}", e.getMessage());
        return body("Malformed request body; please check JSON");
    }

    /** @Valid validation failed -> 400; collect all field errors. */
    @ExceptionHandler(MethodArgumentNotValidException.class)
    @ResponseStatus(HttpStatus.BAD_REQUEST)
    public Map<String, Object> handleValidation(MethodArgumentNotValidException e) {
        String detail = e.getBindingResult().getFieldErrors().stream()
                .map(fe -> fe.getField() + ": " + fe.getDefaultMessage())
                .collect(Collectors.joining("; "));
        log.warn("Validation failed: {}", detail);
        return body("Validation failed: " + detail);
    }

    // ============================================================
    // Fallback
    // ============================================================

    /** Unknown exception -> 500. Log error with stack trace, but do not return it to frontend. */
    @ExceptionHandler(Exception.class)
    @ResponseStatus(HttpStatus.INTERNAL_SERVER_ERROR)
    public Map<String, Object> handleOther(Exception e) {
        log.error("Internal server error", e);
        return body("Internal server error; please contact the administrator");
    }

    // ============================================================
    // Unified error body
    // ============================================================

    /** Unified error response shape: { ok: false, message: "..." }. */
    private Map<String, Object> body(String message) {
        Map<String, Object> m = new LinkedHashMap<>();
        m.put("ok", false);
        m.put("message", message);
        return m;
    }
}
