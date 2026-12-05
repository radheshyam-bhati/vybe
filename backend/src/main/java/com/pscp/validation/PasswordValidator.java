package com.pscp.validation;

import jakarta.validation.ConstraintValidator;
import jakarta.validation.ConstraintValidatorContext;

import java.util.regex.Pattern;

public class PasswordValidator implements ConstraintValidator<ValidPassword, String> {

    private static final int MIN_LENGTH = 12;
    private static final int MAX_LENGTH = 128;

    private static final Pattern UPPERCASE = Pattern.compile("[A-Z]");
    private static final Pattern LOWERCASE = Pattern.compile("[a-z]");
    private static final Pattern DIGIT = Pattern.compile("[0-9]");
    private static final Pattern SPECIAL = Pattern.compile("[!@#$%^&*()_+\\-=\\[\\]{};':\"\\\\|,.<>/?]");
    private static final Pattern REPEATED_CHARS = Pattern.compile("(.)\\1{3,}");

    @Override
    public boolean isValid(String value, ConstraintValidatorContext ctx) {
        if (value == null || value.isBlank()) return false;

        String pw = value;

        if (pw.length() < MIN_LENGTH || pw.length() > MAX_LENGTH) return false;

        if (!UPPERCASE.matcher(pw).find()) return false;
        if (!LOWERCASE.matcher(pw).find()) return false;
        if (!DIGIT.matcher(pw).find()) return false;
        if (!SPECIAL.matcher(pw).find()) return false;

        if (REPEATED_CHARS.matcher(pw).find()) return false;

        if (CommonPasswords.isCommon(pw)) return false;

        return true;
    }
}
