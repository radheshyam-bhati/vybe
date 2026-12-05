-- Vybe Database Schema Migration
-- Version: 3
-- Description: Add nickname column to friendships table

ALTER TABLE friendships
    ADD COLUMN IF NOT EXISTS nickname VARCHAR(50);
