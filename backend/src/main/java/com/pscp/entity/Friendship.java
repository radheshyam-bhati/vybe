package com.pscp.entity;

import jakarta.persistence.*;
import java.time.Instant;
import java.util.UUID;

@Entity
@Table(name = "friendships")
public class Friendship {

    @Id
    @GeneratedValue(strategy = GenerationType.UUID)
    private UUID id;

    @ManyToOne(fetch = FetchType.LAZY)
    @JoinColumn(name = "user_id", nullable = false)
    private User user;

    @ManyToOne(fetch = FetchType.LAZY)
    @JoinColumn(name = "friend_id", nullable = false)
    private User friend;

    @Column(length = 50)
    private String nickname;

    @Column(nullable = false, updatable = false)
    private Instant createdAt;

    @PrePersist
    protected void onCreate() {
        createdAt = Instant.now();
    }

    public UUID getId() { return id; }
    public void setId(UUID id) { this.id = id; }
    public User getUser() { return user; }
    public void setUser(User user) { this.user = user; }
    public User getFriend() { return friend; }
    public void setFriend(User friend) { this.friend = friend; }
    public String getNickname() { return nickname; }
    public void setNickname(String nickname) { this.nickname = nickname; }
    public Instant getCreatedAt() { return createdAt; }
    public void setCreatedAt(Instant createdAt) { this.createdAt = createdAt; }

    // Aliases used by the newer service layer (user1 == user, user2 == friend).
    public UUID getUser1Id() { return user != null ? user.getId() : null; }
    public void setUser1Id(UUID user1Id) {
        if (user1Id == null) { this.user = null; return; }
        User u = new User();
        u.setId(user1Id);
        this.user = u;
    }
    public UUID getUser2Id() { return friend != null ? friend.getId() : null; }
    public void setUser2Id(UUID user2Id) {
        if (user2Id == null) { this.friend = null; return; }
        User u = new User();
        u.setId(user2Id);
        this.friend = u;
    }
}
