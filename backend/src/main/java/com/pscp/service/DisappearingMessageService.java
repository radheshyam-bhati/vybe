package com.pscp.service;

import com.pscp.repository.ConversationRepository;
import jakarta.persistence.EntityManager;
import jakarta.persistence.PersistenceContext;
import jakarta.transaction.Transactional;
import org.slf4j.Logger;
import org.slf4j.LoggerFactory;
import org.springframework.scheduling.annotation.Scheduled;
import org.springframework.stereotype.Service;

@Service
public class DisappearingMessageService {

    private static final Logger log = LoggerFactory.getLogger(DisappearingMessageService.class);

    private final ConversationRepository conversationRepository;

    @PersistenceContext
    private EntityManager entityManager;

    public DisappearingMessageService(ConversationRepository conversationRepository) {
        this.conversationRepository = conversationRepository;
    }

    @Scheduled(fixedRate = 300000)
    @Transactional
    public void deleteExpiredMessages() {
        long activeTimers = conversationRepository.countByDisappearTimerGreaterThan(0);
        if (activeTimers == 0) return;

        int deleted = entityManager.createNativeQuery(
                "DELETE FROM messages m USING conversations c " +
                "WHERE m.conversation_id = c.id " +
                "AND c.disappear_timer > 0 " +
                "AND m.created_at < NOW() - (c.disappear_timer * INTERVAL '1 second')"
        ).executeUpdate();

        if (deleted > 0) {
            int orphaned = entityManager.createNativeQuery(
                    "DELETE FROM message_attachments WHERE message_id IS NULL " +
                    "AND uploaded_at < NOW() - INTERVAL '1 hour'"
            ).executeUpdate();
            log.info("Deleted {} expired messages and {} orphaned attachments", deleted, orphaned);
        }
    }
}
