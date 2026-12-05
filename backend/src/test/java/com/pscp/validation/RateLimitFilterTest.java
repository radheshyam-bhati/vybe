package com.pscp.validation;

import com.pscp.security.RateLimitFilter;
import jakarta.servlet.FilterChain;
import org.junit.jupiter.api.BeforeEach;
import org.junit.jupiter.api.Test;
import org.springframework.mock.web.MockHttpServletRequest;
import org.springframework.mock.web.MockHttpServletResponse;

import static org.junit.jupiter.api.Assertions.*;

class RateLimitFilterTest {

    private RateLimitFilter filter;
    private MockHttpServletResponse response;
    private FilterChain chain;

    @BeforeEach
    void setUp() throws Exception {
        filter = new RateLimitFilter();
        // Override defaults via reflection for test
        java.lang.reflect.Field maxReq = RateLimitFilter.class.getDeclaredField("authMaxRequests");
        maxReq.setAccessible(true);
        maxReq.set(filter, 2);

        java.lang.reflect.Field window = RateLimitFilter.class.getDeclaredField("authWindowSeconds");
        window.setAccessible(true);
        window.set(filter, 60);

        java.lang.reflect.Field generalMax = RateLimitFilter.class.getDeclaredField("maxRequests");
        generalMax.setAccessible(true);
        generalMax.set(filter, 100);

        response = new MockHttpServletResponse();
        chain = (request, resp) -> {};
    }

    @Test
    void allowsRequestUnderLimit() throws Exception {
        MockHttpServletRequest req = new MockHttpServletRequest("POST", "/api/auth/login");
        req.setRemoteAddr("192.168.1.1");

        filter.doFilter(req, response, chain);
        assertEquals(200, response.getStatus());
    }

    @Test
    void blocksRequestOverLimit() throws Exception {
        MockHttpServletRequest req = new MockHttpServletRequest("POST", "/api/auth/login");
        req.setRemoteAddr("192.168.1.2");

        filter.doFilter(req, response, chain);
        filter.doFilter(req, response, chain);
        assertEquals(200, response.getStatus());

        MockHttpServletResponse resp3 = new MockHttpServletResponse();
        filter.doFilter(req, resp3, chain);
        assertEquals(429, resp3.getStatus());
    }

    @Test
    void allowsHealthEndpoint() throws Exception {
        MockHttpServletRequest req = new MockHttpServletRequest("GET", "/api/health");
        req.setRemoteAddr("192.168.1.3");

        filter.doFilter(req, response, chain);
        assertEquals(200, response.getStatus());
    }

    @Test
    void differentIpsNotAffected() throws Exception {
        MockHttpServletRequest req1 = new MockHttpServletRequest("POST", "/api/auth/login");
        req1.setRemoteAddr("10.0.0.1");
        MockHttpServletRequest req2 = new MockHttpServletRequest("POST", "/api/auth/login");
        req2.setRemoteAddr("10.0.0.2");

        // Exhaust IP1
        filter.doFilter(req1, response, chain);
        filter.doFilter(req1, response, chain);
        MockHttpServletResponse resp1b = new MockHttpServletResponse();
        filter.doFilter(req1, resp1b, chain);
        assertEquals(429, resp1b.getStatus());

        // IP2 still allowed
        MockHttpServletResponse resp2 = new MockHttpServletResponse();
        filter.doFilter(req2, resp2, chain);
        assertEquals(200, resp2.getStatus());
    }
}
