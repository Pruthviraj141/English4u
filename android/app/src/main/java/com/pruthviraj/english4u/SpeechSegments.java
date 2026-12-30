package com.pruthviraj.english4u;

import java.util.ArrayList;
import java.util.regex.Matcher;
import java.util.regex.Pattern;

final class SpeechSegments {
    static final class Result {
        private static final Pattern WORD = Pattern.compile("\\S+");
        final String text;
        final long firstMs;
        private final long lastMs;
        private final long[] wordTimes;

        Result(String text) {
            this(text, -1, -1, null);
        }

        Result(String text, long firstMs, long lastMs, long[] wordTimes) {
            this.text = text;
            this.firstMs = firstMs;
            this.lastMs = lastMs;
            this.wordTimes = wordTimes;
        }

        boolean empty() {
            return text.trim().isEmpty();
        }

        String before(long time) {
            if (firstMs >= time) return "";
            if (lastMs < time) return text;
            // The provider may format its top result differently from its timed parts.
            // Only split the original text when those parts map to its word boundaries.
            if (wordTimes == null) return "";
            Matcher word = WORD.matcher(text);
            for (long startsAt : wordTimes) {
                if (!word.find()) break;
                if (startsAt >= time) return text.substring(0, word.start());
            }
            return text;
        }
    }

    private final ArrayList<Result> segments = new ArrayList<>();
    private Result partial;

    void revise(Result latest) {
        partial = latest.empty() ? null : latest;
    }

    void append(Result result) {
        if (result.empty()) return;
        if (result.firstMs >= 0) {
            for (int i = 0; i < segments.size(); i++) {
                Result existing = segments.get(i);
                if (existing.firstMs < result.firstMs) continue;
                if (existing.firstMs == result.firstMs) segments.set(i, result);
                else segments.add(i, result);
                if (partial != null && partial.firstMs >= 0 && partial.firstMs <= result.lastMs) partial = null;
                return;
            }
        }
        segments.add(result);
        partial = null;
    }

    String live() {
        if (partial == null) return committedBefore(Long.MAX_VALUE);
        if (segments.isEmpty()) return partial.text;
        // Without timestamps a partial may repeat all committed words. Keep those
        // segments visible; this partial cannot reliably be added as a new tail.
        if (partial.firstMs < 0) return committedBefore(Long.MAX_VALUE);
        return withTail(partial);
    }

    boolean hasPartial() {
        return partial != null;
    }

    String finish(Result result) {
        if (result.empty()) return live();
        // Android defines onResults as the full session. A later word timestamp
        // proves that some providers instead returned a replacement tail.
        return segments.isEmpty() || result.firstMs < 0 ? result.text : withTail(result);
    }

    private String withTail(Result result) {
        StringBuilder text = new StringBuilder(committedBefore(result.firstMs));
        appendText(text, result.text);
        return text.toString();
    }

    private String committedBefore(long cutoff) {
        // Walk backwards to find the next timed boundary, then emit in callback order.
        // A later timed segment replaces overlapped words at their original offsets.
        String[] prefixes = new String[segments.size()];
        long boundary = cutoff;
        for (int i = segments.size() - 1; i >= 0; i--) {
            Result segment = segments.get(i);
            if (segment.firstMs >= 0) {
                prefixes[i] = segment.before(boundary);
                boundary = Math.min(boundary, segment.firstMs);
            } else if (boundary < cutoff || cutoff == Long.MAX_VALUE) {
                prefixes[i] = segment.text;
            }
        }
        StringBuilder text = new StringBuilder();
        for (String prefix : prefixes) {
            if (prefix != null) appendText(text, prefix);
        }
        return text.toString();
    }

    private static void appendText(StringBuilder result, String value) {
        String trimmed = value.trim();
        if (trimmed.isEmpty()) return;
        if (result.length() > 0) result.append(' ');
        result.append(trimmed);
    }
}
