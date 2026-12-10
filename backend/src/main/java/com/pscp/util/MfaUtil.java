package com.pscp.util;

import javax.crypto.Mac;
import javax.crypto.spec.SecretKeySpec;
import java.security.InvalidKeyException;
import java.security.NoSuchAlgorithmException;
import java.time.Instant;

/**
 * TOTP (RFC 6238) implementation with Base32 encoding.
 */
public final class MfaUtil {

    private static final String ALGORITHM = "HmacSHA1";
    private static final int TOTP_DIGITS = 6;
    private static final int TIME_STEP_SECONDS = 30;
    private static final int WINDOW_SIZE = 1; // ±1 time step

    private MfaUtil() {}

    /**
     * Encodes bytes to Base32 (RFC 4648, no padding).
     */
    public static String encodeBase32(byte[] data) {
        final String alphabet = "ABCDEFGHIJKLMNOPQRSTUVWXYZ234567";
        StringBuilder sb = new StringBuilder();
        int buffer = 0;
        int bitsLeft = 0;
        for (byte b : data) {
            buffer = (buffer << 8) | (b & 0xFF);
            bitsLeft += 8;
            while (bitsLeft >= 5) {
                sb.append(alphabet.charAt((buffer >> (bitsLeft - 5)) & 0x1F));
                bitsLeft -= 5;
            }
        }
        if (bitsLeft > 0) {
            sb.append(alphabet.charAt((buffer << (5 - bitsLeft)) & 0x1F));
        }
        return sb.toString();
    }

    /**
     * Decodes Base32 (RFC 4648) to bytes.
     */
    public static byte[] decodeBase32(String base32) {
        final String alphabet = "ABCDEFGHIJKLMNOPQRSTUVWXYZ234567";
        String cleaned = base32.replaceAll("[^A-Z2-7]", "").toUpperCase();
        int bits = cleaned.length() * 5;
        byte[] result = new byte[bits / 8];
        int buffer = 0;
        int bitsLeft = 0;
        int idx = 0;
        for (char c : cleaned.toCharArray()) {
            int val = alphabet.indexOf(c);
            if (val < 0) continue;
            buffer = (buffer << 5) | val;
            bitsLeft += 5;
            if (bitsLeft >= 8) {
                result[idx++] = (byte) ((buffer >> (bitsLeft - 8)) & 0xFF);
                bitsLeft -= 8;
            }
        }
        return result;
    }

    /**
     * Generates a TOTP code for the given secret and time.
     */
    public static String generateTOTP(String base32Secret, long timeStep) {
        byte[] key = decodeBase32(base32Secret);
        byte[] timeBytes = new byte[8];
        for (int i = 7; i >= 0; i--) {
            timeBytes[i] = (byte) (timeStep & 0xFF);
            timeStep >>= 8;
        }
        try {
            Mac mac = Mac.getInstance(ALGORITHM);
            mac.init(new SecretKeySpec(key, ALGORITHM));
            byte[] hash = mac.doFinal(timeBytes);
            int offset = hash[hash.length - 1] & 0xF;
            int code = ((hash[offset] & 0x7F) << 24)
                    | ((hash[offset + 1] & 0xFF) << 16)
                    | ((hash[offset + 2] & 0xFF) << 8)
                    | (hash[offset + 3] & 0xFF);
            code %= (int) Math.pow(10, TOTP_DIGITS);
            return String.format("%0" + TOTP_DIGITS + "d", code);
        } catch (NoSuchAlgorithmException | InvalidKeyException e) {
            throw new RuntimeException("TOTP generation failed", e);
        }
    }

    /**
     * Verifies a TOTP code with ±1 window.
     */
    public static boolean verifyTOTP(String base32Secret, String code) {
        long timeStep = Instant.now().getEpochSecond() / TIME_STEP_SECONDS;
        for (int i = -WINDOW_SIZE; i <= WINDOW_SIZE; i++) {
            if (generateTOTP(base32Secret, timeStep + i).equals(code)) {
                return true;
            }
        }
        return false;
    }

    /**
     * Generates a TOTP URI for QR codes (Google Authenticator format).
     */
    public static String generateTOTPUri(String issuer, String account, String base32Secret) {
        return String.format(
                "otpauth://totp/%s:%s?secret=%s&issuer=%s&algorithm=SHA1&digits=%d&period=%d",
                issuer, account, base32Secret, issuer, TOTP_DIGITS, TIME_STEP_SECONDS
        );
    }

    /**
     * Generates a fresh random Base32 secret suitable for TOTP.
     */
    public static String generateSecret() {
        byte[] bytes = new byte[20];
        new java.security.SecureRandom().nextBytes(bytes);
        return encodeBase32(bytes);
    }

    /**
     * Alias used by the MFA service: builds an otpauth URI from a secret,
     * issuer and account name.
     */
    public static String buildOtpAuthUri(String base32Secret, String issuer, String account) {
        return generateTOTPUri(issuer, account, base32Secret);
    }
}