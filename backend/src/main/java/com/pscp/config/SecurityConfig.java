package com.pscp.config;

import com.pscp.security.AdminAuthFilter;
import com.pscp.security.RateLimitFilter;
import com.pscp.security.UserAuthFilter;
import org.springframework.beans.factory.ObjectProvider;
import org.springframework.beans.factory.annotation.Value;
import org.springframework.context.annotation.Bean;
import org.springframework.context.annotation.Configuration;
import org.springframework.http.HttpStatus;
import org.springframework.security.config.annotation.web.builders.HttpSecurity;
import org.springframework.security.config.annotation.web.configuration.EnableWebSecurity;
import org.springframework.security.config.http.SessionCreationPolicy;
import org.springframework.security.crypto.bcrypt.BCryptPasswordEncoder;
import org.springframework.security.crypto.password.PasswordEncoder;
import org.springframework.security.web.SecurityFilterChain;
import org.springframework.security.web.authentication.HttpStatusEntryPoint;
import org.springframework.security.web.authentication.UsernamePasswordAuthenticationFilter;
import org.springframework.security.config.Customizer;
import org.springframework.security.oauth2.client.registration.ClientRegistrationRepository;
import org.springframework.security.web.csrf.CookieCsrfTokenRepository;
import org.springframework.security.web.csrf.CsrfTokenRequestAttributeHandler;
import org.springframework.security.web.header.writers.CrossOriginOpenerPolicyHeaderWriter;
import org.springframework.security.web.header.writers.ReferrerPolicyHeaderWriter;
import org.springframework.security.web.header.writers.StaticHeadersWriter;

@Configuration
@EnableWebSecurity
public class SecurityConfig {

    private final AdminAuthFilter adminAuthFilter;
    private final RateLimitFilter rateLimitFilter;
    private final ObjectProvider<UserAuthFilter> userAuthFilterProvider;
    private final ObjectProvider<OAuth2SuccessHandler> oAuth2SuccessHandlerProvider;
    private final ObjectProvider<ClientRegistrationRepository> clientRegistrationRepositoryProvider;

    @Value("${vybe.security.hsts-enabled:true}")
    private boolean hstsEnabled;

    @Value("${vybe.security.strict-api-auth:true}")
    private boolean strictApiAuth;

    public SecurityConfig(AdminAuthFilter adminAuthFilter, RateLimitFilter rateLimitFilter,
                          ObjectProvider<UserAuthFilter> userAuthFilterProvider,
                          ObjectProvider<OAuth2SuccessHandler> oAuth2SuccessHandlerProvider,
                          ObjectProvider<ClientRegistrationRepository> clientRegistrationRepositoryProvider) {
        this.adminAuthFilter = adminAuthFilter;
        this.rateLimitFilter = rateLimitFilter;
        this.userAuthFilterProvider = userAuthFilterProvider;
        this.oAuth2SuccessHandlerProvider = oAuth2SuccessHandlerProvider;
        this.clientRegistrationRepositoryProvider = clientRegistrationRepositoryProvider;
    }

