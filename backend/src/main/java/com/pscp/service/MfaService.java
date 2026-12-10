package com.pscp.service;

import com.google.zxing.BarcodeFormat;
import com.google.zxing.client.j2se.MatrixToImageWriter;
import com.google.zxing.common.BitMatrix;
import com.google.zxing.qrcode.QRCodeWriter;
import com.pscp.entity.BackupCode;
import com.pscp.entity.Device;
import com.pscp.entity.MfaTrustedDevice;
import com.pscp.entity.User;
import com.pscp.repository.BackupCodeRepository;
import com.pscp.repository.MfaTrustedDeviceRepository;
import com.pscp.repository.UserRepository;
import com.pscp.util.MfaUtil;
import org.slf4j.Logger;
import org.slf4j.LoggerFactory;
import org.springframework.beans.factory.annotation.Value;
import org.springframework.stereotype.Service;
import org.springframework.transaction.annotation.Transactional;

import java.io.ByteArrayOutputStream;
import java.security.SecureRandom;
import java.time.Duration;
import java.time.Instant;
import java.util.*;

@Service
public class MfaService {

    private static final Logger log = LoggerFactory.getLogger(MfaService.class);
    private static final int BACKUP_CODE_COUNT = 10;
    private static final int BACKUP_CODE_LENGTH = 10;
    private static final int QR_CODE_SIZE = 256;
    private static final int TRUST_DEVICE_DAYS = 30;

    private final UserRepository userRepository;
    private final BackupCodeRepository backupCodeRepository;
    private final MfaTrustedDeviceRepository mfaTrustedDeviceRepository;
    private final RedisCacheService redisCacheService;

    private final String mfaIssuer;

    public MfaService(UserRepository userRepository,
                      BackupCodeRepository backupCodeRepository,
                      MfaTrustedDeviceRepository mfaTrustedDeviceRepository,
                      RedisCacheService redisCacheService,
                      @Value("${vybe.mfa.issuer:Vybe}") String mfaIssuer) {
        this.userRepository = userRepository;
        this.backupCodeRepository = backupCodeRepository;
        this.mfaTrustedDeviceRepository = mfaTrustedDeviceRepository;
        this.redisCacheService = redisCacheService;
        this.mfaIssuer = mfaIssuer;
    }

    public record SetupData(String secret, String qrCodeUri, String qrCodeBase64) {}

    public SetupData generateSetup(User user) {
        String secret = MfaUtil.generateSecret();
        String uri = MfaUtil.buildOtpAuthUri(secret, mfaIssuer, user.getEmail());
        String qrBase64 = generateQrCodeBase64(uri);
        return new SetupData(secret, uri, qrBase64);
    }

    @Transactional
    public boolean enableMfa(User user, String secret, String code) {
        if (!MfaUtil.verifyTOTP(secret, code)) {
            return false;
        }
        user.setMfaSecret(secret);
        user.setMfaEnabled(true);
        userRepository.save(user);
        return true;
    }

    @Transactional
    public void disableMfa(User user) {
        user.setMfaSecret(null);
        user.setMfaEnabled(false);
        userRepository.save(user);
        backupCodeRepository.findByUserIdAndUsedFalse(user.getId())
                .forEach(bc -> {
                    bc.setUsed(true);
                    bc.setUsedAt(Instant.now());
                    backupCodeRepository.save(bc);
                });
    }

    public boolean verifyCode(User user, String code) {
        if (user.getMfaSecret() == null) {
            return false;
        }
        return MfaUtil.verifyTOTP(user.getMfaSecret(), code);
    }

    public boolean verifyCodeRaw(String secret, String code) {
        return MfaUtil.verifyTOTP(secret, code);
    }

    @Transactional
    public List<String> generateBackupCodes(User user) {
        backupCodeRepository.findByUserIdAndUsedFalse(user.getId())
                .forEach(bc -> {
                    bc.setUsed(true);
                    bc.setUsedAt(Instant.now());
                    backupCodeRepository.save(bc);
                });

        List<String> rawCodes = new ArrayList<>();
        SecureRandom random = new SecureRandom();

        for (int i = 0; i < BACKUP_CODE_COUNT; i++) {
            byte[] codeBytes = new byte[BACKUP_CODE_LENGTH / 2];
            random.nextBytes(codeBytes);
            String rawCode = Base64.getUrlEncoder().withoutPadding().encodeToString(codeBytes)
                    .substring(0, BACKUP_CODE_LENGTH)
                    .toUpperCase();

            BackupCode bc = new BackupCode();
            bc.setUser(user);
            bc.setCodeHash(hashBackupCode(rawCode));
            backupCodeRepository.save(bc);
            rawCodes.add(rawCode);
        }

        return rawCodes;
    }

