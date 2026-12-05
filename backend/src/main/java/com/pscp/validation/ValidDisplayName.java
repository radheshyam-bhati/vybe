package com.pscp.validation;

import jakarta.validation.Constraint;
import jakarta.validation.Payload;
import java.lang.annotation.*;

@Target({ElementType.FIELD, ElementType.PARAMETER})
@Retention(RetentionPolicy.RUNTIME)
@Constraint(validatedBy = DisplayNameValidator.class)
@Documented
public @interface ValidDisplayName {
    String message() default "Invalid display name";
    Class<?>[] groups() default {};
    Class<? extends Payload>[] payload() default {};
}
