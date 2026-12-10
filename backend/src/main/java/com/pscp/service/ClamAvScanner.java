package com.pscp.service;

import jakarta.annotation.PostConstruct;
import org.slf4j.Logger;
import org.slf4j.LoggerFactory;
import org.springframework.beans.factory.annotation.Value;
import org.springframework.stereotype.Service;

import java.io.BufferedInputStream;
import java.io.ByteArrayOutputStream;
import java.io.IOException;
import java.io.InputStream;
import java.io.OutputStream;
import java.net.InetSocketAddress;
import java.net.Socket;
import java.nio.ByteBuffer;
import java.nio.charset.StandardCharsets;
import java.util.concurrent.atomic.AtomicBoolean;

@Service
public class ClamAvScanner {

    private static final Logger log = LoggerFactory.getLogger(ClamAvScanner.class);

    private static final byte[] INSTREAM_PREFIX = "zINSTREAM\0".getBytes(StandardCharsets.US_ASCII);
    private static final int CHUNK_SIZE = 8192;
    private static final int TIMEOUT_MS = 30_000;

    @Value("${vybe.clamav.enabled:false}")
    private boolean enabled;

    @Value("${vybe.clamav.host:localhost}")
    private String host;

    @Value("${vybe.clamav.port:3310}")
    private int port;

    @Value("${vybe.clamav.timeout-ms:30000}")
    private int timeoutMs;

    @Value("${vybe.clamav.retry-count:2}")
    private int retryCount;

    @Value("${vybe.clamav.quarantine-dir:./quarantine}")
    private String quarantineDir;

    private final AtomicBoolean available = new AtomicBoolean(false);

    @PostConstruct
    public void init() {
        if (!enabled) {
            log.info("ClamAV scanning is disabled");
            return;
        }
        checkConnection();
    }

    public boolean isAvailable() {
        return enabled && available.get();
    }

    public boolean checkConnection() {
        if (!enabled) return false;
        try (Socket socket = new Socket()) {
            socket.connect(new InetSocketAddress(host, port), TIMEOUT_MS);
            available.set(true);
            log.info("ClamAV connection established to {}:{}", host, port);
            return true;
        } catch (IOException e) {
            available.set(false);
            log.warn("ClamAV connection failed to {}:{} - {}", host, port, e.getMessage());
            return false;
        }
    }

    public ScanResult scan(InputStream inputStream, String fileName) {
        if (!enabled) {
            return ScanResult.clean("ClamAV scanning is disabled");
        }

        Exception lastError = null;
        for (int attempt = 0; attempt <= retryCount; attempt++) {
            if (attempt > 0) {
                try {
                    Thread.sleep(1000L * attempt);
                } catch (InterruptedException e) {
                    Thread.currentThread().interrupt();
                    break;
                }
            }

            try {
                return doScan(inputStream, fileName);
            } catch (IOException e) {
                lastError = e;
                log.warn("ClamAV scan attempt {}/{} failed: {}", attempt + 1, retryCount + 1, e.getMessage());
                available.set(false);
            }
        }

        log.error("ClamAV scan failed after {} attempts for file '{}': {}",
                retryCount + 1, fileName, lastError != null ? lastError.getMessage() : "unknown");
        return ScanResult.error("Virus scanning unavailable after retries");
    }

    private ScanResult doScan(InputStream inputStream, String fileName) throws IOException {
        try (Socket socket = new Socket()) {
            socket.connect(new InetSocketAddress(host, port), timeoutMs);
            socket.setSoTimeout(timeoutMs);

            try (OutputStream out = socket.getOutputStream();
                 BufferedInputStream in = new BufferedInputStream(socket.getInputStream())) {

                out.write(INSTREAM_PREFIX);
                out.flush();

                byte[] buffer = new byte[CHUNK_SIZE];
                int read;
                while ((read = inputStream.read(buffer)) != -1) {
                    byte[] chunkSize = ByteBuffer.allocate(4).putInt(read).array();
                    out.write(chunkSize);
                    out.write(buffer, 0, read);
                }

                byte[] zeroChunk = ByteBuffer.allocate(4).putInt(0).array();
                out.write(zeroChunk);
                out.flush();

                out.close();

                ByteArrayOutputStream responseBuffer = new ByteArrayOutputStream();
                byte[] respBuf = new byte[1024];
                int respRead;
                while ((respRead = in.read(respBuf)) != -1) {
                    responseBuffer.write(respBuf, 0, respRead);
                }

                String response = responseBuffer.toString(StandardCharsets.US_ASCII).trim();

                if (response.contains("FOUND")) {
                    String virusName = response
                            .replace("stream:", "")
                            .replace("FOUND", "")
                            .trim();
                    log.warn("ClamAV detected virus '{}' in file '{}'", virusName, fileName);
                    return ScanResult.infected(virusName);
                } else if (response.contains("OK")) {
                    return ScanResult.clean("No threats detected");
                } else {
                    log.warn("ClamAV unexpected response for file '{}': {}", fileName, response);
                    return ScanResult.error("Unexpected scan response: " + response);
                }
            }
        }
    }

    public record ScanResult(boolean clean, boolean infected, boolean error, String details) {
        public static ScanResult clean(String details) {
            return new ScanResult(true, false, false, details);
        }

        public static ScanResult infected(String virusName) {
            return new ScanResult(false, true, false, "Virus detected: " + virusName);
        }

        public static ScanResult error(String message) {
            return new ScanResult(false, false, true, message);
        }
    }
}
