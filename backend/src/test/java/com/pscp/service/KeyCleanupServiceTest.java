package com.pscp.service;

import com.pscp.entity.Device;
import com.pscp.entity.User;
import com.pscp.entity.UserKey;
import com.pscp.repository.DeviceRepository;
import com.pscp.repository.UserKeyRepository;
import org.junit.jupiter.api.BeforeEach;
import org.junit.jupiter.api.Test;
import org.junit.jupiter.api.extension.ExtendWith;
import org.mockito.ArgumentCaptor;
import org.mockito.Mock;
import org.mockito.junit.jupiter.MockitoExtension;

import java.time.Instant;
import java.util.List;
import java.util.UUID;

import static org.junit.jupiter.api.Assertions.*;
import static org.mockito.ArgumentMatchers.any;
import static org.mockito.Mockito.*;

@ExtendWith(MockitoExtension.class)
class KeyCleanupServiceTest {

    @Mock
    private UserKeyRepository userKeyRepository;
    @Mock
    private DeviceRepository deviceRepository;

    private KeyCleanupService service;

    private final UUID userId = UUID.randomUUID();
    private final UUID newestDeviceId = UUID.randomUUID();
    private final UUID olderDeviceId = UUID.randomUUID();

    private User user;
    private Device newestDevice;
    private Device olderDevice;

    @BeforeEach
    void setUp() {
        service = new KeyCleanupService(userKeyRepository, deviceRepository);
        user = new User();
        user.setId(userId);

        newestDevice = new Device();
        newestDevice.setId(newestDeviceId);
        newestDevice.setUser(user);
        newestDevice.setCreatedAt(Instant.now());

        olderDevice = new Device();
        olderDevice.setId(olderDeviceId);
        olderDevice.setUser(user);
        olderDevice.setCreatedAt(Instant.now().minusSeconds(86400));
    }

    private UserKey keyRow(UUID deviceId, Instant updatedAt, String oneTimePrekeys) {
        UserKey k = new UserKey();
        k.setUser(user);
        k.setDevice(deviceId.equals(newestDeviceId) ? newestDevice : olderDevice);
        k.setOneTimePrekeys(oneTimePrekeys);
        k.setCreatedAt(updatedAt);
        k.setUpdatedAt(updatedAt);
        return k;
    }

    @Test
    void pruneStaleKeys_deletesRowsForNonNewestDevices() {
        UserKey newestRow = keyRow(newestDeviceId, Instant.now(), "k1:pub1,k2:pub2");
        UserKey olderRow = keyRow(olderDeviceId, Instant.now().minusSeconds(3600), "k3:pub3");
        when(userKeyRepository.findAll()).thenReturn(List.of(newestRow, olderRow));
        when(deviceRepository.findByUserIdOrderByCreatedAtDesc(userId))
                .thenReturn(List.of(newestDevice, olderDevice));

        service.pruneStaleKeys();

        verify(userKeyRepository).delete(olderRow);
        verify(userKeyRepository, never()).delete(newestRow);
    }

    @Test
    void pruneStaleKeys_keepsNewestRow_whenMultipleRowsPerDevice() {
        // Two rows for the same (user, newestDevice): the older duplicate must go.
        UserKey newestRow = keyRow(newestDeviceId, Instant.now(), "k1:pub1");
        UserKey duplicateRow = keyRow(newestDeviceId, Instant.now().minusSeconds(600), "k9:pub9");
        when(userKeyRepository.findAll()).thenReturn(List.of(newestRow, duplicateRow));
        when(deviceRepository.findByUserIdOrderByCreatedAtDesc(userId))
                .thenReturn(List.of(newestDevice));

        service.pruneStaleKeys();

        verify(userKeyRepository).delete(duplicateRow);
        verify(userKeyRepository, never()).delete(newestRow);
    }

    @Test
    void pruneStaleKeys_trimsOversizedOpkList() {
        String[] entries = new String[KeyCleanupService.MAX_ONE_TIME_PREKEYS_PER_DEVICE + 25];
        for (int i = 0; i < entries.length; i++) entries[i] = "id" + i + ":pub" + i;
        UserKey newestRow = keyRow(newestDeviceId, Instant.now(), String.join(",", entries));
        when(userKeyRepository.findAll()).thenReturn(List.of(newestRow));
        when(deviceRepository.findByUserIdOrderByCreatedAtDesc(userId))
                .thenReturn(List.of(newestDevice));

        service.pruneStaleKeys();

        ArgumentCaptor<UserKey> captor = ArgumentCaptor.forClass(UserKey.class);
        verify(userKeyRepository).save(captor.capture());
        String saved = captor.getValue().getOneTimePrekeys();
        assertEquals(KeyCleanupService.MAX_ONE_TIME_PREKEYS_PER_DEVICE, saved.split(",").length);
        // First entries preserved (FIFO)
        assertTrue(saved.startsWith("id0:pub0"));
        assertFalse(saved.contains("id100:pub100"));
    }

    @Test
    void pruneStaleKeys_doesNothingWhenOnlyOneCleanRow() {
        UserKey newestRow = keyRow(newestDeviceId, Instant.now(), "k1:pub1,k2:pub2");
        when(userKeyRepository.findAll()).thenReturn(List.of(newestRow));
        when(deviceRepository.findByUserIdOrderByCreatedAtDesc(userId))
                .thenReturn(List.of(newestDevice));

        service.pruneStaleKeys();

        verify(userKeyRepository, never()).delete(any(UserKey.class));
        verify(userKeyRepository, never()).save(any(UserKey.class));
    }

    @Test
    void pruneStaleKeys_keepsRows_whenUserHasNoDevices() {
        // No device records — be conservative and keep everything rather than
        // deleting all key rows in a single sweep.
        UserKey olderRow = keyRow(olderDeviceId, Instant.now(), "k3:pub3");
        when(userKeyRepository.findAll()).thenReturn(List.of(olderRow));
        when(deviceRepository.findByUserIdOrderByCreatedAtDesc(userId)).thenReturn(List.of());

        service.pruneStaleKeys();

        verify(userKeyRepository, never()).delete(any(UserKey.class));
        verify(userKeyRepository, never()).save(any(UserKey.class));
    }

    @Test
    void pruneStaleKeys_deletesOlderRow_whenNewestDeviceHasNoKeyRow() {
        // Newest device registered but hasn't uploaded keys yet; the older
        // device's row is still dead weight (never served) and must be pruned.
        UserKey olderRow = keyRow(olderDeviceId, Instant.now(), "k3:pub3");
        when(userKeyRepository.findAll()).thenReturn(List.of(olderRow));
        when(deviceRepository.findByUserIdOrderByCreatedAtDesc(userId))
                .thenReturn(List.of(newestDevice, olderDevice));

        service.pruneStaleKeys();

        verify(userKeyRepository).delete(olderRow);
    }

    @Test
    void pruneForUser_deletesOlderDeviceRows() {
        UserKey newestRow = keyRow(newestDeviceId, Instant.now(), "k1:pub1");
        UserKey olderRow = keyRow(olderDeviceId, Instant.now(), "k3:pub3");
        when(userKeyRepository.findByUserId(userId)).thenReturn(List.of(newestRow, olderRow));
        when(deviceRepository.findByUserIdOrderByCreatedAtDesc(userId))
                .thenReturn(List.of(newestDevice, olderDevice));

        service.pruneForUser(userId);

        verify(userKeyRepository).delete(olderRow);
        verify(userKeyRepository, never()).delete(newestRow);
    }
}
