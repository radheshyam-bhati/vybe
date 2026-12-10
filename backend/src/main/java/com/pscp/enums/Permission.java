package com.pscp.enums;

/**
 * Bit-flag permissions. Values are combined into the {@code permissions}
 * bitmask stored on {@link com.pscp.entity.Role}.
 */
public enum Permission {
    READ(1L),
    WRITE(1L << 1),
    MANAGE_MESSAGES(1L << 2),
    MANAGE_ROLES(1L << 3),
    KICK_MEMBERS(1L << 4),
    BAN_MEMBERS(1L << 5),
    ADMIN(1L << 6),
    USER(1L << 7),
    MODERATOR(1L << 8),
    FRIEND(1L << 9),
    BLOCKED(1L << 10);

    private final long bit;

    Permission(long bit) {
        this.bit = bit;
    }

    public long getBit() {
        return bit;
    }

    public static boolean hasPermission(long permissions, Permission required) {
        return required != null && (permissions & required.bit) != 0L;
    }
}