    @Bean
    public SecurityFilterChain filterChain(HttpSecurity http) throws Exception {
        http
                .cors(Customizer.withDefaults())
                .csrf(csrf -> csrf
                        .csrfTokenRepository(CookieCsrfTokenRepository.withHttpOnlyFalse())
                        .csrfTokenRequestHandler(new CsrfTokenRequestAttributeHandler())
                        .ignoringRequestMatchers("/ws/**"))
                .sessionManagement(sm -> sm.sessionCreationPolicy(SessionCreationPolicy.STATELESS))
                .exceptionHandling(e -> e.authenticationEntryPoint(
                        new HttpStatusEntryPoint(HttpStatus.UNAUTHORIZED)))
                .authorizeHttpRequests(auth -> {
                    auth.requestMatchers("/api/health", "/api/health/**", "/health").permitAll()
                        .requestMatchers("/api/auth/signup").permitAll()
                        .requestMatchers("/api/auth/login").permitAll()
                        .requestMatchers("/api/auth/verify-email").permitAll()
                        .requestMatchers("/api/auth/forgot-password").permitAll()
                        .requestMatchers("/api/auth/reset-password").permitAll()
                        .requestMatchers("/api/auth/resend-verification").permitAll()
                        .requestMatchers("/api/auth/login/mfa").permitAll()
                        .requestMatchers("/api/auth/google").permitAll()
                        .requestMatchers("/api/auth/google/desktop").permitAll()
                        .requestMatchers("/api/auth/desktop-exchange").permitAll()
                        .requestMatchers("/api/meetings/join/**").permitAll()
                        .requestMatchers("/api/meetings/guest-join").permitAll()
                        .requestMatchers("/api/meetings/*/messages", "/api/meetings/*/participants", "/api/meetings/*/leave").permitAll()
                        .requestMatchers("/api/invitations/validate").permitAll()
                        .requestMatchers("/api/webauthn/login/**").permitAll()
                        .requestMatchers("/api/push/vapid-public-key").permitAll()
                        .requestMatchers("/api/csrf").permitAll()
                        .requestMatchers("/ws/**").permitAll()
                        .requestMatchers("/swagger-ui/**", "/v3/api-docs/**").permitAll()
                        .requestMatchers("/login/**", "/oauth2/**").permitAll()
                        .requestMatchers("/api/admin/**").authenticated();
                    if (strictApiAuth) {
                        auth.requestMatchers("/api/**").authenticated();
                    }
                    auth.anyRequest().permitAll();
                })
                .addFilterBefore(rateLimitFilter, UsernamePasswordAuthenticationFilter.class)
                .addFilterBefore(adminAuthFilter, UsernamePasswordAuthenticationFilter.class);

        UserAuthFilter userAuthFilter = userAuthFilterProvider.getIfAvailable();
        if (userAuthFilter != null) {
            http.addFilterBefore(userAuthFilter, UsernamePasswordAuthenticationFilter.class);
        }

        http
                .headers(headers -> {
                    headers
                            .frameOptions(frame -> frame.deny())
                            .xssProtection(org.springframework.security.config.Customizer.withDefaults())
                            .contentTypeOptions(org.springframework.security.config.Customizer.withDefaults());

                    if (hstsEnabled) {
                        headers.httpStrictTransportSecurity(
                                hsts -> hsts.includeSubDomains(true).maxAgeInSeconds(31536000));
                    }

                    headers
                            .referrerPolicy(referrer -> referrer
                                    .policy(ReferrerPolicyHeaderWriter.ReferrerPolicy.STRICT_ORIGIN_WHEN_CROSS_ORIGIN))
                            .addHeaderWriter(new StaticHeadersWriter("Permissions-Policy",
                                    "camera=(self), microphone=(self), geolocation=(), display-capture=(self)"))
                            // Google Identity Services opens the chooser in a popup and
                            // posts the ID token back via window.postMessage; a strict
                            // same-origin COOP breaks that channel. allow-popups keeps
                            // the opener relationship for the trusted accounts.google.com
                            // popup while still isolating everything else.
                            .crossOriginOpenerPolicy(coop -> coop
                                    .policy(CrossOriginOpenerPolicyHeaderWriter.CrossOriginOpenerPolicy.SAME_ORIGIN_ALLOW_POPUPS));
                });

        // OAuth2 login (Google) is only enabled when a client registration
        // and a success handler are actually configured. This keeps the filter chain
        // buildable in test contexts and when no OAuth credentials are set.
        ClientRegistrationRepository clientRegistrations = clientRegistrationRepositoryProvider.getIfAvailable();
        OAuth2SuccessHandler oauthSuccessHandler = oAuth2SuccessHandlerProvider.getIfAvailable();
        if (clientRegistrations != null && oauthSuccessHandler != null) {
            http.oauth2Login(oauth2 -> oauth2
                    .successHandler(oauthSuccessHandler)
                    .failureUrl("/login?error=oauth_failed"));
        }

        return http.build();
    }

    @Bean
    public PasswordEncoder passwordEncoder(
            @Value("${vybe.bcrypt.strength:12}") int strength) {
        return new BCryptPasswordEncoder(strength);
    }
}
