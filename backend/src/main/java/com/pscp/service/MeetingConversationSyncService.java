package com.pscp.service;

import com.pscp.entity.Conversation;
import com.pscp.entity.ConversationMember;
import com.pscp.entity.Meeting;
import com.pscp.entity.MeetingParticipant;
import com.pscp.entity.Message;
import com.pscp.entity.User;
import com.pscp.repository.ConversationMemberRepository;
import com.pscp.repository.ConversationRepository;
import com.pscp.repository.MeetingParticipantRepository;
import com.pscp.repository.MeetingRepository;
import com.pscp.repository.MessageRepository;
import com.pscp.repository.UserRepository;
import org.springframework.stereotype.Service;
import org.springframework.transaction.annotation.Transactional;

import java.time.ZoneOffset;
import java.time.format.DateTimeFormatter;
import java.util.List;
import java.util.Objects;
import java.util.Optional;
import java.util.UUID;

/**
 * Synchronizes authenticated meeting participants with persistent Vybe Chat
 * conversations:
 * - 2 authenticated participants -> reuse or create their 1:1 DM conversation.
 * - 3+ authenticated participants -> reuse or create a group conversation
 *   linked to the meeting.
 * Guests are never added to account-based conversations.
 */
@Service
public class MeetingConversationSyncService {

    private static final DateTimeFormatter DATE_FMT =
            DateTimeFormatter.ofPattern("MMM d, yyyy").withZone(ZoneOffset.UTC);

    private final MeetingParticipantRepository participantRepository;
    private final MeetingRepository meetingRepository;
    private final ConversationRepository conversationRepository;
    private final ConversationMemberRepository memberRepository;
    private final UserRepository userRepository;
    private final MessageRepository messageRepository;

    public MeetingConversationSyncService(
            MeetingParticipantRepository participantRepository,
            MeetingRepository meetingRepository,
            ConversationRepository conversationRepository,
            ConversationMemberRepository memberRepository,
            UserRepository userRepository,
            MessageRepository messageRepository) {
        this.participantRepository = participantRepository;
        this.meetingRepository = meetingRepository;
        this.conversationRepository = conversationRepository;
        this.memberRepository = memberRepository;
        this.userRepository = userRepository;
        this.messageRepository = messageRepository;
    }

    @Transactional
    public Optional<Conversation> syncAuthenticatedParticipants(Meeting meeting) {
        List<UUID> authUserIds = participantRepository.findByMeetingIdOrderByJoinedAtAsc(meeting.getId())
                .stream()
                .filter(p -> !p.isGuest() && p.getUserId() != null)
                .map(MeetingParticipant::getUserId)
                .distinct()
                .toList();

        if (authUserIds.size() < 2) {
            if (meeting.getConversationId() != null) {
                return conversationRepository.findById(meeting.getConversationId());
            }
            return Optional.empty();
        }

        if (authUserIds.size() == 2) {
            // If the meeting already has a dedicated group conversation, keep using it
            Optional<Conversation> existingGroup = conversationRepository.findByMeetingId(meeting.getId());
            if (existingGroup.isPresent()) {
                ensureMembers(existingGroup.get(), authUserIds, meeting.getCreatorId());
                return existingGroup;
            }
            UUID u1 = authUserIds.get(0);
            UUID u2 = authUserIds.get(1);
            Conversation dm = conversationRepository.findDmBetweenUsers(u1, u2)
                    .orElseGet(() -> createDmConversation(u1, u2, meeting.getCreatorId()));
            if (!Objects.equals(meeting.getConversationId(), dm.getId())) {
                meeting.setConversationId(dm.getId());
                meetingRepository.save(meeting);
            }
            return Optional.of(dm);
        }

        // 3+ authenticated users: reuse or create a group conversation for this meeting
        Conversation group = conversationRepository.findByMeetingId(meeting.getId())
                .orElseGet(() -> createGroupConversation(meeting));
        ensureMembers(group, authUserIds, meeting.getCreatorId());
        if (!Objects.equals(meeting.getConversationId(), group.getId())) {
            meeting.setConversationId(group.getId());
            meetingRepository.save(meeting);
        }
        return Optional.of(group);
    }

    @Transactional
    public void syncMeetingMessageToConversation(Meeting meeting, User sender, String content) {
        if (sender == null || content == null || content.isBlank()) return;
        Optional<Conversation> convOpt = syncAuthenticatedParticipants(meeting);
        if (convOpt.isEmpty() && meeting.getConversationId() != null) {
            convOpt = conversationRepository.findById(meeting.getConversationId());
        }
        if (convOpt.isEmpty()) return;

        Conversation conv = convOpt.get();
        if (memberRepository.findByConversationIdAndUserId(conv.getId(), sender.getId()).isEmpty()) {
            return;
        }
        Message msg = new Message();
        msg.setConversation(conv);
        msg.setSender(sender);
        msg.setMessageType("text");
        msg.setEncryptedPayload(content);
        messageRepository.save(msg);
    }

    private Conversation createDmConversation(UUID u1, UUID u2, UUID creatorId) {
        Conversation conv = new Conversation();
        conv.setDm(true);
        conv.setGroup(false);
        conv.setCreatedBy(creatorId);
        conv = conversationRepository.save(conv);
        ensureMembers(conv, List.of(u1, u2), creatorId);
        return conv;
    }

    private Conversation createGroupConversation(Meeting meeting) {
        String title = (meeting.getTitle() != null && !meeting.getTitle().isBlank())
                ? meeting.getTitle().trim()
                : "Meeting – " + DATE_FMT.format(meeting.getStartTime() != null ? meeting.getStartTime() : java.time.Instant.now());
        if (title.length() > 100) title = title.substring(0, 100);

        Conversation group = new Conversation();
        group.setName(title);
        group.setGroup(true);
        group.setDm(false);
        group.setMeetingId(meeting.getId());
        group.setCreatedBy(meeting.getCreatorId());
        return conversationRepository.save(group);
    }

    private void ensureMembers(Conversation conv, List<UUID> userIds, UUID creatorId) {
        for (UUID uid : userIds) {
            if (memberRepository.findByConversationIdAndUserId(conv.getId(), uid).isEmpty()) {
                userRepository.findById(uid).ifPresent(user -> {
                    ConversationMember cm = new ConversationMember();
                    cm.setConversation(conv);
                    cm.setUser(user);
                    cm.setRole(uid.equals(creatorId) ? "ADMIN" : "MEMBER");
                    memberRepository.save(cm);
                });
            }
        }
    }
}
