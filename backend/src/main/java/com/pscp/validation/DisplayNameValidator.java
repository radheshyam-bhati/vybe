package com.pscp.validation;

import jakarta.validation.ConstraintValidator;
import jakarta.validation.ConstraintValidatorContext;

import java.util.regex.Pattern;

public class DisplayNameValidator implements ConstraintValidator<ValidDisplayName, String> {

    private static final Pattern ALLOWED = Pattern.compile("^[a-zA-Z0-9 _\\-']+$");
    private static final Pattern SQL_FRAGMENTS = Pattern.compile(
        "(?i)\\b(select|insert|update|delete|drop|alter|create|truncate|exec|grant|revoke|union|or\\s+1=1)\\b"
    );
    private static final Pattern EMOJI = Pattern.compile(
        "[\\x{1F600}-\\x{1F64F}\\x{1F300}-\\x{1F5FF}\\x{1F680}-\\x{1F6FF}\\x{1F1E0}-\\x{1F1FF}\\x{2600}-\\x{26FF}\\x{2700}-\\x{27BF}]",
        Pattern.UNICODE_CASE
    );
    private static final Pattern INVISIBLE_UNICODE = Pattern.compile(
        "[\\u200B-\\u200D\\uFEFF\\u00AD\\u2060-\\u2064]"
    );

    @Override
    public boolean isValid(String value, ConstraintValidatorContext ctx) {
        if (value == null) return true;

        String s = value.trim();
        if (s.isEmpty()) return true;
        if (s.length() < 2 || s.length() > 100) return false;

        if (SQL_FRAGMENTS.matcher(s).find()) return false;
        if (EMOJI.matcher(s).find()) return false;
        if (INVISIBLE_UNICODE.matcher(s).find()) return false;

        for (int i = 0; i < s.length(); i++) {
            char c = s.charAt(i);
            if (Character.isISOControl(c)) return false;
        }

        return ALLOWED.matcher(s).matches();
    }
}
