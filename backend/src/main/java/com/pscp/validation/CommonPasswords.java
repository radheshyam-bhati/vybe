package com.pscp.validation;

import java.util.Set;

public final class CommonPasswords {

    private static final Set<String> COMMON = Set.of(
        "123456", "password", "12345678", "qwerty", "123456789", "12345", "1234",
        "111111", "1234567", "sunshine", "qwerty123", "iloveyou", "princess", "admin",
        "welcome", "666666", "abc123", "football", "123123", "monkey", "654321",
        "!@#$%^&*", "charlie", "aa123456", "donald", "password1", "qwerty12345",
        "1234567890", "letmein", "password123", "dragon", "baseball", "adobe123",
        "ashley", "batman", "trustno1", "hottie", "access", "flower", "starwars",
        "123654", "lovely", "passw0rd", "shadow", "master", "killer", "hunter",
        "harley", "robert", "ranger", "hockey", "george", "andrew", "thomas",
        "summer", "jordan", "ginger", "jessica", "joshua", "asshole", "pepper",
        "matthew", "butter", "daniel", "william", "yankees", "kimberly", "steelers",
        "ashley1", "bailey", "panthers", "joseph", "chester", "package", "mother",
        "forever", "jennifer", "michelle", "nicholas", "amanda", "qwerty123456",
        "fender", "tigger", "midnight", "michael", "cowboys", "thunder", "nikita",
        "boomer", "broncos", "marines", "tinker", "crystal", "bigdaddy", "loveme",
        "chocolate", "test123", "password12", "qwerty1", "password1234",
        "12345678910", "123456a", "1q2w3e4r", "qazwsx", "maggie", "charlie1",
        "buddy1", "buster1", "james1", "samantha", "nicole", "brandon", "steven",
        "freedom", "caroline", "hello123", "pass123", "qwerty12", "ashley12",
        "test1234", "abc1234", "123456q", "letmein1", "password2", "1234abcd",
        "iloveyou1", "1qaz2wsx", "trustno11", "qwertyuiop", "passw0rd1",
        "12345a", "123456b", "abc12345", "admin123", "pass1234", "welcome1",
        "monkey1", "dragon1", "baseball1", "football1", "starwars1", "master1",
        "thomas1", "robert1", "matthew1", "andrew1", "joshua1", "jordan1",
        "daniel1", "william1", "joseph1", "hunter1", "ranger1", "shadow1",
        "killer1", "freedom1", "pepper1", "bailey1", "ginger1", "buster",
        "buddy", "midnight1", "crystal1", "tigger1", "thunder1", "boomer1",
        "michael1", "jennifer1", "amanda1", "michelle1", "nicole1", "samantha1",
        "jessica1", "kimberly1", "ashley123", "charlie123", "test", "pass",
        "qwerty1234", "123456c", "hello", "world", "admin1", "p@ssword",
        "passw0rd123", "123qwe", "qwe123", "1qazxsw2", "zaqxsw", "qwerty1234567",
        "password12345", "mypass", "mypassword", "pass12345", "password123456",
        "pass123456", "pass1234567", "secret", "secret123", "secret1",
        "changeme", "default", "temp123", "tempadmin", "guest", "guest123",
        "user", "user123", "user1234", "customer", "login", "login123",
        "demo", "demo123", "system", "root", "toor", "manager", "server",
        "oracle", "sqladmin", "sa", "sa123", "backup", "backup123",
        "1q2w3e4r5t", "qwerty123!@#", "qwerty!@#$%", "password!@#",
        "Passw0rd", "P@ssw0rd", "Admin123", "Root123", "Admin@123",
        "Password@123", "Pass@123", "Qwerty@123", "changepassword",
        "changepass", "newpassword", "newpass", "temp", "temp!@#",
        "password123!", "password1234!", "iloveyou!@#", "123456!@#",
        "abc123!@#", "test!@#", "admin!@#", "welcome!@#", "qwerty!@#",
        "letmein!@#", "sunshine1", "princess1", "loveme1", "flower1",
        "hottie1", "access1", "shadow123", "master123", "dragon123",
        "football12", "baseball12", "monkey12", "hunter12", "ranger12",
        "killer12", "thomas12", "andrew12", "jordan12", "william12",
        "daniel12", "robert12", "matthew12", "joshua12", "michael12",
        "jennifer12", "amanda12", "michelle12", "nicole12",         "samantha12",
        "Password123!", "Qwerty12345!", "Passw0rd!@#$", "Admin123!@#",
        "Welcome123!", "Letmein123!", "Sunshine123!", "Princess123!",
        "Password1234", "Passw0rd1234", "Qwerty!@#$%^", "1qaz2wsx3edc",
        "qwerty123456!", "P@ssw0rd12345", "Admin@1234567",
        "Changeme123!", "Temp12345678!", "Root1234567!",
        "Winter2024!", "Summer2024!", "Spring2024!"
    );


    public static boolean isCommon(String password) {
        return COMMON.contains(password.toLowerCase());
    }

    private CommonPasswords() {}
}
