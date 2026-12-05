package com.pscp.exception;

import jakarta.servlet.http.HttpServletRequest;
import org.slf4j.Logger;
import org.slf4j.LoggerFactory;
import org.slf4j.MDC;
import org.springframework.http.HttpStatus;
import org.springframework.http.ResponseEntity;
import org.springframework.http.converter.HttpMessageNotReadableException;
import org.springframework.web.bind.MethodArgumentNotValidException;
import org.springframework.web.bind.MissingServletRequestParameterException;
import org.springframework.web.bind.annotation.ExceptionHandler;
import org.springframework.web.bind.annotation.RestControllerAdvice;
import org.springframework.web.method.annotation.MethodArgumentTypeMismatchException;

import jakarta.validation.ConstraintViolationException;
import java.util.LinkedHashMap;
import java.util.Map;

@RestControllerAdvice
public class GlobalExceptionHandler {

    private static final Logger log = LoggerFactory.getLogger(GlobalExceptionHandler.class);

    private Map<String, Object> errorResponse(String message, HttpStatus status, HttpServletRequest request) {
        Map<String, Object> body = new LinkedHashMap<>();
        body.put("success", false);
        body.put("message", message);
        body.put("status", status.value());

        String requestId = MDC.get("requestId");
        if (requestId != null) {
            body.put("requestId", requestId);
        }
        String correlationId = MDC.get("correlationId");
        if (correlationId != null) {
            body.put("correlationId", correlationId);
        }
        String traceId = MDC.get("traceId");
        if (traceId != null) {
            body.put("traceId", traceId);
        }

        return body;
    }

    @ExceptionHandler(MethodArgumentNotValidException.class)
    public ResponseEntity<?> handleValidation(MethodArgumentNotValidException ex, HttpServletRequest request) {
        var fieldErrors = ex.getBindingResult().getFieldErrors();

        log.warn("Validation failure [requestId={}] on fields: {}",
            MDC.get("requestId"),
            fieldErrors.stream().map(fe -> fe.getField()).toList());

        return ResponseEntity.badRequest()
                .body(errorResponse("Invalid request data.", HttpStatus.BAD_REQUEST, request));
    }

    @ExceptionHandler(ConstraintViolationException.class)
    public ResponseEntity<?> handleConstraintViolation(ConstraintViolationException ex, HttpServletRequest request) {
        log.warn("Constraint violation [requestId={}]: {} violations",
            MDC.get("requestId"), ex.getConstraintViolations().size());

        return ResponseEntity.badRequest()
                .body(errorResponse("Invalid request data.", HttpStatus.BAD_REQUEST, request));
    }

    @ExceptionHandler(HttpMessageNotReadableException.class)
    public ResponseEntity<?> handleMalformed(HttpMessageNotReadableException ex, HttpServletRequest request) {
        log.warn("Malformed request body [requestId={}] {} {} from {}: {}",
            MDC.get("requestId"), request.getMethod(), request.getRequestURI(),
            request.getRemoteAddr(), ex.getMessage());

        return ResponseEntity.badRequest()
                .body(errorResponse("Invalid request data.", HttpStatus.BAD_REQUEST, request));
    }

    @ExceptionHandler({MissingServletRequestParameterException.class, MethodArgumentTypeMismatchException.class})
    public ResponseEntity<?> handleBadParams(Exception ex, HttpServletRequest request) {
        log.warn("Bad request param [requestId={}] {} {} from {}: {}",
            MDC.get("requestId"), request.getMethod(), request.getRequestURI(),
            request.getRemoteAddr(), ex.getMessage());

        return ResponseEntity.badRequest()
                .body(errorResponse("Invalid request data.", HttpStatus.BAD_REQUEST, request));
    }

    @ExceptionHandler(IllegalArgumentException.class)
    public ResponseEntity<?> handleIllegalArgument(IllegalArgumentException ex, HttpServletRequest request) {
        log.warn("Illegal argument [requestId={}] {} {}: {}",
            MDC.get("requestId"), request.getMethod(), request.getRequestURI(), ex.getMessage());

        return ResponseEntity.badRequest()
                .body(errorResponse("Invalid request.", HttpStatus.BAD_REQUEST, request));
    }

    @ExceptionHandler(SecurityException.class)
    public ResponseEntity<?> handleSecurity(SecurityException ex, HttpServletRequest request) {
        log.warn("Security violation [requestId={}] {} {}: {}",
            MDC.get("requestId"), request.getMethod(), request.getRequestURI(), ex.getMessage());

        return ResponseEntity.status(HttpStatus.FORBIDDEN)
                .body(errorResponse("Access denied.", HttpStatus.FORBIDDEN, request));
    }

    @ExceptionHandler(Exception.class)
    public ResponseEntity<?> handleUnexpected(Exception ex, HttpServletRequest request) {
        log.error("Unexpected error [requestId={}] {} {} from {}: {}",
            MDC.get("requestId"), request.getMethod(), request.getRequestURI(),
            request.getRemoteAddr(), ex.getMessage(), ex);

        return ResponseEntity.status(HttpStatus.INTERNAL_SERVER_ERROR)
                .body(errorResponse("An unexpected error occurred.", HttpStatus.INTERNAL_SERVER_ERROR, request));
    }
}
