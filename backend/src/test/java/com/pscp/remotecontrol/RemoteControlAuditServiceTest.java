package com.pscp.remotecontrol;

import org.junit.jupiter.api.Test;
import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.boot.test.context.SpringBootTest;
import org.springframework.test.context.ActiveProfiles;
import org.springframework.transaction.annotation.Transactional;

import java.util.List;

import static org.junit.jupiter.api.Assertions.assertEquals;
import static org.junit.jupiter.api.Assertions.assertNotNull;
import static org.junit.jupiter.api.Assertions.assertTrue;

@SpringBootTest
@ActiveProfiles("test")
@Transactional
class RemoteControlAuditServiceTest {

    @Autowired
    private RemoteControlAuditService auditService;

    @Autowired
    private RemoteControlAuditLogRepository auditLogRepository;

    @Test
    void recordsPersistedHashChainedAuditEntriesAndVerifiesChain() {
        RemoteControlAuditService.AuditEntry first = auditService.record(
                "rc.request",
                "call-1",
                "share-1",
                "session-1",
                "user-a",
                "127.0.0.1",
                "requested",
                "Initial control request"
        );

        RemoteControlAuditService.AuditEntry second = auditService.record(
                "rc.grant",
                "call-1",
                "share-1",
                "session-1",
                "user-b",
                "127.0.0.1",
                "granted",
                "Host granted control"
        );

        assertNotNull(first);
        assertNotNull(second);
        assertEquals(first.hash(), second.prevHash());

        List<RemoteControlAuditLog> persisted = auditLogRepository.findAllByOrderBySeqAsc();
        assertTrue(persisted.size() >= 2);
        assertTrue(persisted.stream().anyMatch(row -> row.getSeq() == first.seq() && row.getHash().equals(first.hash())));
        assertTrue(persisted.stream().anyMatch(row -> row.getSeq() == second.seq() && row.getHash().equals(second.hash())));
        assertTrue(auditService.verifyChain());
    }
}
