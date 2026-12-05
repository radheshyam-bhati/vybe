package com.pscp.controller;

import io.swagger.v3.oas.annotations.tags.Tag;
import com.pscp.entity.MessageAttachment;
import com.pscp.entity.User;
import com.pscp.repository.MessageAttachmentRepository;
import com.pscp.service.UserSessionExtractor;
import jakarta.servlet.http.HttpServletRequest;
import org.springframework.core.io.PathResource;
import org.springframework.core.io.Resource;
import org.springframework.http.HttpHeaders;
import org.springframework.http.MediaType;
import org.springframework.http.ResponseEntity;
import org.springframework.web.bind.annotation.*;
import org.springframework.web.multipart.MultipartFile;

import java.nio.file.Files;
import java.nio.file.Path;
import java.util.Map;
import java.util.UUID;

@Tag(name = "File Attachments", description = "Upload, download, and delete file attachments")
@RestController
@RequestMapping("/api/attachments")
public class AttachmentController {

    private final MessageAttachmentRepository attachmentRepository;
    private final UserSessionExtractor sessionExtractor;

    public AttachmentController(MessageAttachmentRepository attachmentRepository,
            UserSessionExtractor sessionExtractor) {
        this.attachmentRepository = attachmentRepository;
        this.sessionExtractor = sessionExtractor;
    }

    @PostMapping("/upload")
    public ResponseEntity<?> uploadAttachment(@RequestParam("file") MultipartFile file,
            HttpServletRequest request) {
        var userOpt = sessionExtractor.extractUser(request);
        if (userOpt.isEmpty()) {
            return ResponseEntity.status(401).body(Map.of("success", false, "message", "Not authenticated."));
        }

        User user = userOpt.get();

        try {
            var uploadDir = Path.of("uploads", "attachments");
            Files.createDirectories(uploadDir);

            String filename = UUID.randomUUID() + "_" + file.getOriginalFilename();
            Path filePath = uploadDir.resolve(filename);
            Files.write(filePath, file.getBytes());

            MessageAttachment attachment = new MessageAttachment();
            attachment.setOwner(user);
            attachment.setEncryptedFilename(filename);
            attachment.setMimeType(file.getContentType());
            attachment.setFileSize(file.getSize());
            attachment.setStorageUrl(filePath.toString());
            attachment = attachmentRepository.save(attachment);

            return ResponseEntity.ok(Map.of(
                    "success", true,
                    "data", Map.of(
                            "id", attachment.getId().toString(),
                            "fileName", attachment.getEncryptedFilename(),
                            "mimeType", attachment.getMimeType(),
                            "fileSize", attachment.getFileSize(),
                            "uploadedAt", attachment.getUploadedAt().toString())));
        } catch (Exception e) {
            return ResponseEntity.status(400).body(Map.of("success", false, "message", "Upload failed."));
        }
    }

    @GetMapping("/{id}")
    public ResponseEntity<?> downloadAttachment(@PathVariable UUID id, HttpServletRequest request) {
        var userOpt = sessionExtractor.extractUser(request);
        if (userOpt.isEmpty()) {
            return ResponseEntity.status(401).body(Map.of("success", false, "message", "Not authenticated."));
        }

        var opt = attachmentRepository.findById(id);
        if (opt.isEmpty()) {
            return ResponseEntity.status(404).body(Map.of("success", false, "message", "Attachment not found."));
        }

        var attachment = opt.get();
        var path = Path.of(attachment.getStorageUrl());

        try {
            Resource resource = new PathResource(path);
            if (!resource.exists()) {
                return ResponseEntity.status(404).body(Map.of("success", false, "message", "File not found on disk."));
            }

            String contentType = attachment.getMimeType() != null ? attachment.getMimeType()
                    : "application/octet-stream";
            String filename = attachment.getEncryptedFilename() != null ? attachment.getEncryptedFilename()
                    : "download";

            return ResponseEntity.ok()
                    .contentType(MediaType.parseMediaType(contentType))
                    .header(HttpHeaders.CONTENT_DISPOSITION, "inline; filename=\"" + filename + "\"")
                    .body(resource);
        } catch (Exception e) {
            return ResponseEntity.status(500).body(Map.of("success", false, "message", "Error reading file."));
        }
    }

    @DeleteMapping("/{id}")
    public ResponseEntity<?> deleteAttachment(@PathVariable UUID id, HttpServletRequest request) {
        var userOpt = sessionExtractor.extractUser(request);
        if (userOpt.isEmpty()) {
            return ResponseEntity.status(401).body(Map.of("success", false, "message", "Not authenticated."));
        }

        var opt = attachmentRepository.findById(id);
        if (opt.isEmpty()) {
            return ResponseEntity.status(404).body(Map.of("success", false, "message", "Attachment not found."));
        }

        var attachment = opt.get();
        if (!attachment.getOwner().getId().equals(userOpt.get().getId())) {
            return ResponseEntity.status(403).body(Map.of("success", false, "message", "Forbidden."));
        }

        attachmentRepository.delete(attachment);

        return ResponseEntity.ok(Map.of("success", true, "message", "Attachment deleted."));
    }
}