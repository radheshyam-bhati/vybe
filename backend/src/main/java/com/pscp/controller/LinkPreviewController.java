package com.pscp.controller;

import io.swagger.v3.oas.annotations.Operation;
import io.swagger.v3.oas.annotations.tags.Tag;
import org.jsoup.Jsoup;
import org.jsoup.nodes.Document;
import org.jsoup.nodes.Element;
import org.springframework.http.ResponseEntity;
import org.springframework.web.bind.annotation.*;

import java.util.*;
import java.util.concurrent.ConcurrentHashMap;

@RestController
@RequestMapping("/api/link-preview")
@Tag(name = "Link Preview", description = "Fetch Open Graph metadata for URLs")
public class LinkPreviewController {

    private final Map<String, Map<String, String>> cache = new ConcurrentHashMap<>();

    @PostMapping
    @Operation(summary = "Get link preview for a URL")
    public ResponseEntity<Map<String, Object>> preview(@RequestBody Map<String, String> body) {
        String url = body.get("url");
        if (url == null || url.isBlank()) {
            return ResponseEntity.badRequest().body(Map.of("error", "url is required"));
        }

        if (!url.startsWith("http://") && !url.startsWith("https://")) {
            url = "https://" + url;
        }

        Map<String, String> cached = cache.get(url);
        if (cached != null) {
            Map<String, Object> res = new LinkedHashMap<>(cached);
            res.put("cached", true);
            return ResponseEntity.ok(res);
        }

        try {
            Document doc = Jsoup.connect(url)
                    .timeout(3000)
                    .userAgent("Mozilla/5.0 (compatible; Vybe/1.0)")
                    .followRedirects(true)
                    .get();

            String title = getMeta(doc, "og:title");
            if (title == null) title = doc.title();

            String description = getMeta(doc, "og:description");
            if (description == null) {
                Element descEl = doc.selectFirst("meta[name=description]");
                if (descEl != null) description = descEl.attr("content");
            }
            if (description != null && description.length() > 300) {
                description = description.substring(0, 297) + "...";
            }

            String image = getMeta(doc, "og:image");
            String favicon = getMeta(doc, "icon");
            if (favicon == null) {
                Element favEl = doc.selectFirst("link[rel~=(?i)icon]");
                if (favEl != null) favicon = favEl.attr("href");
            }
            if (favicon != null && favicon.startsWith("/")) {
                try {
                    java.net.URI uri = new java.net.URI(url);
                    favicon = uri.getScheme() + "://" + uri.getHost() + favicon;
                } catch (Exception ignored) {}
            }

            String siteName = getMeta(doc, "og:site_name");
            if (siteName == null) {
                try { siteName = new java.net.URI(url).getHost(); } catch (Exception ignored) {}
            }

            Map<String, String> result = new LinkedHashMap<>();
            result.put("title", title != null ? title : "");
            result.put("description", description != null ? description : "");
            result.put("image", image != null ? image : "");
            result.put("favicon", favicon != null ? favicon : "");
            result.put("siteName", siteName != null ? siteName : "");
            result.put("url", url);

            cache.put(url, result);

            Map<String, Object> res = new LinkedHashMap<>(result);
            res.put("cached", false);
            return ResponseEntity.ok(res);
        } catch (Exception e) {
            return ResponseEntity.ok(Map.of(
                    "url", url,
                    "title", "",
                    "description", "",
                    "image", "",
                    "favicon", "",
                    "siteName", "",
                    "error", e.getMessage()
            ));
        }
    }

    private String getMeta(Document doc, String property) {
        Element el = doc.selectFirst("meta[property='" + property + "']");
        if (el == null) el = doc.selectFirst("meta[name='" + property + "']");
        return el != null ? el.attr("content") : null;
    }
}
