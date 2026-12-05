package com.pscp.validation;

import java.text.Normalizer;
import java.util.regex.Pattern;

public final class InputSanitizer {

    private static final Pattern NULL_BYTE = Pattern.compile("\u0000");
    private static final Pattern CONTROL_CHARS = Pattern.compile("[\u0000-\u0008\u000B\u000C\u000E-\u001F\u007F]");
    private static final Pattern CRLF = Pattern.compile("[\r\n]");
    private static final Pattern SCRIPT_BLOCKS = Pattern.compile("(?is)<script[^>]*>.*?</script>");
    private static final Pattern HTML_TAGS = Pattern.compile("<[^>]*>");
    private static final Pattern EVENT_HANDLERS_QUOTED = Pattern.compile("(?i)on\\w+\\s*=\\s*['\"][^'\"]*['\"]");
    private static final Pattern EVENT_HANDLERS_UNQUOTED = Pattern.compile("(?i)on\\w+\\s*=\\s*\\S+");
    private static final Pattern SQLI_PATTERNS = Pattern.compile(
        "(?is)\\b(union\\s+select|select\\s+.*\\s+from|insert\\s+into|update\\s+.*\\s+set|" +
        "delete\\s+from|drop\\s+table|alter\\s+table|create\\s+table|truncate\\s+table|" +
        "exec\\s+|execute\\s+|xp_cmdshell|sp_executesql|sleep\\s*\\(|waitfor\\s+delay|" +
        "shutdown|kill\\s+)\\b"
    );
    private static final Pattern INVISIBLE_UNICODE = Pattern.compile(
        "[\\u200B-\\u200D\\uFEFF\\u00AD\\u2060-\\u2064]"
    );
    private static final Pattern EXCESS_WHITESPACE = Pattern.compile("\\s{2,}");


    private InputSanitizer() {}

    public static String sanitize(String input) {
        if (input == null) return null;
        String s = input;
        s = Normalizer.normalize(s, Normalizer.Form.NFKC);
        s = NULL_BYTE.matcher(s).replaceAll("");
        s = CONTROL_CHARS.matcher(s).replaceAll("");
        s = CRLF.matcher(s).replaceAll(" ");
        s = SCRIPT_BLOCKS.matcher(s).replaceAll("");
        s = HTML_TAGS.matcher(s).replaceAll("");
        s = EVENT_HANDLERS_QUOTED.matcher(s).replaceAll("");
        s = EVENT_HANDLERS_UNQUOTED.matcher(s).replaceAll("");
        s = SQLI_PATTERNS.matcher(s).replaceAll(" ");
        s = INVISIBLE_UNICODE.matcher(s).replaceAll("");
        s = EXCESS_WHITESPACE.matcher(s).replaceAll(" ");
        s = s.trim();
        return s;
    }

    public static String sanitizeEmail(String input) {
        if (input == null) return null;
        String s = sanitize(input);
        s = s.replaceAll("\\s+", "");
        int atIdx = s.indexOf('@');
        if (atIdx > 0) {
            String local = s.substring(0, atIdx);
            String domain = s.substring(atIdx + 1);
            local = local.replaceAll("[^a-zA-Z0-9.!#$%&'*+/=?^_`{|}~-]", "");
            domain = domain.replaceAll("[^a-zA-Z0-9.-]", "");
            s = local + "@" + domain;
        }
        return s.toLowerCase();
    }

    public static String sanitizeUsername(String input) {
        if (input == null) return null;
        String s = sanitize(input);
        s = s.replaceAll("[^a-zA-Z0-9_.]", "");
        return s.toLowerCase();
    }

    public static String sanitizeDisplayName(String input) {
        if (input == null) return null;
        String s = sanitize(input);
        s = s.replaceAll("[^a-zA-Z0-9 _\\-']", "");
        return s;
    }
}
