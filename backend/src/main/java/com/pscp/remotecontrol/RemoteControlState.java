package com.pscp.remotecontrol;

public final class RemoteControlState {

    public enum Status {
        IDLE,
        REQUESTED,
        GRANTED,
        ENDED
    }

    public enum EndReason {
        DENIED("denied"),
        REQUEST_TIMEOUT("request_timeout"),
        REVOKED_BY_HOST("revoked_by_host"),
        RELEASED_BY_CONTROLLER("released_by_controller"),
        SHARE_STOPPED("share_stopped"),
        SHARE_RESTARTED("share_restarted"),
        CALL_ENDED("call_ended"),
        CONNECTION_LOST("connection_lost"),
        HOST_LEFT("host_left"),
        CONTROLLER_LEFT("controller_left"),
        KILL_SWITCH("kill_switch"),
        GRANT_EXPIRED("grant_expired"),
        RATE_LIMIT_ABUSE("rate_limit_abuse"),
        ERROR("error");

        private final String code;

        EndReason(String code) {
            this.code = code;
        }

        public String code() {
            return code;
        }
    }

    private RemoteControlState() {}
}
