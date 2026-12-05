-- Vybe Database Schema Migration
-- Version: 14
-- Description: Allow partial E2EE key uploads.
-- The client uploads identity keys, the signed pre-key, and one-time pre-keys
-- in separate requests over time (KeyController.uploadKeys merges them). The
-- NOT NULL constraints on identity_public_key / signed_prekey /
-- signed_prekey_signature made the first partial insert fail with a 500.

ALTER TABLE user_keys ALTER COLUMN identity_public_key DROP NOT NULL;
ALTER TABLE user_keys ALTER COLUMN signed_prekey DROP NOT NULL;
ALTER TABLE user_keys ALTER COLUMN signed_prekey_signature DROP NOT NULL;
