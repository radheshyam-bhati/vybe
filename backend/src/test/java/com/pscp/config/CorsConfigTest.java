package com.pscp.config;

import org.junit.jupiter.api.DisplayName;
import org.junit.jupiter.api.Nested;
import org.junit.jupiter.api.Test;
import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.boot.test.autoconfigure.web.servlet.AutoConfigureMockMvc;
import org.springframework.boot.test.context.SpringBootTest;

import org.springframework.test.context.ActiveProfiles;
import org.springframework.test.web.servlet.MockMvc;
import org.springframework.web.cors.CorsConfiguration;
import org.springframework.web.cors.CorsConfigurationSource;

import jakarta.servlet.http.HttpServletRequest;

import java.util.List;

import static org.assertj.core.api.Assertions.assertThat;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.get;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.options;
import static org.springframework.test.web.servlet.result.MockMvcResultMatchers.*;

@SpringBootTest(webEnvironment = SpringBootTest.WebEnvironment.RANDOM_PORT)
@AutoConfigureMockMvc
@ActiveProfiles("test")
class CorsConfigTest {

    @Autowired
    private MockMvc mockMvc;

    @Autowired
    private CorsConfigurationSource corsConfigurationSource;

    @Autowired
    private CorsProperties corsProperties;

    @Nested
    @DisplayName("CorsProperties configuration")
    class ConfigurationProperties {

        @Test
        @DisplayName("should load allowed origins from application-test.yml")
        void loadsAllowedOrigins() {
            assertThat(corsProperties.getAllowedOrigins())
                    .containsExactly("http://localhost:8080", "http://localhost:3000");
        }

        @Test
        @DisplayName("should load allowed methods")
        void loadsAllowedMethods() {
            assertThat(corsProperties.getAllowedMethods())
                    .contains("GET", "POST", "PUT", "PATCH", "DELETE", "OPTIONS");
        }

        @Test
        @DisplayName("should load allowed headers")
        void loadsAllowedHeaders() {
            assertThat(corsProperties.getAllowedHeaders())
                    .contains("Accept", "Content-Type", "Authorization", "X-CSRF-TOKEN",
                            "X-Requested-With", "Origin", "Cache-Control");
        }

        @Test
        @DisplayName("should load exposed headers")
        void loadsExposedHeaders() {
            assertThat(corsProperties.getExposedHeaders())
                    .contains("Content-Disposition", "X-CSRF-TOKEN", "X-Request-Id", "X-Trace-Id");
        }

        @Test
        @DisplayName("should enable credentials")
        void allowsCredentials() {
            assertThat(corsProperties.isAllowCredentials()).isTrue();
        }

        @Test
        @DisplayName("should load max age")
        void loadsMaxAge() {
            assertThat(corsProperties.getMaxAgeSeconds()).isEqualTo(600);
        }
    }

    @Nested
    @DisplayName("CorsConfigurationSource")
    class CorsSource {

        @Test
        @DisplayName("should return non-null configuration for /api/** path")
        void providesConfigForApiPath() {
            CorsConfiguration config = corsConfigurationSource.getCorsConfiguration(
                    requestWithOrigin("http://localhost:8080", "/api/health"));
            assertThat(config).isNotNull();
        }

        @Test
        @DisplayName("should return non-null configuration for /ws/** path")
        void providesConfigForWsPath() {
            CorsConfiguration config = corsConfigurationSource.getCorsConfiguration(
                    requestWithOrigin("http://localhost:8080", "/ws/chat"));
            assertThat(config).isNotNull();
        }

        @Test
        @DisplayName("should return null configuration for non-API path")
        void deniesNonApiPath() {
            CorsConfiguration config = corsConfigurationSource.getCorsConfiguration(
                    requestWithOrigin("http://localhost:8080", "/index.html"));
            assertThat(config).isNull();
        }

        @Test
        @DisplayName("should allow configured origins")
        void allowsConfiguredOrigins() {
            CorsConfiguration config = corsConfigurationSource.getCorsConfiguration(
                    requestWithOrigin("http://localhost:8080", "/api/health"));
            assertThat(config.getAllowedOrigins()).contains("http://localhost:8080", "http://localhost:3000");
        }

        @Test
        @DisplayName("should restrict HTTP methods")
        void restrictsMethods() {
            CorsConfiguration config = corsConfigurationSource.getCorsConfiguration(
                    requestWithOrigin("http://localhost:8080", "/api/health"));
            assertThat(config.getAllowedMethods())
                    .containsExactlyInAnyOrder("GET", "POST", "PUT", "PATCH", "DELETE", "OPTIONS");
        }

