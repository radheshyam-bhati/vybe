package com.pscp.config;

import org.junit.jupiter.api.DisplayName;
import org.junit.jupiter.api.Nested;
import org.junit.jupiter.api.Test;
import org.springframework.boot.test.context.assertj.AssertableApplicationContext;
import org.springframework.boot.test.context.runner.ApplicationContextRunner;
import org.springframework.security.oauth2.client.registration.ClientRegistration;
import org.springframework.security.oauth2.client.registration.ClientRegistrationRepository;

import static org.assertj.core.api.Assertions.assertThat;

/**
 * Verifies that {@link OAuth2ClientConfig} only registers a
 * {@link ClientRegistrationRepository} when the Google client ID is
 * configured, and backs off entirely when it is not (which previously crashed
 * startup with "registrations cannot be empty").
 */
class OAuth2ClientConfigTest {

    private static final String TEST_GOOGLE_CLIENT_ID = "test-google-client-id";
    private static final String TEST_GOOGLE_CLIENT_SECRET = "test-google-client-secret";

    private final ApplicationContextRunner contextRunner = new ApplicationContextRunner()
            .withUserConfiguration(OAuth2ClientConfig.class);

    @Nested
    @DisplayName("When no Google client ID is configured")
    class NoClientId {

        @Test
        @DisplayName("should not create a ClientRegistrationRepository bean")
        void backsOffEntirely() {
            // Pin the variable to empty so the result is deterministic even on
            // machines that export GOOGLE_CLIENT_ID.
            contextRunner
                    .withPropertyValues("GOOGLE_CLIENT_ID=")
                    .run(context -> assertThat(context).doesNotHaveBean(ClientRegistrationRepository.class));
        }
    }

    @Nested
    @DisplayName("When GOOGLE_CLIENT_ID is configured")
    class GoogleConfigured {

        @Test
        @DisplayName("should create a repository with a google registration")
        void createsGoogleRegistration() {
            contextRunner
                    .withPropertyValues(
                            "GOOGLE_CLIENT_ID=" + TEST_GOOGLE_CLIENT_ID,
                            "GOOGLE_CLIENT_SECRET=" + TEST_GOOGLE_CLIENT_SECRET)
                    .run(context -> {
                        assertThat(context).hasSingleBean(ClientRegistrationRepository.class);
                        ClientRegistration google = registration(context, "google");
                        assertThat(google).isNotNull();
                        assertThat(google.getClientId()).isEqualTo(TEST_GOOGLE_CLIENT_ID);
                        assertThat(google.getClientSecret()).isEqualTo(TEST_GOOGLE_CLIENT_SECRET);
                    });
        }

        @Test
        @DisplayName("should create a google registration even without a client secret")
        void createsGoogleRegistrationWithoutSecret() {
            contextRunner
                    .withPropertyValues("GOOGLE_CLIENT_ID=" + TEST_GOOGLE_CLIENT_ID)
                    .run(context -> {
                        assertThat(context).hasSingleBean(ClientRegistrationRepository.class);
                        assertThat(registration(context, "google")).isNotNull();
                    });
        }
    }

    private static ClientRegistration registration(AssertableApplicationContext context, String registrationId) {
        return context.getBean(ClientRegistrationRepository.class).findByRegistrationId(registrationId);
    }
}
