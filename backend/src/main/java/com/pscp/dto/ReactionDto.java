package com.pscp.dto;

public class ReactionDto {

    private String reaction;

    public ReactionDto() {}

    public ReactionDto(String reaction) {
        this.reaction = reaction;
    }

    public String getReaction() { return reaction; }
    public void setReaction(String reaction) { this.reaction = reaction; }
}