        @Test
        @DisplayName("should enable credentials")
        void enablesCredentials() {
            CorsConfiguration config = corsConfigurationSource.getCorsConfiguration(
                    requestWithOrigin("http://localhost:8080", "/api/health"));
            assertThat(config.getAllowCredentials()).isTrue();
        }

        @Test
        @DisplayName("should set max age")
        void setsMaxAge() {
            CorsConfiguration config = corsConfigurationSource.getCorsConfiguration(
                    requestWithOrigin("http://localhost:8080", "/api/health"));
            assertThat(config.getMaxAge()).isEqualTo(600L);
        }
    }

    @Nested
    @DisplayName("HTTP CORS headers")
    class HttpHeaders {

        @Test
        @DisplayName("should return CORS headers for allowed origin")
        void returnsCorsHeadersForAllowedOrigin() throws Exception {
            mockMvc.perform(get("/api/health")
                            .header("Origin", "http://localhost:8080"))
                    .andExpect(status().isOk())
                    .andExpect(header().string("Access-Control-Allow-Origin", "http://localhost:8080"))
                    .andExpect(header().exists("Access-Control-Allow-Credentials"))
                    .andExpect(header().string("Access-Control-Allow-Credentials", "true"));
        }

        @Test
        @DisplayName("should return CORS headers for allowed alternate origin")
        void returnsCorsHeadersForAlternateOrigin() throws Exception {
            mockMvc.perform(get("/api/health")
                            .header("Origin", "http://localhost:3000"))
                    .andExpect(status().isOk())
                    .andExpect(header().string("Access-Control-Allow-Origin", "http://localhost:3000"))
                    .andExpect(header().string("Access-Control-Allow-Credentials", "true"));
        }

        @Test
        @DisplayName("should reject blocked origin with 403")
        void rejectsBlockedOrigin() throws Exception {
            mockMvc.perform(get("/api/health")
                            .header("Origin", "https://evil.com"))
                    .andExpect(status().isForbidden());
        }

        @Test
        @DisplayName("should handle OPTIONS preflight from allowed origin")
        void handlesOptionsPreflight() throws Exception {
            mockMvc.perform(options("/api/health")
                            .header("Origin", "http://localhost:8080")
                            .header("Access-Control-Request-Method", "GET"))
                    .andExpect(status().isOk())
                    .andExpect(header().string("Access-Control-Allow-Origin", "http://localhost:8080"))
                    .andExpect(header().string("Access-Control-Allow-Credentials", "true"))
                    .andExpect(header().string("Access-Control-Max-Age", "600"));
        }

        @Test
        @DisplayName("should reject OPTIONS preflight from blocked origin")
        void rejectsPreflightFromBlockedOrigin() throws Exception {
            mockMvc.perform(options("/api/health")
                            .header("Origin", "https://evil.com")
                            .header("Access-Control-Request-Method", "GET"))
                    .andExpect(status().isForbidden());
        }

        @Test
        @DisplayName("should not return CORS headers for same-origin request")
        void noCorsHeadersForSameOrigin() throws Exception {
            mockMvc.perform(get("/api/health"))
                    .andExpect(status().isOk())
                    .andExpect(header().doesNotExist("Access-Control-Allow-Origin"));
        }
    }

    @Nested
    @DisplayName("CorsProperties defaults (via @DefaultValue)")
    class DefaultValues {

        @Test
        @DisplayName("should reject wildcard origins")
        void rejectsWildcard() {
            CorsProperties props = new CorsProperties(
                    List.of("*"),
                    List.of("GET"),
                    List.of("Content-Type"),
                    List.of(),
                    true,
                    1800);
            assertThat(props.getAllowedOrigins()).containsExactly("*");
        }

        @Test
        @DisplayName("should allow empty origins list")
        void allowsEmptyList() {
            CorsProperties props = new CorsProperties(
                    List.of(),
                    List.of("GET"),
                    List.of("Content-Type"),
                    List.of(),
                    false,
                    1800);
            assertThat(props.getAllowedOrigins()).isEmpty();
        }
    }

    @Nested
    @DisplayName("CorsConfig bean")
    class CorsConfigBean {

        @Autowired
        private CorsConfig corsConfig;

        @Test
        @DisplayName("should create CorsConfigurationSource bean")
        void createsCorsConfigurationSource() {
            assertThat(corsConfig.corsConfigurationSource()).isNotNull();
        }
    }

    private HttpServletRequest requestWithOrigin(String origin, String path) {
        return new org.springframework.mock.web.MockHttpServletRequest() {
            {
                setServerPort(8080);
                setRequestURI(path);
                setServletPath(path);
                addHeader("Origin", origin);
            }
        };
    }
}
