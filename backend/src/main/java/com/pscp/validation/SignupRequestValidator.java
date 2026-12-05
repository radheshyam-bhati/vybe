package com.pscp.validation;

import com.pscp.dto.SignupRequest;
import jakarta.validation.ConstraintValidator;
import jakarta.validation.ConstraintValidatorContext;

public class SignupRequestValidator implements ConstraintValidator<ValidSignupRequest, SignupRequest> {

    @Override
    public boolean isValid(SignupRequest request, ConstraintValidatorContext ctx) {
        if (request == null) return false;

        String password = request.getPassword();
        if (password == null) return true;

        String username = request.getUsername();
        String email = request.getEmail();

        if (username != null && password.toLowerCase().contains(username.toLowerCase())) {
            ctx.disableDefaultConstraintViolation();
            ctx.buildConstraintViolationWithTemplate("Invalid request data.")
                .addConstraintViolation();
            return false;
        }

        if (email != null) {
            String emailLocal = email.contains("@") ? email.substring(0, email.indexOf('@')) : email;
            if (password.toLowerCase().contains(emailLocal.toLowerCase())) {
                ctx.disableDefaultConstraintViolation();
                ctx.buildConstraintViolationWithTemplate("Invalid request data.")
                    .addConstraintViolation();
                return false;
            }
        }

        return true;
    }
}
