package com.pscp.service;

import com.pscp.entity.User;
import com.pscp.entity.UserSetting;
import com.pscp.repository.UserRepository;
import com.pscp.repository.UserSettingRepository;
import org.slf4j.Logger;
import org.slf4j.LoggerFactory;
import org.springframework.stereotype.Service;
import org.springframework.transaction.annotation.Transactional;

import java.util.UUID;

@Service
public class UserSettingsService {

    private static final Logger log = LoggerFactory.getLogger(UserSettingsService.class);

    private final UserSettingRepository userSettingRepository;
    private final UserRepository userRepository;

    public UserSettingsService(UserSettingRepository userSettingRepository,
                               UserRepository userRepository) {
        this.userSettingRepository = userSettingRepository;
        this.userRepository = userRepository;
    }

    public UserSetting getSettings(UUID userId) {
        return userSettingRepository.findByUserId(userId)
                .orElseGet(() -> createDefaultSettings(userId));
    }

    @Transactional
    public UserSetting updateSettings(UUID userId, String theme, String language,
                                       String fontSize, String chatDensity,
                                       Boolean notificationsEnabled, Boolean soundEnabled,
                                       Boolean messagePreview, Boolean showOnlineStatus,
                                       Boolean showLastSeen, Boolean readReceipts,
                                       Boolean typingIndicator) {
        UserSetting settings = userSettingRepository.findByUserId(userId)
                .orElseGet(() -> createDefaultSettings(userId));

        if (theme != null) settings.setTheme(theme);
        if (language != null) settings.setLanguage(language);
        if (fontSize != null) settings.setFontSize(fontSize);
        if (chatDensity != null) settings.setChatDensity(chatDensity);
        if (notificationsEnabled != null) settings.setNotificationsEnabled(notificationsEnabled);
        if (soundEnabled != null) settings.setSoundEnabled(soundEnabled);
        if (messagePreview != null) settings.setMessagePreview(messagePreview);
        if (showOnlineStatus != null) settings.setShowOnlineStatus(showOnlineStatus);
        if (showLastSeen != null) settings.setShowLastSeen(showLastSeen);
        if (readReceipts != null) settings.setReadReceipts(readReceipts);
        if (typingIndicator != null) settings.setTypingIndicator(typingIndicator);

        settings = userSettingRepository.save(settings);
        log.info("Settings updated for user: {}", userId);
        return settings;
    }

    private UserSetting createDefaultSettings(UUID userId) {
        User user = userRepository.findById(userId)
                .orElseThrow(() -> new IllegalArgumentException("User not found"));

        UserSetting settings = new UserSetting();
        settings.setUser(user);
        return userSettingRepository.save(settings);
    }
}
