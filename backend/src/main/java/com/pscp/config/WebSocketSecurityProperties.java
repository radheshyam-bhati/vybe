package com.pscp.config;

import org.springframework.boot.context.properties.ConfigurationProperties;

import java.time.Duration;
import java.util.List;

@ConfigurationProperties(prefix = "vybe.websocket")
public class WebSocketSecurityProperties {

    private final RateLimit rateLimit;
    private final Block block;
    private final Connection connection;
    private final Origin origin;

    public WebSocketSecurityProperties(RateLimit rateLimit, Block block, Connection connection, Origin origin) {
        this.rateLimit = rateLimit;
        this.block = block;
        this.connection = connection;
        this.origin = origin;
    }

    public RateLimit getRateLimit() { return rateLimit; }
    public Block getBlock() { return block; }
    public Connection getConnection() { return connection; }
    public Origin getOrigin() { return origin; }

    public static class RateLimit {
        private final Upgrade upgrade;
        private final Message message;

        public RateLimit(Upgrade upgrade, Message message) {
            this.upgrade = upgrade;
            this.message = message;
        }

        public Upgrade getUpgrade() { return upgrade; }
        public Message getMessage() { return message; }
    }

    public static class Upgrade {
        private final int maxAttempts;
        private final Duration window;
        private final Duration redisTtl;

        public Upgrade(int maxAttempts, Duration window, Duration redisTtl) {
            this.maxAttempts = maxAttempts;
            this.window = window;
            this.redisTtl = redisTtl;
        }

        public int getMaxAttempts() { return maxAttempts; }
        public Duration getWindow() { return window; }
        public Duration getRedisTtl() { return redisTtl; }
    }

    public static class Message {
        private final int chatPerSecond;
        private final int typingPerSecond;
        private final int presencePerSecond;
        private final int readReceiptPerSecond;
        private final int iceCandidatePerSecond;
        private final int sdpOfferPerSecond;
        private final int sdpAnswerPerSecond;
        private final int pingPerSecond;
        private final int signalingPerSecond;

        public Message(int chatPerSecond, int typingPerSecond, int presencePerSecond,
                       int readReceiptPerSecond, int iceCandidatePerSecond,
                       int sdpOfferPerSecond, int sdpAnswerPerSecond,
                       int pingPerSecond, int signalingPerSecond) {
            this.chatPerSecond = chatPerSecond;
            this.typingPerSecond = typingPerSecond;
            this.presencePerSecond = presencePerSecond;
            this.readReceiptPerSecond = readReceiptPerSecond;
            this.iceCandidatePerSecond = iceCandidatePerSecond;
            this.sdpOfferPerSecond = sdpOfferPerSecond;
            this.sdpAnswerPerSecond = sdpAnswerPerSecond;
            this.pingPerSecond = pingPerSecond;
            this.signalingPerSecond = signalingPerSecond;
        }

        public int getChatPerSecond() { return chatPerSecond; }
        public int getTypingPerSecond() { return typingPerSecond; }
        public int getPresencePerSecond() { return presencePerSecond; }
        public int getReadReceiptPerSecond() { return readReceiptPerSecond; }
        public int getIceCandidatePerSecond() { return iceCandidatePerSecond; }
        public int getSdpOfferPerSecond() { return sdpOfferPerSecond; }
        public int getSdpAnswerPerSecond() { return sdpAnswerPerSecond; }
        public int getPingPerSecond() { return pingPerSecond; }
        public int getSignalingPerSecond() { return signalingPerSecond; }
    }

    public static class Block {
        private final int threshold1;
        private final Duration duration1;
        private final int threshold2;
        private final Duration duration2;
        private final int threshold3;
        private final Duration duration3;
        private final int threshold4;
        private final Duration duration4;
        private final int threshold5;
        private final Duration duration5;

        public Block(int threshold1, Duration duration1,
                     int threshold2, Duration duration2,
                     int threshold3, Duration duration3,
                     int threshold4, Duration duration4,
                     int threshold5, Duration duration5) {
            this.threshold1 = threshold1;
            this.duration1 = duration1;
            this.threshold2 = threshold2;
            this.duration2 = duration2;
            this.threshold3 = threshold3;
            this.duration3 = duration3;
            this.threshold4 = threshold4;
            this.duration4 = duration4;
            this.threshold5 = threshold5;
            this.duration5 = duration5;
        }

        public int getThreshold1() { return threshold1; }
        public Duration getDuration1() { return duration1; }
        public int getThreshold2() { return threshold2; }
        public Duration getDuration2() { return duration2; }
        public int getThreshold3() { return threshold3; }
        public Duration getDuration3() { return duration3; }
        public int getThreshold4() { return threshold4; }
        public Duration getDuration4() { return duration4; }
        public int getThreshold5() { return threshold5; }
        public Duration getDuration5() { return duration5; }
    }

    public static class Connection {
        private final int maxPerUser;
        private final int maxPerIp;
        private final int maxPerDevice;

        public Connection(int maxPerUser, int maxPerIp, int maxPerDevice) {
            this.maxPerUser = maxPerUser;
            this.maxPerIp = maxPerIp;
            this.maxPerDevice = maxPerDevice;
        }

        public int getMaxPerUser() { return maxPerUser; }
        public int getMaxPerIp() { return maxPerIp; }
        public int getMaxPerDevice() { return maxPerDevice; }
    }

    public static class Origin {
        private final List<String> allowedOrigins;

        public Origin(List<String> allowedOrigins) {
            this.allowedOrigins = allowedOrigins;
        }

        public List<String> getAllowedOrigins() { return allowedOrigins; }
    }
}
