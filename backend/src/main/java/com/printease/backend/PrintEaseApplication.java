package com.printease.backend;

import lombok.extern.slf4j.Slf4j;
import org.springframework.boot.SpringApplication;
import org.springframework.boot.autoconfigure.SpringBootApplication;
import org.springframework.cache.annotation.EnableCaching;

import java.nio.file.Files;
import java.nio.file.Path;
import java.nio.file.Paths;
import java.util.stream.Stream;

@SpringBootApplication
@EnableCaching
@Slf4j
public class PrintEaseApplication {

    public static void main(String[] args) {
        loadDotEnv();
        SpringApplication.run(PrintEaseApplication.class, args);
    }

    /**
     * Reads local .env file if present and loads properties into System properties
     * before Spring Application startup.
     */
    private static void loadDotEnv() {
        Path envPath = Paths.get(".env");
        if (Files.exists(envPath)) {
            try (Stream<String> lines = Files.lines(envPath)) {
                lines.map(String::trim)
                        .filter(line -> !line.isEmpty() && !line.startsWith("#"))
                        .forEach(line -> {
                            int eqIdx = line.indexOf('=');
                            if (eqIdx > 0) {
                                String key = line.substring(0, eqIdx).trim();
                                String value = line.substring(eqIdx + 1).trim();
                                if ((value.startsWith("\"") && value.endsWith("\"")) ||
                                    (value.startsWith("'") && value.endsWith("'"))) {
                                    value = value.substring(1, value.length() - 1);
                                }
                                if (System.getProperty(key) == null && System.getenv(key) == null) {
                                    System.setProperty(key, value);
                                }
                            }
                        });
                log.info("Loaded environment variables from local .env file.");
            } catch (Exception e) {
                log.warn("Failed to load local .env file: {}", e.getMessage());
            }
        }
    }
}


