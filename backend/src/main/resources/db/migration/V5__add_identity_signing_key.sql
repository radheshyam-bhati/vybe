-- Vybe Database Schema Migration
-- Version: 5
-- Description: Add identity_signing_public_key column to user_keys table
-- ECDH keys cannot be used for ECDSA signing in Web Crypto API, so we store
-- a separate ECDSA P-256 signing key alongside the ECDH identity key.

ALTER TABLE user_keys
    ADD COLUMN IF NOT EXISTS identity_signing_public_key TEXT;
