package com.pscp.config;

import io.swagger.v3.oas.models.Components;
import io.swagger.v3.oas.models.ExternalDocumentation;
import io.swagger.v3.oas.models.OpenAPI;
import io.swagger.v3.oas.models.info.Contact;
import io.swagger.v3.oas.models.info.Info;
import io.swagger.v3.oas.models.info.License;
import io.swagger.v3.oas.models.security.SecurityRequirement;
import io.swagger.v3.oas.models.security.SecurityScheme;
import io.swagger.v3.oas.models.servers.Server;
import org.springframework.beans.factory.annotation.Value;
import org.springframework.context.annotation.Bean;
import org.springframework.context.annotation.Configuration;

import java.util.List;

@Configuration
public class OpenApiConfig {

    @Value("${vybe.base-url:http://localhost:8080}")
    private String baseUrl;

    @Bean
    public OpenAPI vybeOpenAPI() {
        return new OpenAPI()
                .info(new Info()
                        .title("Vybe API")
                        .description("Private Secure Communication Platform REST API\n\n" +
                                "End-to-end encrypted messaging, voice/video calls, " +
                                "file sharing, and group communication.")
                        .version("1.0.0")
                        .contact(new Contact()
                                .name("Vybe Team")
                                .email("support@vybe.local")
                                .url("https://github.com/radheshyam-bhati"))
                        .license(new License()
                                .name("Proprietary")
                                .url("https://vybe.local/license")))
                .externalDocs(new ExternalDocumentation()
                        .description("Vybe Documentation")
                        .url("https://vybe.local/docs"))
                .servers(List.of(
                        new Server().url(baseUrl).description("API Server")
                ))
                .addSecurityItem(new SecurityRequirement()
                        .addList("CookieAuth")
                        .addList("AdminAuth"))
                .components(new Components()
                        .addSecuritySchemes("CookieAuth", new SecurityScheme()
                                .type(SecurityScheme.Type.APIKEY)
                                .in(SecurityScheme.In.COOKIE)
                                .name("session")
                                .description("User session cookie"))
                        .addSecuritySchemes("AdminAuth", new SecurityScheme()
                                .type(SecurityScheme.Type.APIKEY)
                                .in(SecurityScheme.In.COOKIE)
                                .name("admin_session")
                                .description("Admin session cookie")));
    }
}
