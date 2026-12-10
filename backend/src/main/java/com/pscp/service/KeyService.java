package com.pscp.service;

import com.pscp.dto.KeyBundleResponse;
import com.pscp.entity.UserKey;
import com.pscp.repository.UserKeyRepository;
import org.springframework.stereotype.Service;
import org.springframework.transaction.annotation.Transactional;

import java.util.Optional;
import java.util.UUID;

@Service
@Transactional
public class KeyService {

    private final UserKeyRepository userKeyRepository;

    public KeyService(UserKeyRepository userKeyRepository) {
        this.userKeyRepository = userKeyRepository;
    }

    public Optional<UserKey> findByUserId(UUID userId) {
        return userKeyRepository.findByUserId(userId).stream().findFirst();
    }

    public Optional<UserKey> findByUserIdAndDeviceId(UUID userId, UUID deviceId) {
        return userKeyRepository.findByUserIdAndDeviceId(userId, deviceId).stream().findFirst();
    }

    public Optional<UserKey> findByDeviceId(UUID deviceId) {
        return userKeyRepository.findByDeviceId(deviceId);
    }

    public void uploadKeyBundle(UUID userId, UUID deviceId, String identityPublicKey,
                                String signedPrekey, String signedPrekeySignature,
                                String oneTimePrekeys) {
        // Upsert key bundle
    }

    public Optional<KeyBundleResponse> getKeyBundle(UUID userId) {
        return userKeyRepository.findByUserId(userId).stream().findFirst()
                .map(k -> new KeyBundleResponse(
                        k.getIdentityPublicKey(),
                        k.getSignedPrekey(),
                        k.getSignedPrekeySignature(),
                        k.getOneTimePrekeys()
                ));
    }

    public void consumeOneTimePrekey(UUID userId, String keyId) {
        // Mark one-time prekey as consumed
    }
}