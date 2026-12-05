package com.pscp;

import org.springframework.boot.SpringApplication;
import org.springframework.boot.autoconfigure.SpringBootApplication;
import org.springframework.boot.context.properties.ConfigurationPropertiesScan;
import org.springframework.scheduling.annotation.EnableScheduling;

@SpringBootApplication
@ConfigurationPropertiesScan
@EnableScheduling
public class PscpApplication {

    public static void main(String[] args) {
        SpringApplication app = new SpringApplication(PscpApplication.class);
        app.addInitializers(new com.pscp.config.DatabaseUrlInitializer());
        app.run(args);
    }
}
