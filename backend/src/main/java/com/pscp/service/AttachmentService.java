package com.pscp.service;

import com.pscp.entity.MessageAttachment;
import com.pscp.entity.User;
import com.pscp.repository.MessageAttachmentRepository;
import jakarta.annotation.PostConstruct;
import org.slf4j.Logger;
import org.slf4j.LoggerFactory;
import org.springframework.beans.factory.annotation.Value;
import org.springframework.stereotype.Service;
import org.springframework.transaction.annotation.Transactional;

import java.io.IOException;
import java.io.InputStream;
import java.io.OutputStream;
import java.nio.file.Files;
import java.nio.file.Path;
import java.nio.file.StandardCopyOption;
import java.security.MessageDigest;
import java.util.HexFormat;
import java.util.List;
import java.util.Optional;
import java.util.UUID;

@Service
public class AttachmentService {

    private static final Logger log = LoggerFactory.getLogger(AttachmentService.class);
    private static final long MAX_FILE_SIZE = 50 * 1024 * 1024;

    private final MessageAttachmentRepository attachmentRepository;
    private final ClamAvScanner clamAvScanner;

    @Value("${vybe.file.storage:./uploads}")
    private String storageDir;

    @Value("${vybe.clamav.quarantine-dir:./quarantine}")
    private String quarantineDir;

    public AttachmentService(MessageAttachmentRepository attachmentRepository,
                              ClamAvScanner clamAvScanner) {
        this.attachmentRepository = attachmentRepository;
        this.clamAvScanner = clamAvScanner;
    }

    @PostConstruct
    public void init() {
        try {
            Files.createDirectories(Path.of(storageDir));
            Files.createDirectories(Path.of(quarantineDir));
        } catch (IOException e) {
            log.warn("Could not create directories: {}", e.getMessage());
        }
    }

    @Transactional
    public MessageAttachment uploadAttachment(InputStream inputStream, long fileSize,
                                               String fileName, String mimeType,
                                               User owner, UUID messageId) {
        if (fileSize > MAX_FILE_SIZE) {
            throw new IllegalArgumentException("File exceeds maximum size");
        }

        Path tempPath = null;
        try {
            tempPath = Files.createTempFile("upload-", ".tmp");
            try (OutputStream os = Files.newOutputStream(tempPath)) {
                inputStream.transferTo(os);
            }

            if (clamAvScanner.isAvailable()) {
                try (InputStream scanStream = Files.newInputStream(tempPath)) {
                    ClamAvScanner.ScanResult result = clamAvScanner.scan(scanStream, fileName);
                    if (result.infected()) {
                        moveToQuarantine(tempPath, fileName);
                        log.warn("Infected file rejected: '{}' - {}", fileName, result.details());
                        throw new SecurityException("File rejected: virus detected (" + result.details() + ")");
                    }
                    if (result.error()) {
                        log.warn("Virus scan failed for '{}', file stored without scanning: {}",
                                fileName, result.details());
                    }
                }
            }

            String fileId = UUID.randomUUID().toString();
            String extension = "";
            if (fileName != null && fileName.contains(".")) {
                extension = fileName.substring(fileName.lastIndexOf("."));
            }
            String storedName = fileId + extension;
            Path targetPath = Path.of(storageDir, storedName);

            Files.move(tempPath, targetPath, StandardCopyOption.REPLACE_EXISTING);
            tempPath = null;

            String checksum;
            try (InputStream is = Files.newInputStream(targetPath)) {
                MessageDigest md = MessageDigest.getInstance("SHA-256");
                byte[] buffer = new byte[8192];
                int read;
                while ((read = is.read(buffer)) != -1) {
                    md.update(buffer, 0, read);
                }
                checksum = HexFormat.of().formatHex(md.digest());
            } catch (Exception e) {
                throw new RuntimeException("Failed to compute checksum", e);
            }

            MessageAttachment attachment = new MessageAttachment();
            attachment.setOwner(owner);
            attachment.setEncryptedFilename(fileName);
            attachment.setMimeType(mimeType);
            attachment.setFileSize(fileSize);
            attachment.setChecksum(checksum);
            attachment.setStorageUrl(storedName);
            attachment = attachmentRepository.save(attachment);

            log.info("Attachment uploaded: {} ({} bytes)", fileName, fileSize);
            return attachment;
        } catch (SecurityException e) {
            throw e;
        } catch (IOException e) {
            throw new RuntimeException("Failed to store file", e);
        } finally {
            if (tempPath != null) {
                try {
                    Files.deleteIfExists(tempPath);
                } catch (IOException e) {
                    log.warn("Failed to clean up temp file: {}", tempPath);
                }
            }
        }
    }

    private void moveToQuarantine(Path filePath, String fileName) {
        try {
            Files.createDirectories(Path.of(quarantineDir));
            String quarantineName = UUID.randomUUID() + "_" + fileName;
            Path quarantinePath = Path.of(quarantineDir, quarantineName);
            Files.move(filePath, quarantinePath, StandardCopyOption.REPLACE_EXISTING);
            log.warn("Infected file quarantined: {} -> {}", fileName, quarantinePath);
        } catch (IOException e) {
            log.error("Failed to quarantine infected file '{}': {}", fileName, e.getMessage());
        }
    }

    public Optional<MessageAttachment> getAttachment(UUID attachmentId) {
        return attachmentRepository.findById(attachmentId);
    }

    public Path getAttachmentPath(MessageAttachment attachment) {
        return Path.of(storageDir, attachment.getStorageUrl());
    }

    public List<MessageAttachment> getMessageAttachments(UUID messageId) {
        return attachmentRepository.findByMessageId(messageId);
    }

    @Transactional
    public void deleteAttachment(UUID attachmentId) {
        attachmentRepository.findById(attachmentId).ifPresent(attachment -> {
            try {
                Files.deleteIfExists(Path.of(storageDir, attachment.getStorageUrl()));
            } catch (IOException e) {
                log.warn("Failed to delete attachment from disk: {}", attachment.getStorageUrl());
            }
            attachmentRepository.delete(attachment);
        });
    }
}
