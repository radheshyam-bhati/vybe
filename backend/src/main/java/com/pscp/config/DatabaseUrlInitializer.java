package com.pscp.config;

import org.springframework.context.ApplicationContextInitializer;
import org.springframework.context.ConfigurableApplicationContext;
import org.springframework.core.env.ConfigurableEnvironment;
import org.springframework.core.env.MapPropertySource;
import org.springframework.core.env.MutablePropertySources;

import java.util.HashMap;
import java.util.Map;

/**
 * Initializes the database URL early in the Spring Boot startup process,
 * before Flyway runs. Converts Fly.io's postgres:// URL to JDBC format.
 */
public class DatabaseUrlInitializer implements ApplicationContextInitializer<ConfigurableApplicationContext> {

    @Override
    public void initialize(ConfigurableApplicationContext applicationContext) {
        ConfigurableEnvironment environment = applicationContext.getEnvironment();

        // Try to get individual PG* components first (Fly.io sets these on postgres attach)
        String pgHost = environment.getProperty("PGHOST");
        String pgPort = environment.getProperty("PGPORT");
        String pgUser = environment.getProperty("PGUSER");
        String pgPassword = environment.getProperty("PGPASSWORD");
        String pgDatabase = environment.getProperty("PGDATABASE");

        String jdbcUrl = null;

        // Prefer individual PG* components (Fly.io sets these on postgres attach)
        if (pgHost != null && pgPort != null && pgUser != null && pgPassword != null && pgDatabase != null) {
            String jdbcUrlBuilt = String.format(
                    "jdbc:postgresql://%s:%s/%s?user=%s&password=%s&sslmode=disable",
                    pgHost, pgPort, pgDatabase, pgUser, pgPassword);
            System.out.println("✅ Built JDBC URL from PG* env vars: jdbc:postgresql://" + pgHost + ":" + pgPort + "/" + pgDatabase + "?user=***&password=***&sslmode=disable");
            jdbcUrl = jdbcUrlBuilt;
        } else {
            // Fallback: convert DATABASE_URL from postgres:// or postgresql:// to jdbc:postgresql://
            String databaseUrl = environment.getProperty("DATABASE_URL");
            if (databaseUrl != null && (databaseUrl.startsWith("postgres://") || databaseUrl.startsWith("postgresql://"))) {
                String jdbcUrlConverted = convertPostgresUrlToJdbc(databaseUrl);
                System.out.println("✅ Converted DATABASE_URL to JDBC format");
                jdbcUrl = jdbcUrlConverted;
            }
        }

        if (jdbcUrl != null) {
            // Add as a high-priority property source so it takes precedence
            Map<String, Object> properties = new HashMap<>();
            properties.put("spring.datasource.url", jdbcUrl);
            properties.put("spring.datasource.hikari.jdbc-url", jdbcUrl);
            properties.put("spring.flyway.url", jdbcUrl);

            MutablePropertySources propertySources = environment.getPropertySources();
            propertySources.addFirst(new MapPropertySource("flyioDatabaseUrl", properties));

            System.out.println("✅ Set spring.datasource.url and spring.flyway.url to JDBC format");
        }
    }

    private String convertPostgresUrlToJdbc(String postgresUrl) {
        // postgres:// or postgresql://user:pass@host[:port]/db[?params] -> jdbc:postgresql://host[:port]/db?user=user&password=pass[&params]
        String prefix = postgresUrl.startsWith("postgresql://") ? "postgresql://" : "postgres://";
        String urlNoPrefix = postgresUrl.substring(prefix.length());
        int queryStart = urlNoPrefix.indexOf('?');
        String userPassHostDb = queryStart >= 0 ? urlNoPrefix.substring(0, queryStart) : urlNoPrefix;
        String params = queryStart >= 0 ? urlNoPrefix.substring(queryStart + 1) : "";

        String userPass = userPassHostDb.substring(0, userPassHostDb.lastIndexOf('@'));
        String hostDb = userPassHostDb.substring(userPassHostDb.lastIndexOf('@') + 1);

        int colonIdx = userPass.indexOf(':');
        String user = colonIdx >= 0 ? userPass.substring(0, colonIdx) : userPass;
        String password = colonIdx >= 0 ? userPass.substring(colonIdx + 1) : "";

        int slashIdx = hostDb.indexOf('/');
        String hostPort = slashIdx >= 0 ? hostDb.substring(0, slashIdx) : hostDb;
        String database = slashIdx >= 0 ? hostDb.substring(slashIdx + 1) : "";

        StringBuilder sb = new StringBuilder("jdbc:postgresql://")
                .append(hostPort)
                .append("/")
                .append(database)
                .append("?user=").append(user)
                .append("&password=").append(password);
        if (!params.isEmpty()) {
            sb.append("&").append(params);
        }
        if (!params.contains("sslmode=")) {
            sb.append("&sslmode=prefer");
        }
        return sb.toString();
    }
}