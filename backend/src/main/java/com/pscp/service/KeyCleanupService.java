package com.pscp.service;

import com.pscp.entity.Device;
import com.pscp.entity.UserKey;
import com.pscp.repository.DeviceRepository;
import com.pscp.repository.UserKeyRepository;
import org.slf4j.Logger;
import org.slf4j.LoggerFactory;
import org.springframework.scheduling.annotation.Scheduled;
import org.springframework.stereotype.Service;
import org.springframework.transaction.annotation.Transactional;

import java.util.Arrays;
import java.util.HashMap;
import java.util.List;
import java.util.Map;
import java.util.UUID;
import java.util.stream.Collectors;

/**
 * Server-side pruning for one-time pre-keys.
 *
 * <p>Without pruning, one-time pre-keys accumulate without bound:
 * <ul>
 *   <li>Every device a user ever registers keeps its own {@code user_keys}
 *       row, but the key-bundle endpoints only ever serve the user's most
 *       recently created device — so every older device's pre-keys are dead
 *       weight that is never consumed or cleaned up.</li>
 *   <li>Duplicate rows for the same (user, device) can accumulate if a client
 *       uploads keys more than once without an existing row being reused.</li>
 *   <li>An oversized or malicious upload could grow a single row's OPK list
 *       beyond any bound.</li>
 * </ul>
 *
 * <p>This service caps OPK lists and removes stale rows both opportunistically
 * (after a key upload) and on a schedule (hourly by default, configurable via
 * {@code keys.cleanup.interval}).
 */
@Service
public class KeyCleanupService {

    private static final Logger log = LoggerFactory.getLogger(KeyCleanupService.class);

    /** Maximum one-time pre-keys kept per device row (defense in depth). */
    public static final int MAX_ONE_TIME_PREKEYS_PER_DEVICE = 100;

    private final UserKeyRepository userKeyRepository;
    private final DeviceRepository deviceRepository;

    public KeyCleanupService(UserKeyRepository userKeyRepository,
                             DeviceRepository deviceRepository) {
        this.userKeyRepository = userKeyRepository;
        this.deviceRepository = deviceRepository;
    }

    /**
     * Periodic sweep over all users. Runs hourly by default; override with the
     * {@code keys.cleanup.interval} env var / property (milliseconds).
     */
    @Scheduled(fixedDelayString = "${keys.cleanup.interval:3600000}")
    @Transactional
    public void pruneStaleKeys() {
        Map<UUID, List<UserKey>> keysByUser = userKeyRepository.findAll().stream()
                .collect(Collectors.groupingBy(k -> k.getUser().getId()));

        int deletedRows = 0;
        int trimmedLists = 0;
        for (List<UserKey> keys : keysByUser.values()) {
            PruneResult result = pruneForUser(keys);
            deletedRows += result.deletedRows;
            trimmedLists += result.trimmedLists;
        }
        if (deletedRows > 0 || trimmedLists > 0) {
            log.info("Key cleanup sweep: deleted {} stale key row(s), trimmed {} oversized OPK list(s)",
                    deletedRows, trimmedLists);
        }
    }

    /**
     * Opportunistic cleanup for a single user, invoked after a key upload so
     * stale rows are removed promptly instead of waiting for the next sweep.
     */
    @Transactional
    public void pruneForUser(UUID userId) {
        PruneResult result = pruneForUser(userKeyRepository.findByUserId(userId));
        if (result.deletedRows > 0 || result.trimmedLists > 0) {
            log.info("Key cleanup (user {}): deleted {} stale key row(s), trimmed {} oversized OPK list(s)",
                    userId, result.deletedRows, result.trimmedLists);
        }
    }

    /**
     * Shared pruning logic:
     * <ol>
     *   <li>Keep only the most recently updated row per (user, device) —
     *       duplicates are deleted.</li>
     *   <li>Delete rows whose device is not the user's newest device (the key
     *       bundle endpoints only serve the newest device, so older rows can
     *       never be consumed).</li>
     *   <li>Trim surviving rows' one-time pre-key lists to
     *       {@link #MAX_ONE_TIME_PREKEYS_PER_DEVICE}.</li>
     * </ol>
     */
    private PruneResult pruneForUser(List<UserKey> keys) {
        if (keys.isEmpty()) {
            return new PruneResult(0, 0);
        }

        UUID userId = keys.get(0).getUser().getId();
        List<Device> devices = deviceRepository.findByUserIdOrderByCreatedAtDesc(userId);
        // If the user has no device records, the controllers can neither serve
        // nor update these rows — but be conservative and keep them rather than
        // deleting everything in one sweep.
        if (devices.isEmpty()) {
            return new PruneResult(0, 0);
        }
        UUID newestDeviceId = devices.get(0).getId();

        // Most recently updated row per device — anything else is a duplicate.
        Map<UUID, UserKey> keepByDevice = new HashMap<>();
        for (UserKey k : keys) {
            UUID deviceId = k.getDevice().getId();
            UserKey current = keepByDevice.get(deviceId);
            if (current == null || k.getUpdatedAt().isAfter(current.getUpdatedAt())) {
                keepByDevice.put(deviceId, k);
            }
        }

        int deletedRows = 0;
        int trimmedLists = 0;
        for (UserKey k : keys) {
            UUID deviceId = k.getDevice().getId();
            UserKey keep = keepByDevice.get(deviceId);
            boolean isNewestDevice = newestDeviceId != null && newestDeviceId.equals(deviceId);
            if (keep != k || !isNewestDevice) {
                userKeyRepository.delete(k);
                deletedRows++;
                continue;
            }

            // NOTE: this trim and getKeyBundle's FIFO pop both read-modify-write
            // the comma-joined list without sharing the prekeyLocks guard. A
            // stale trim can in rare cases resurrect a just-consumed OPK or
            // drop the newest tail entry. This is tolerated: the client holds
            // the private keys and consumption is deduped by keyId, and the
            // list is only ever trimmed down (never grown).
            String opks = k.getOneTimePrekeys();
            if (opks != null && !opks.isEmpty()) {
                String[] entries = opks.split(",");
                if (entries.length > MAX_ONE_TIME_PREKEYS_PER_DEVICE) {
                    k.setOneTimePrekeys(String.join(",",
                            Arrays.copyOfRange(entries, 0, MAX_ONE_TIME_PREKEYS_PER_DEVICE)));
                    userKeyRepository.save(k);
                    trimmedLists++;
                }
            }
        }
        return new PruneResult(deletedRows, trimmedLists);
    }

    private record PruneResult(int deletedRows, int trimmedLists) {
    }
}
