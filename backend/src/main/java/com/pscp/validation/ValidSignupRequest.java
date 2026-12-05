package com.pscp.validation;

import jakarta.validation.Constraint;
import jakarta.validation.Payload;
import java.lang.annotation.*;

@Target({ElementType.TYPE})
@Retention(RetentionPolicy.RUNTIME)
@Constraint(validatedBy = SignupRequestValidator.class)
@Documented
public @interface ValidSignupRequest {
    String message() default "Invalid request data.";
    Class<?>[] groups() default {};
    Class<? extends Payload>[] payload() default {};
}
