package com.pscp.service;

import com.pscp.entity.CallSession;
import com.pscp.entity.CallParticipant;
import com.pscp.repository.CallSessionRepository;
import com.pscp.repository.CallParticipantRepository;
import org.springframework.stereotype.Service;
import org.springframework.transaction.annotation.Transactional;

import java.time.Instant;
import java.util.List;
import java.util.Optional;
import java.util.UUID;

@Service
@Transactional
public class CallService {

    private final CallSessionRepository callSessionRepository;
    private final CallParticipantRepository participantRepository;

    public CallService(CallSessionRepository callSessionRepository,
                       CallParticipantRepository participantRepository) {
        this.callSessionRepository = callSessionRepository;
        this.participantRepository = participantRepository;
    }

    public CallSession initiateCall(UUID callerId, UUID conversationId, String callType) {
        CallSession call = new CallSession();
        call.setConversationId(conversationId);
        call.setCallerId(callerId);
        call.setCallType(callType); // "audio", "video"
        call.setStatus("INITIATED");
        call.setStartedAt(java.time.Instant.now());

        CallSession saved = callSessionRepository.save(call);

        // Add caller as participant
        CallParticipant callerParticipant = new CallParticipant();
        callerParticipant.setCallSessionId(saved.getId());
        callerParticipant.setUserId(callerId);
        callerParticipant.setJoinedAt(Instant.now());
        participantRepository.save(callerParticipant);

        // Add other conversation members as participants (they'll be notified)
        // This would be called by the signaling service when they accept

        return saved;
    }

    public Optional<CallSession> getActiveCall(UUID conversationId) {
        return callSessionRepository.findActiveCallByConversation(conversationId);
    }

    public CallSession endCall(UUID callId, UUID userId) {
        CallSession call = callSessionRepository.findById(callId)
                .orElseThrow(() -> new IllegalArgumentException("Call not found"));

        if (call.getStatus().equals("ENDED")) {
            return call;
        }

        call.setStatus("ENDED");
        call.setEndedAt(java.time.Instant.now());
        if (call.getStartedAt() != null) {
            call.setDurationSeconds((int) java.time.Duration.between(call.getStartedAt(), call.getEndedAt()).getSeconds());
        }
        return callSessionRepository.save(call);
    }

    public CallParticipant joinCall(UUID callId, UUID userId) {
        CallSession call = callSessionRepository.findById(callId)
                .orElseThrow(() -> new IllegalArgumentException("Call not found"));

        if (call.getStatus().equals("ENDED")) {
            throw new IllegalArgumentException("Call has ended");
        }

        CallParticipant participant = new CallParticipant();
        participant.setCallSessionId(call.getId());
        participant.setUserId(userId);
        participant.setJoinedAt(java.time.Instant.now());
        return participantRepository.save(participant);
    }

    public void leaveCall(UUID callId, UUID userId) {
        participantRepository.findByCallSessionIdAndUserId(callId, userId)
                .ifPresent(p -> {
                    p.setLeftAt(java.time.Instant.now());
                });
    }

    public void updateParticipantStatus(UUID callId, UUID userId, boolean muted, boolean videoEnabled) {
        var participant = new CallParticipant();
        participant.setCallSessionId(callId);
        participant.setUserId(userId);
        participant.setMuted(muted);
        participant.setVideoEnabled(videoEnabled);
    }

    public List<CallParticipant> getParticipants(UUID callId) {
        return participantRepository.findByCallSessionId(callId);
    }

    public Optional<CallSession> getCallById(UUID callId) {
        return callSessionRepository.findById(callId);
    }
}