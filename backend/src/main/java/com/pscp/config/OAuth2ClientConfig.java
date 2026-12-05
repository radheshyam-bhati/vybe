package com.pscp.config;

import org.springframework.beans.factory.annotation.Value;
import org.springframework.boot.autoconfigure.condition.ConditionalOnExpression;
import org.springframework.context.annotation.Bean;
import org.springframework.context.annotation.Configuration;
import org.springframework.security.oauth2.client.registration.ClientRegistration;
import org.springframework.security.oauth2.client.registration.ClientRegistrationRepository;
import org.springframework.security.oauth2.client.registration.InMemoryClientRegistrationRepository;
import org.springframework.security.oauth2.core.AuthorizationGrantType;
import org.springframework.security.oauth2.core.ClientAuthenticationMethod;

/**
 * Registers the Google OAuth2 client ONLY when the client ID is configured via
 * the {@code GOOGLE_CLIENT_ID} environment variable.
 *
 * <p>Declaring OAuth2 client registrations in application.yml with empty
 * defaults makes Spring Boot's auto-configuration eagerly validate them and
 * fail at startup ("Client id must not be empty") whenever an env var is
 * unset. Instead, this config backs off entirely when no client ID is
 * configured — the {@code ClientRegistrationRepository} bean is only created
 * when {@code GOOGLE_CLIENT_ID} is present, so the app starts without any
 * OAuth2 client, and {@code SecurityConfig} simply skips {@code oauth2Login}
 * (it consumes {@code ObjectProvider<ClientRegistrationRepository>}).
 */
@Configuration
public class OAuth2ClientConfig {

    @Bean
    @ConditionalOnExpression("T(org.springframework.util.StringUtils).hasText('${GOOGLE_CLIENT_ID:}')")
    public ClientRegistrationRepository clientRegistrationRepository(
            @Value("${GOOGLE_CLIENT_ID:}") String googleClientId,
            @Value("${GOOGLE_CLIENT_SECRET:}") String googleClientSecret) {
        return new InMemoryClientRegistrationRepository(
                ClientRegistration.withRegistrationId("google")
                        .clientId(googleClientId)
                        .clientSecret(googleClientSecret)
                        .clientAuthenticationMethod(ClientAuthenticationMethod.CLIENT_SECRET_BASIC)
                        .authorizationGrantType(AuthorizationGrantType.AUTHORIZATION_CODE)
                        .redirectUri("{baseUrl}/login/oauth2/code/{registrationId}")
                        .scope("profile", "email")
                        .authorizationUri("https://accounts.google.com/o/oauth2/v2/auth")
                        .tokenUri("https://www.googleapis.com/oauth2/v4/token")
                        .userInfoUri("https://www.googleapis.com/oauth2/v3/userinfo")
                        .userNameAttributeName("sub")
                        .jwkSetUri("https://www.googleapis.com/oauth2/v3/certs")
                        .build());
    }
}