    public boolean verifyBackupCode(User user, String code) {
        String codeHash = hashBackupCode(code.toUpperCase());
        List<BackupCode> codes = backupCodeRepository.findByUserIdAndUsedFalse(user.getId());
        for (BackupCode bc : codes) {
            if (bc.getCodeHash().equals(codeHash)) {
                bc.setUsed(true);
                bc.setUsedAt(Instant.now());
                backupCodeRepository.save(bc);
                return true;
            }
        }
        return false;
    }

    public long getRemainingBackupCodes(UUID userId) {
        return backupCodeRepository.countByUserIdAndUsedFalse(userId);
    }

    public boolean isDeviceTrusted(User user, Device device) {
        return mfaTrustedDeviceRepository.findByUserIdAndDeviceId(user.getId(), device.getId())
                .filter(td -> td.getTrustedUntil().isAfter(Instant.now()))
                .isPresent();
    }

    @Transactional
    public void trustDevice(User user, Device device) {
        MfaTrustedDevice td = mfaTrustedDeviceRepository
                .findByUserIdAndDeviceId(user.getId(), device.getId())
                .orElseGet(() -> {
                    MfaTrustedDevice newTd = new MfaTrustedDevice();
                    newTd.setUser(user);
                    newTd.setDevice(device);
                    return newTd;
                });
        td.setTrustedUntil(Instant.now().plus(Duration.ofDays(TRUST_DEVICE_DAYS)));
        mfaTrustedDeviceRepository.save(td);
    }

    @Transactional
    public void untrustDevice(User user, Device device) {
        mfaTrustedDeviceRepository.findByUserIdAndDeviceId(user.getId(), device.getId())
                .ifPresent(mfaTrustedDeviceRepository::delete);
    }

    private String generateQrCodeBase64(String uri) {
        try {
            QRCodeWriter writer = new QRCodeWriter();
            BitMatrix matrix = writer.encode(uri, BarcodeFormat.QR_CODE, QR_CODE_SIZE, QR_CODE_SIZE);
            ByteArrayOutputStream baos = new ByteArrayOutputStream();
            MatrixToImageWriter.writeToStream(matrix, "PNG", baos);
            return Base64.getEncoder().encodeToString(baos.toByteArray());
        } catch (Exception e) {
            log.warn("Failed to generate QR code: {}", e.getMessage());
            return null;
        }
    }

    public String createMfaToken(UUID userId, UUID deviceId) {
        byte[] tokenBytes = new byte[32];
        new SecureRandom().nextBytes(tokenBytes);
        String token = Base64.getUrlEncoder().withoutPadding().encodeToString(tokenBytes);
        String payload = userId.toString() + ":" + deviceId.toString();
        redisCacheService.put("mfa:token:" + token, payload, Duration.ofMinutes(5));
        return token;
    }

    public record MfaTokenData(UUID userId, UUID deviceId) {}

    public Optional<MfaTokenData> validateMfaToken(String token) {
        String key = "mfa:token:" + token;
        Optional<String> value = redisCacheService.get(key, String.class);
        if (value.isEmpty()) return Optional.empty();
        redisCacheService.evict(key);
        String[] parts = value.get().split(":", 2);
        if (parts.length != 2) return Optional.empty();
        try {
            return Optional.of(new MfaTokenData(
                    UUID.fromString(parts[0]),
                    UUID.fromString(parts[1])));
        } catch (IllegalArgumentException e) {
            return Optional.empty();
        }
    }

    private String hashBackupCode(String code) {
        try {
            java.security.MessageDigest md = java.security.MessageDigest.getInstance("SHA-256");
            byte[] hash = md.digest(code.getBytes(java.nio.charset.StandardCharsets.UTF_8));
            return java.util.HexFormat.of().formatHex(hash);
        } catch (Exception e) {
            throw new RuntimeException("Failed to hash backup code", e);
        }
    }
}
