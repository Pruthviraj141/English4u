package com.pruthviraj.english4u;

import java.util.ArrayList;

final class SpeechSegments {
    private static final class Segment {
        String text;
        final long startsAt;

        Segment(String text, long startsAt) {
            this.text = text;
            this.startsAt = startsAt;
        }
    }

    private final ArrayList<Segment> segments = new ArrayList<>();

    // A known timestamp identifies a provider replay or correction. Identical
    // wording alone is insufficient because learners may genuinely repeat it.
    boolean append(String text, long startsAt) {
        if (startsAt >= 0) {
            for (Segment segment : segments) {
                if (segment.startsAt != startsAt) continue;
                segment.text = text;
                return false;
            }
        }
        segments.add(new Segment(text, startsAt));
        return true;
    }

    String withPartial(String partial, long partialStartsAt) {
        StringBuilder text = new StringBuilder();
        for (Segment segment : segments) {
            if (partialStartsAt < 0 || segment.startsAt < partialStartsAt) appendText(text, segment.text);
        }
        appendText(text, partial);
        return text.toString();
    }

    private static void appendText(StringBuilder result, String value) {
        if (value.trim().isEmpty()) return;
        if (result.length() > 0) result.append(' ');
        result.append(value.trim());
    }
}
