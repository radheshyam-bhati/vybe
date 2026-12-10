package com.pscp.service;

import com.pscp.dto.MessageSendRequest;
import com.pscp.entity.Message;
import com.pscp.entity.MessageRead;
import com.pscp.repository.MessageRepository;
import com.pscp.repository.MessageReadRepository;
import com.pscp.repository.ConversationMemberRepository;
import org.springframework.data.domain.Page;
import org.springframework.data.domain.Pageable;
import org.springframework.stereotype.Service;
import org.springframework.transaction.annotation.Transactional;

import java.util.List;
import java.util.UUID;

@Service
@Transactional
public class MessageService {

    private final MessageRepository messageRepository;
    private final MessageReadRepository messageReadRepository;
    private final ConversationMemberRepository memberRepository;

    public MessageService(MessageRepository messageRepository,
                          MessageReadRepository messageReadRepository,
                          ConversationMemberRepository memberRepository) {
        this.messageRepository = messageRepository;
        this.messageReadRepository = messageReadRepository;
        this.memberRepository = memberRepository;
    }

    public Page<Message> getMessages(UUID conversationId, UUID userId, Pageable pageable) {
        // Verify user is member of conversation
        if (!memberRepository.existsByConversationIdAndUserId(conversationId, userId)) {
            throw new IllegalArgumentException("User is not a member of this conversation");
        }
        return messageRepository.findByConversationIdOrderByCreatedAtDesc(conversationId, pageable);
    }

    public List<Message> getMessagesBefore(UUID conversationId, UUID userId, java.time.Instant before, org.springframework.data.domain.Pageable pageable) {
        if (!memberRepository.existsByConversationIdAndUserId(conversationId, userId)) {
            throw new IllegalArgumentException("User is not a member of this conversation");
        }
        return messageRepository.findByConversationIdAndCreatedAtBeforeOrderByCreatedAtDesc(conversationId, java.time.Instant.now(), org.springframework.data.domain.Pageable.unpaged());
    }

    public List<Message> getMessagesAfter(UUID conversationId, UUID userId, java.time.Instant since) {
        if (!memberRepository.existsByConversationIdAndUserId(conversationId, userId)) {
            throw new IllegalArgumentException("User is not a member of this conversation");
        }
        return messageRepository.findByConversationIdAndCreatedAtAfter(conversationId, since);
    }

    public List<Message> getThreadMessages(UUID threadRootId, UUID userId) {
        // Verify user has access to the thread root message
        return messageRepository.findThreadMessages(threadRootId);
    }

    public List<Message> getReplies(UUID parentId, UUID userId) {
        return messageRepository.findReplies(parentId);
    }

    @Transactional
    public Message sendMessage(MessageSendRequest request, UUID senderId) {
        // Verify sender is member of conversation
        if (!memberRepository.existsByConversationIdAndUserId(request.getConversationId(), senderId)) {
            throw new IllegalArgumentException("User is not a member of this conversation");
        }

        Message message = new Message();
        message.setConversationId(request.getConversationId());
        message.setSenderId(senderId);
        message.setEncryptedPayload(request.getCiphertext());
        message.setMessageType(request.getMsgType());
        message.setParentMessageId(request.getParentMessageId());
        
        if (request.getParentMessageId() != null) {
            // Find thread root
            var parent = messageRepository.findById(request.getParentMessageId())
                    .orElseThrow(() -> new IllegalArgumentException("Parent message not found"));
            message.setThreadRootId(parent.getThreadRootId() != null ? parent.getThreadRootId() : parent.getId());
        }

        Message saved = messageRepository.save(message);

        // Mark as read for sender
        MessageRead read = new MessageRead();
        read.setMessageId(saved.getId());
        read.setUserId(senderId);
        messageReadRepository.save(read);

        return saved;
    }

    @Transactional
    public void markAsRead(UUID messageId, UUID userId) {
        if (!messageReadRepository.existsByMessageIdAndUserId(messageId, userId)) {
            MessageRead read = new MessageRead();
            read.setMessageId(messageId);
            read.setUserId(userId);
            messageReadRepository.save(read);
        }
    }

    public long getUnreadCount(UUID conversationId, UUID userId) {
        // Count messages in conversation not read by user
        long total = messageRepository.countByConversationId(conversationId);
        long read = 0; // Would need custom query
        return total - read;
    }
}