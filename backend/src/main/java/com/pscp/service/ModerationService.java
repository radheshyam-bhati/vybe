package com.pscp.service;

import com.pscp.entity.Conversation;
import com.pscp.entity.Mute;
import com.pscp.entity.User;
import com.pscp.entity.Warning;
import com.pscp.repository.ConversationRepository;
import com.pscp.repository.MuteRepository;
import com.pscp.repository.UserRepository;
import com.pscp.repository.WarningRepository;
import org.slf4j.Logger;
import org.slf4j.LoggerFactory;
import org.springframework.stereotype.Service;
import org.springframework.transaction.annotation.Transactional;

import java.time.Duration;
import java.time.Instant;
import java.util.List;
import java.util.UUID;

@Service
public class ModerationService {

    private static final Logger log = LoggerFactory.getLogger(ModerationService.class);

    private final MuteRepository muteRepository;
    private final WarningRepository warningRepository;
    private final UserRepository userRepository;
    private final ConversationRepository conversationRepository;

    public ModerationService(MuteRepository muteRepository,
                              WarningRepository warningRepository,
                              UserRepository userRepository,
                              ConversationRepository conversationRepository) {
        this.muteRepository = muteRepository;
        this.warningRepository = warningRepository;
        this.userRepository = userRepository;
        this.conversationRepository = conversationRepository;
    }

    @Transactional
    public Mute muteUser(UUID moderatorId, UUID userId, UUID groupId, String reason, Duration duration) {
        User moderator = userRepository.findById(moderatorId)
                .orElseThrow(() -> new IllegalArgumentException("Moderator not found"));
        User user = userRepository.findById(userId)
                .orElseThrow(() -> new IllegalArgumentException("User not found"));
        Conversation group = conversationRepository.findById(groupId)
                .orElseThrow(() -> new IllegalArgumentException("Group not found"));

        muteRepository.findByUserIdAndGroupId(userId, groupId).ifPresent(muteRepository::delete);

        Mute mute = new Mute();
        mute.setUser(user);
        mute.setGroup(group);
        mute.setModerator(moderator);
        mute.setReason(reason);
        mute.setExpiresAt(Instant.now().plus(duration));
        mute = muteRepository.save(mute);

        log.info("User {} muted in group {} by moderator {} for {}", userId, groupId, moderatorId, duration);
        return mute;
    }

    @Transactional
    public void unmuteUser(UUID moderatorId, UUID userId, UUID groupId) {
        muteRepository.findByUserIdAndGroupId(userId, groupId).ifPresent(mute -> {
            muteRepository.delete(mute);
            log.info("User {} unmuted in group {} by moderator {}", userId, groupId, moderatorId);
        });
    }

    public boolean isMuted(UUID userId, UUID groupId) {
        Instant now = Instant.now();
        List<Mute> activeMutes = muteRepository.findByExpiresAtAfterAndUserIdAndGroupId(now, userId, groupId);
        return !activeMutes.isEmpty();
    }

    @Transactional
    public Warning warnUser(UUID moderatorId, UUID userId, UUID groupId, String reason) {
        User moderator = userRepository.findById(moderatorId)
                .orElseThrow(() -> new IllegalArgumentException("Moderator not found"));
        User user = userRepository.findById(userId)
                .orElseThrow(() -> new IllegalArgumentException("User not found"));

        Warning warning = new Warning();
        warning.setUser(user);
        warning.setModerator(moderator);
        warning.setReason(reason);
        if (groupId != null) {
            Conversation group = conversationRepository.findById(groupId)
                    .orElseThrow(() -> new IllegalArgumentException("Group not found"));
            warning.setGroup(group);
        }
        warning = warningRepository.save(warning);

        log.info("User {} warned by moderator {} in group {}: {}", userId, moderatorId, groupId, reason);
        return warning;
    }

    public List<Mute> getMutes(UUID groupId) {
        return muteRepository.findByGroupIdOrderByCreatedAtDesc(groupId);
    }

    public List<Warning> getWarnings(UUID userId, UUID groupId) {
        if (groupId != null) {
            return warningRepository.findByUserIdAndGroupIdOrderByCreatedAtDesc(userId, groupId);
        }
        return warningRepository.findByUserIdOrderByCreatedAtDesc(userId);
    }
}
