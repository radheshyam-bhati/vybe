package com.pscp.security;

import jakarta.servlet.http.Cookie;
import org.junit.jupiter.api.Test;
import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.boot.test.autoconfigure.web.servlet.AutoConfigureMockMvc;
import org.springframework.boot.test.context.SpringBootTest;
import org.springframework.http.MediaType;
import org.springframework.test.context.ActiveProfiles;
import org.springframework.test.web.servlet.MockMvc;
import org.springframework.test.web.servlet.MvcResult;
import org.springframework.transaction.annotation.Transactional;

import static org.assertj.core.api.Assertions.assertThat;
import static org.springframework.security.test.web.servlet.request.SecurityMockMvcRequestPostProcessors.csrf;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.get;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.post;
import static org.springframework.test.web.servlet.result.MockMvcResultMatchers.jsonPath;
import static org.springframework.test.web.servlet.result.MockMvcResultMatchers.status;

@SpringBootTest(properties = "vybe.security.strict-api-auth=true")
@AutoConfigureMockMvc
@ActiveProfiles("test")
@Transactional
class StrictApiAuthTest {

    @Autowired
    private MockMvc mockMvc;

    @Test
    void sessionCookieAuthenticatesStrictProdApiRoutes() throws Exception {
        // 1. Unauthenticated /api/auth/me -> 401
        mockMvc.perform(get("/api/auth/me"))
                .andExpect(status().isUnauthorized());

        // 2. Sign up -> receives __Host-user_session cookie
        MvcResult signupRes = mockMvc.perform(post("/api/auth/signup")
                        .with(csrf())
                        .contentType(MediaType.APPLICATION_JSON)
                        .content("{\"email\":\"strict@vybe.test\",\"username\":\"strictuser\",\"password\":\"StrongPass123!\",\"displayName\":\"Strict User\"}"))
                .andExpect(status().isCreated())
                .andReturn();

        Cookie sessionCookie = signupRes.getResponse().getCookie("__Host-user_session");
        assertThat(sessionCookie).isNotNull();

        // 3. Authenticated /api/auth/me with cookie -> 200 OK (not blocked by strict-api-auth)
        mockMvc.perform(get("/api/auth/me").cookie(sessionCookie))
                .andExpect(status().isOk())
                .andExpect(jsonPath("$.data.username").value("strictuser"));
    }
}
