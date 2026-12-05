package com.pscp.validation;

import jakarta.validation.ConstraintValidator;
import jakarta.validation.ConstraintValidatorContext;

import java.util.regex.Pattern;

public class UsernameValidator implements ConstraintValidator<ValidUsername, String> {

    private static final Pattern ALLOWED = Pattern.compile("^[a-zA-Z0-9_.]+$");
    private static final Pattern CONSECUTIVE_DOTS = Pattern.compile("\\.\\.");
    private static final Pattern CONSECUTIVE_UNDERSCORES = Pattern.compile("__");
    private static final Pattern SQL_KEYWORDS = Pattern.compile(
        "(?i)(?:^|[^a-z0-9])(?:select|insert|update|delete|drop|alter|create|truncate|exec|execute|grant|revoke)(?:$|[^a-z0-9])"
    );
    private static final Pattern EMOJI = Pattern.compile(
        "[\\x{1F600}-\\x{1F64F}\\x{1F300}-\\x{1F5FF}\\x{1F680}-\\x{1F6FF}\\x{1F1E0}-\\x{1F1FF}\\x{2600}-\\x{26FF}\\x{2700}-\\x{27BF}]",
        Pattern.UNICODE_CASE
    );

    @Override
    public boolean isValid(String value, ConstraintValidatorContext ctx) {
        if (value == null || value.isBlank()) return false;

        String s = value.trim();
        if (s.length() < 3 || s.length() > 30) return false;

        if (s.startsWith(".") || s.endsWith(".")) return false;
        if (s.startsWith("_") || s.endsWith("_")) return false;

        if (CONSECUTIVE_DOTS.matcher(s).find()) return false;
        if (CONSECUTIVE_UNDERSCORES.matcher(s).find()) return false;

        if (!ALLOWED.matcher(s).matches()) return false;

        if (SQL_KEYWORDS.matcher(s).find()) return false;
        if (EMOJI.matcher(s).find()) return false;

        for (int i = 0; i < s.length(); i++) {
            char c = s.charAt(i);
            if (Character.isISOControl(c)) return false;
        }

        return true;
    }
}
