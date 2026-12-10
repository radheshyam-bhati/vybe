package com.pscp.controller;

import org.springframework.stereotype.Controller;
import org.springframework.web.bind.annotation.GetMapping;

/**
 * SPA fallback for the React frontend (react-router BrowserRouter).
 *
 * <p>The built React app (frontend/dist) is bundled into the JAR at
 * {@code /static}, and Spring Boot serves {@code /static/index.html} at
 * {@code "/"}. Deep links such as {@code /login}, {@code /settings} or
 * {@code /calls} must also return {@code index.html} so the client-side router
 * can take over — otherwise direct navigation (including the OAuth redirect
 * landing) 404s. Requests for real files (assets/*, sw.js, ...) still resolve
 * to the static resources because they contain a file extension.
 *
 * <p>API ({@code /api/**}) and WebSocket ({@code /ws/**}) routes are never
 * affected: their controllers/handlers are registered with more specific
 * mappings, which Spring MVC ranks above this catch-all. Requests for real
 * files (assets/*, sw.js, ...) fall through to the static resource handler
 * because they contain a file extension (excluded by the regex).
 */
@Controller
public class SpaController {

    // Note: with the default PathPatternParser, a regex segment may not follow
    // a '**' element — keep this to the single-segment form. All client routes
    // (/login, /signup, /settings, ...) are single-segment, which this covers.
    @GetMapping(value = {
            "/",
            "/{path:[^\\.]*}",
            "/meeting/{token:[^\\.]*}",
            "/join/{code:[^\\.]*}",
            "/u/{username:[^\\.]*}"
    })
    public String forward() {
        return "forward:/index.html";
    }
}
