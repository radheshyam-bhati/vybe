package com.pscp.validation;

import jakarta.validation.ConstraintValidator;
import jakarta.validation.ConstraintValidatorContext;

import java.util.regex.Pattern;

public class EmailValidator implements ConstraintValidator<ValidEmail, String> {

    private static final Pattern EMAIL_PATTERN = Pattern.compile(
        "^[a-zA-Z0-9.!#$%&'*+/=?^_`{|}~-]+@[a-zA-Z0-9](?:[a-zA-Z0-9-]{0,61}[a-zA-Z0-9])?(?:\\.[a-zA-Z0-9](?:[a-zA-Z0-9-]{0,61}[a-zA-Z0-9])?)*\\.[a-zA-Z]{2,}$"
    );

    private static final int MAX_LOCAL = 64;
    private static final int MAX_DOMAIN = 255;
    private static final int MAX_TOTAL = 320;

    @Override
    public boolean isValid(String value, ConstraintValidatorContext ctx) {
        if (value == null || value.isBlank()) return false;
        if (value.length() > MAX_TOTAL) return false;

        String s = value.trim();

        int atCount = 0;
        for (int i = 0; i < s.length(); i++) {
            if (s.charAt(i) == '@') atCount++;
        }
        if (atCount != 1) return false;

        int atIdx = s.indexOf('@');
        if (atIdx == 0 || atIdx == s.length() - 1) return false;

        String local = s.substring(0, atIdx);
        String domain = s.substring(atIdx + 1);

        if (local.length() > MAX_LOCAL) return false;
        if (domain.length() > MAX_DOMAIN) return false;
        if (local.contains("..") || domain.contains("..")) return false;

        if (local.startsWith(".") || local.endsWith(".")) return false;
        if (domain.startsWith(".") || domain.endsWith(".")) return false;
        if (domain.contains("--")) return false;

        for (int i = 0; i < local.length(); i++) {
            char c = local.charAt(i);
            if (c > 127) return false;
        }
        for (int i = 0; i < domain.length(); i++) {
            char c = domain.charAt(i);
            if (c > 127) return false;
        }

        return EMAIL_PATTERN.matcher(s).matches();
    }
}
