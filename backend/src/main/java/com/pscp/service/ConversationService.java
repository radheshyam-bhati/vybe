package com.pscp.service;

import com.pscp.dto.ConversationCreateRequest;
import com.pscp.entity.Conversation;
import com.pscp.entity.ConversationMember;
import com.pscp.repository.ConversationMemberRepository;
import com.pscp.repository.ConversationRepository;
import org.springframework.stereotype.Service;
import org.springframework.transaction.annotation.Transactional;

import java.util.List;
import java.util.Optional;
import java.util.UUID;

@Service
@Transactional
public class ConversationService {

    private final ConversationRepository conversationRepository;
    private final ConversationMemberRepository memberRepository;

    public ConversationService(ConversationRepository conversationRepository,
                               ConversationMemberRepository memberRepository) {
        this.conversationRepository = conversationRepository;
        this.memberRepository = memberRepository;
    }

    public Conversation createDmConversation(ConversationCreateRequest request, UUID currentUserId) {
        UUID otherUserId = request.getUserId();
        
        // Check if DM already exists
        Optional<Conversation> existing = conversationRepository.findDmBetweenUsers(currentUserId, otherUserId);
        if (existing.isPresent()) {
            return existing.get();
        }

        // Create new DM conversation
        Conversation conversation = new Conversation();
        conversation.setDm(true);
        conversation.setGroup(false);
        conversation.setCreatedBy(currentUserId);

        conversation = conversationRepository.save(conversation);

        // Add both users as members
        ConversationMember member1 = new ConversationMember();
        member1.setConversationId(conversation.getId());
        member1.setUserId(currentUserId);
        member1.setRole("ADMIN");
        memberRepository.save(member1);

        ConversationMember member2 = new ConversationMember();
        member2.setConversationId(conversation.getId());
        member2.setUserId(request.getUserId());
        member2.setRole("MEMBER");
        memberRepository.save(member2);

        return conversation;
    }

    public Conversation createGroupConversation(ConversationCreateRequest request, UUID creatorId) {
        Conversation conversation = new Conversation();
        conversation.setDm(false);
        conversation.setGroup(true);
        conversation.setName(request.getName());
        conversation.setCreatedBy(request.getCreatorId());

        conversation = conversationRepository.save(conversation);

        // Add creator as admin
        ConversationMember creatorMember = new ConversationMember();
        creatorMember.setConversationId(conversation.getId());
        creatorMember.setUserId(creatorId);
        creatorMember.setRole("ADMIN");
        memberRepository.save(creatorMember);

        // Add other members
        if (request.getUserIds() != null) {
            for (UUID userId : request.getUserIds()) {
                if (!userId.equals(creatorId)) {
                    ConversationMember member = new ConversationMember();
                    member.setConversationId(conversation.getId());
                    member.setUserId(userId);
                    member.setRole("MEMBER");
                    memberRepository.save(member);
                }
            }
        }

        return conversation;
    }

    public List<Conversation> getUserConversations(UUID userId) {
        return conversationRepository.findByUserId(userId);
    }

    public Optional<Conversation> getConversation(UUID conversationId) {
        return conversationRepository.findById(conversationId);
    }

    @Transactional
    public void addMember(UUID conversationId, UUID userId, UUID adderId) {
        ConversationMember member = new ConversationMember();
        member.setConversationId(conversationId);
        member.setUserId(userId);
        member.setRole("MEMBER");
        memberRepository.save(member);
    }

    @Transactional
    public void removeMember(UUID conversationId, UUID userId, UUID removerId) {
        memberRepository.deleteByConversationIdAndUserId(conversationId, userId);
    }

    @SuppressWarnings("null")
    public List<UUID> getMemberIds(UUID conversationId) {
        return memberRepository.findByConversationId(conversationId)
                .stream()
                .map(ConversationMember::getUserId)
                .toList();
    }
}